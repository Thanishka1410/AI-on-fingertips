import * as electron from 'electron'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { AppSettings, LocalData } from '../shared/types.js'

const { app } = electron
const defaultSettings: AppSettings = {
  geminiApiKey: loadGeminiKey(),
  geminiModel: 'gemini-2.5-flash',
  voiceResponses: false,
}

const defaultData: LocalData = {
  chats: [],
  recentPlans: [],
  undoStack: [],
  settings: defaultSettings,
}

const dataPath = () => path.join(app.getPath('userData'), 'askme-data.json')

export async function readData(): Promise<LocalData> {
  try {
    const raw = await fs.readFile(dataPath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<LocalData>
    return {
      chats: parsed.chats ?? [],
      recentPlans: parsed.recentPlans ?? [],
      undoStack: parsed.undoStack ?? [],
      settings: { ...defaultSettings, ...parsed.settings },
    }
  } catch {
    await writeData(defaultData)
    return structuredClone(defaultData)
  }
}

export async function writeData(data: LocalData): Promise<void> {
  await fs.mkdir(path.dirname(dataPath()), { recursive: true })
  await fs.writeFile(dataPath(), JSON.stringify(data, null, 2), 'utf8')
}

export async function updateData(mutator: (data: LocalData) => void | Promise<void>): Promise<LocalData> {
  const data = await readData()
  await mutator(data)
  await writeData(data)
  return data
}

function loadGeminiKey(): string {
  if (process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY
  }

  const envPath = path.join(process.cwd(), '.env')
  if (!fsSync.existsSync(envPath)) {
    return ''
  }

  const geminiLine = fsSync
    .readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find((line) => line.trim().startsWith('GEMINI_API_KEY='))

  return geminiLine?.split('=').slice(1).join('=').trim() ?? ''
}
