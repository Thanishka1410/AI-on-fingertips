import type {
  AppSettings,
  ChatRequest,
  ChatResponse,
  ChatSession,
  FileCategory,
  FileRecord,
  LocalData,
  OrganizationPlan,
} from '../electron/shared/types'
import type { AskMeApi } from '../electron/preload/preload'

const storageKey = 'askme-web-data'

const defaultSettings: AppSettings = {
  geminiApiKey: import.meta.env.VITE_GEMINI_API_KEY ?? '',
  geminiModel: 'gemini-2.5-flash',
  voiceResponses: false,
}

const defaultData: LocalData = {
  chats: [],
  recentPlans: [],
  undoStack: [],
  settings: defaultSettings,
}

const id = () => crypto.randomUUID()
let selectedDirectoryHandle: FileSystemDirectoryHandle | undefined
let selectedBrowserFiles: File[] = []

const extensionCategories: Record<FileCategory, string[]> = {
  Images: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg', '.heic'],
  Videos: ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.wmv'],
  PDFs: ['.pdf'],
  'Word Documents': ['.doc', '.docx', '.rtf'],
  'Excel Files': ['.xls', '.xlsx', '.csv'],
  PPTs: ['.ppt', '.pptx'],
  'Code Files': ['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.cs', '.cpp', '.c', '.html', '.css', '.json', '.md'],
  Resumes: [],
  Certificates: [],
  Notes: ['.txt', '.md', '.note'],
  Projects: ['.zip', '.rar', '.7z', '.tar', '.gz'],
  Others: [],
}

function readData(): LocalData {
  const raw = localStorage.getItem(storageKey)
  if (!raw) return structuredClone(defaultData)
  const parsed = JSON.parse(raw) as Partial<LocalData>
  return {
    chats: parsed.chats ?? [],
    recentPlans: parsed.recentPlans ?? [],
    undoStack: parsed.undoStack ?? [],
    settings: { ...defaultSettings, ...parsed.settings },
  }
}

function writeData(data: LocalData) {
  localStorage.setItem(storageKey, JSON.stringify(data))
}

export function createBrowserAskMe(): AskMeApi {
  return {
    getData: async () => readData(),
    saveSettings: async (settings) => {
      const data = readData()
      data.settings = settings
      writeData(data)
      return settings
    },
    listChats: async () => readData().chats,
    createChat: async () => {
      const data = readData()
      const session: ChatSession = {
        id: id(),
        title: 'New Chat',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [],
      }
      data.chats = [session, ...data.chats]
      writeData(data)
      return session
    },
    deleteChat: async (sessionId) => {
      const data = readData()
      data.chats = data.chats.filter((chat) => chat.id !== sessionId)
      writeData(data)
    },
    sendChat: async (request: ChatRequest): Promise<ChatResponse> => {
      const data = readData()
      let session = data.chats.find((chat) => chat.id === request.sessionId)
      if (!session) {
        session = {
          id: id(),
          title: request.message.slice(0, 42) || 'New Chat',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          messages: [],
        }
      }

      session.messages.push({
        id: id(),
        role: 'user',
        content: request.message,
        createdAt: new Date().toISOString(),
      })

      const content = await generateGeminiReply(session.messages, data.settings)
      const assistantMessage = {
        id: id(),
        role: 'assistant' as const,
        content,
        createdAt: new Date().toISOString(),
      }

      session.messages.push(assistantMessage)
      session.updatedAt = new Date().toISOString()
      data.chats = [session, ...data.chats.filter((chat) => chat.id !== session.id)]
      writeData(data)
      return { session, assistantMessage }
    },
    selectFolder: async () => {
      selectedBrowserFiles = []
      if (window.showDirectoryPicker) {
        selectedDirectoryHandle = await window.showDirectoryPicker({ mode: 'readwrite' })
        return selectedDirectoryHandle.name
      }

      selectedDirectoryHandle = undefined
      selectedBrowserFiles = await pickFolderFiles()
      const firstPath = selectedBrowserFiles[0]?.webkitRelativePath
      return firstPath?.split('/')[0] || 'Selected browser folder'
    },
    scanFolder: async (folderPath): Promise<OrganizationPlan> => {
      if (!selectedDirectoryHandle && selectedBrowserFiles.length === 0) {
        throw new Error('Choose a folder before scanning.')
      }

      const files: FileRecord[] = selectedDirectoryHandle
        ? await scanDirectoryHandle(selectedDirectoryHandle)
        : selectedBrowserFiles.map((file) => browserFileToRecord(file, folderPath))

      markLikelyDuplicates(files)
      const plan: OrganizationPlan = {
        id: id(),
        folderPath,
        createdAt: new Date().toISOString(),
        files,
      }

      const data = readData()
      data.recentPlans = [plan, ...data.recentPlans.filter((item) => item.folderPath !== folderPath)].slice(0, 10)
      writeData(data)
      return plan
    },
    applyPlan: async () => ({ applied: [] }),
    undoLast: async () => ({ undone: [] }),
    searchFiles: async ({ query, category }) => {
      const normalized = query.trim().toLowerCase()
      return readData()
        .recentPlans.flatMap((plan) => plan.files)
        .filter((file) => {
          const categoryMatch = !category || category === 'All' || file.category === category
          const queryMatch =
            !normalized ||
            file.name.toLowerCase().includes(normalized) ||
            file.category.toLowerCase().includes(normalized) ||
            file.extension.toLowerCase().includes(normalized)
          return categoryMatch && queryMatch
        })
    },
  }
}

async function pickFolderFiles(): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.setAttribute('webkitdirectory', '')
    input.style.display = 'none'
    document.body.append(input)

    input.addEventListener('change', () => {
      const files = Array.from(input.files ?? [])
      input.remove()
      if (files.length === 0) {
        reject(new Error('No folder was selected.'))
      } else {
        resolve(files)
      }
    })

    input.click()
  })
}

async function scanDirectoryHandle(directoryHandle: FileSystemDirectoryHandle): Promise<FileRecord[]> {
  const files: FileRecord[] = []
  for await (const [, handle] of directoryHandle.entries()) {
    if (handle.kind !== 'file') continue
    const file = await handle.getFile()
    files.push(browserFileToRecord(file, directoryHandle.name))
  }
  return files
}

function browserFileToRecord(file: File, folderPath: string): FileRecord {
  const extension = getExtension(file.name)
  const category = categorize(file.name, extension)
  return {
    id: id(),
    name: file.name,
    suggestedName: suggestName(file.name, category),
    extension,
    path: file.webkitRelativePath || `${folderPath}/${file.name}`,
    directory: folderPath,
    size: file.size,
    modifiedAt: new Date(file.lastModified).toISOString(),
    mimeHint: file.type || extension.replace('.', '').toUpperCase() || 'FILE',
    category,
  }
}

function getExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.')
  return dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : ''
}

function categorize(name: string, extension: string): FileCategory {
  const lower = name.toLowerCase()
  if (lower.includes('resume') || lower.includes('cv')) return 'Resumes'
  if (lower.includes('certificate') || lower.includes('certification')) return 'Certificates'
  if (lower.includes('notes') || lower.includes('meeting') || lower.includes('todo')) return 'Notes'

  for (const [category, extensions] of Object.entries(extensionCategories) as [FileCategory, string[]][]) {
    if (extensions.includes(extension)) return category
  }
  return 'Others'
}

function suggestName(fileName: string, category: FileCategory): string {
  const extension = getExtension(fileName)
  const base = extension ? fileName.slice(0, -extension.length) : fileName
  const clean = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
  return `${category.replace(/\s+/g, '-')}-${clean || 'File'}${extension}`
}

function markLikelyDuplicates(files: FileRecord[]) {
  const groups = new Map<string, FileRecord[]>()
  for (const file of files) {
    const key = `${file.size}:${file.name.toLowerCase()}`
    groups.set(key, [...(groups.get(key) ?? []), file])
  }
  for (const [key, group] of groups) {
    if (group.length > 1) {
      group.forEach((file) => {
        file.duplicateGroup = key.slice(0, 10)
      })
    }
  }
}

async function generateGeminiReply(
  messages: ChatSession['messages'],
  settings: AppSettings,
): Promise<string> {
  const latest = messages.at(-1)?.content.trim() ?? ''
  const toolReply = await answerWithLocalTool(latest)
  if (toolReply) return toolReply

  const apiKey = settings.geminiApiKey.trim()
  if (!apiKey) {
    return 'Gemini API key is missing. Add it in Settings, then send your message again.'
  }

  const history = messages.slice(-10).map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }],
  }))

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${settings.geminiModel}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: history,
        systemInstruction: {
          parts: [
            {
              text:
                'You are AskMe, a helpful AI assistant. In web mode, chat normally. Explain that desktop-only file organization requires Electron only when the user asks for local file actions.',
            },
          ],
        },
      }),
    },
  )

  if (!response.ok) {
    return `Gemini returned an error (${response.status}). Check your API key and model in Settings.`
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
  }
  return data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim() || 'I could not generate a response.'
}

async function answerWithLocalTool(message: string): Promise<string | undefined> {
  const lower = message.toLowerCase()

  if (/^(date|today'?s date|what is the date|tell date)\??$/.test(lower)) {
    return `Today's date is ${new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date())}.`
  }

  if (/^(time|current time|what time is it|tell time)\??$/.test(lower)) {
    return `The current time is ${new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short',
    }).format(new Date())}.`
  }

  const calculation = extractCalculation(message)
  if (calculation) {
    return calculation
  }

  if (lower.includes('weather')) {
    return getWeather(message)
  }

  return undefined
}

function extractCalculation(message: string): string | undefined {
  const expression = message
    .replace(/calculate|calculator|what is|what's|solve|=/gi, '')
    .trim()

  if (!/^[\d\s+\-*/().%^]+$/.test(expression) || !/\d/.test(expression)) {
    return undefined
  }

  try {
    const normalized = expression.replace(/\^/g, '**').replace(/%/g, '/100')
    const result = Function(`"use strict"; return (${normalized})`)() as unknown
    if (typeof result !== 'number' || !Number.isFinite(result)) {
      return undefined
    }
    return `${expression} = ${Number.isInteger(result) ? result : Number(result.toFixed(8))}`
  } catch {
    return undefined
  }
}

async function getWeather(message: string): Promise<string> {
  const city = message
    .replace(/weather|forecast|temperature|in|at|for|\?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!city) {
    return 'Tell me a city, for example: weather in Hyderabad.'
  }

  const geoResponse = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
  )
  if (!geoResponse.ok) {
    return 'I could not look up that location right now.'
  }

  const geoData = (await geoResponse.json()) as {
    results?: { name: string; country?: string; latitude: number; longitude: number }[]
  }
  const location = geoData.results?.[0]
  if (!location) {
    return `I could not find weather for "${city}". Try a nearby city name.`
  }

  const weatherResponse = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`,
  )
  if (!weatherResponse.ok) {
    return 'I found the location, but could not fetch weather right now.'
  }

  const weatherData = (await weatherResponse.json()) as {
    current?: {
      temperature_2m: number
      relative_humidity_2m: number
      wind_speed_10m: number
      weather_code: number
    }
    current_units?: {
      temperature_2m: string
      wind_speed_10m: string
    }
  }
  const current = weatherData.current
  if (!current) {
    return 'Weather data is unavailable for that location.'
  }

  const place = [location.name, location.country].filter(Boolean).join(', ')
  return `Weather in ${place}: ${describeWeather(current.weather_code)}, ${current.temperature_2m}${weatherData.current_units?.temperature_2m ?? 'C'}, humidity ${current.relative_humidity_2m}%, wind ${current.wind_speed_10m} ${weatherData.current_units?.wind_speed_10m ?? 'km/h'}.`
}

function describeWeather(code: number): string {
  if (code === 0) return 'clear sky'
  if ([1, 2, 3].includes(code)) return 'partly cloudy'
  if ([45, 48].includes(code)) return 'foggy'
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle'
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rainy'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snowy'
  if ([95, 96, 99].includes(code)) return 'thunderstorm'
  return 'weather conditions available'
}
