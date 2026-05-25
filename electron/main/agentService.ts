import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import { DynamicStructuredTool } from '@langchain/core/tools'
import crypto from 'node:crypto'
import { z } from 'zod'
import { applyPlan, scanFolder, searchFiles, summarizeDocument, undoLastAction } from './fileService.js'
import { readData, updateData } from './localDb.js'
import type { ChatMessage, ChatRequest, ChatResponse, ChatSession } from '../shared/types.js'

const id = () => crypto.randomUUID()

const systemPrompt = `You are AskMe, a careful personal desktop AI agent.
You can chat normally and help users organize files, but you must follow these safety rules:
- Never scan the whole system automatically.
- Only scan a folder after the user selects or provides that folder.
- Never move, rename, or delete files without explicit confirmation.
- Always explain that AskMe shows a preview before changes.
- Keep file access local and secure.`

export async function sendChat(request: ChatRequest): Promise<ChatResponse> {
  const data = await readData()
  const settings = data.settings
  const session = getOrCreateSession(data.chats, request.sessionId, request.message)
  const userMessage: ChatMessage = {
    id: id(),
    role: 'user',
    content: request.message,
    createdAt: new Date().toISOString(),
  }
  session.messages.push(userMessage)

  const toolResult = await maybeRunTool(request.message)
  const assistantContent = await generateResponse(session, settings.geminiApiKey, settings.geminiModel, toolResult)
  const assistantMessage: ChatMessage = {
    id: id(),
    role: 'assistant',
    content: assistantContent,
    createdAt: new Date().toISOString(),
  }
  session.messages.push(assistantMessage)
  session.updatedAt = new Date().toISOString()

  await updateData((stored) => {
    const existingIndex = stored.chats.findIndex((item) => item.id === session.id)
    if (existingIndex >= 0) {
      stored.chats[existingIndex] = session
    } else {
      stored.chats = [session, ...stored.chats]
    }
  })

  return { session, assistantMessage }
}

export async function listChats(): Promise<ChatSession[]> {
  const data = await readData()
  return data.chats
}

export async function createChat(): Promise<ChatSession> {
  const session: ChatSession = {
    id: id(),
    title: 'New Chat',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [],
  }
  await updateData((data) => {
    data.chats = [session, ...data.chats]
  })
  return session
}

export async function deleteChat(sessionId: string): Promise<void> {
  await updateData((data) => {
    data.chats = data.chats.filter((chat) => chat.id !== sessionId)
  })
}

function getOrCreateSession(chats: ChatSession[], sessionId: string | undefined, firstMessage: string): ChatSession {
  const existing = chats.find((chat) => chat.id === sessionId)
  if (existing) return structuredClone(existing)

  return {
    id: id(),
    title: firstMessage.slice(0, 42) || 'New Chat',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messages: [],
  }
}

async function generateResponse(session: ChatSession, apiKey: string, model: string, toolResult: string | undefined): Promise<string> {
  if (!apiKey) {
    return [
      'Gemini is not connected yet. Add your API key in Settings to enable context-aware AI replies.',
      toolResult ? `\nLocal tool result:\n${toolResult}` : '',
    ].join('')
  }

  const llm = new ChatGoogleGenerativeAI({
    apiKey,
    model,
    temperature: 0.4,
  })

  const history = session.messages
    .slice(-12)
    .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
    .join('\n')

  const response = await llm.invoke(`${systemPrompt}

Conversation:
${history}

${toolResult ? `A local AskMe tool already ran and returned:\n${toolResult}\n` : ''}
Reply as a concise desktop assistant. If a file operation is requested, emphasize preview and confirmation.`)

  if (typeof response.content === 'string') {
    return response.content
  }
  return response.content.map((part) => ('text' in part ? part.text : '')).join('')
}

const scanSelectedFolderTool = new DynamicStructuredTool({
  name: 'scan_selected_folder',
  description: 'Scans a user-selected folder and returns a safe organization preview.',
  schema: z.object({ folderPath: z.string() }),
  func: async ({ folderPath }) => {
    const plan = await scanFolder(folderPath)
    return `Scanned ${plan.files.length} files in ${plan.folderPath}. Categories: ${[...new Set(plan.files.map((file) => file.category))].join(', ') || 'none'}.`
  },
})

const searchKnownFilesTool = new DynamicStructuredTool({
  name: 'search_known_files',
  description: 'Searches files already scanned by AskMe.',
  schema: z.object({ query: z.string(), category: z.string().optional() }),
  func: async ({ query }) => {
    const files = await searchFiles({ query })
    return files.slice(0, 8).map((file) => `${file.name} - ${file.category}`).join('\n') || 'No matching scanned files found.'
  },
})

const undoLastFileOrganizationTool = new DynamicStructuredTool({
  name: 'undo_last_file_organization',
  description: 'Undoes the last confirmed AskMe file organization action.',
  schema: z.object({}),
  func: async () => {
    const result = await undoLastAction()
    return result.undone.length ? `Undid ${result.undone.length} file operations.` : 'There is no organization action to undo.'
  },
})

const summarizeDocumentTool = new DynamicStructuredTool({
  name: 'summarize_document',
  description: 'Summarizes a text-like local document by path.',
  schema: z.object({ filePath: z.string() }),
  func: async ({ filePath }) => summarizeDocument(filePath),
})

const applyConfirmedOrganizationPlanTool = new DynamicStructuredTool({
  name: 'apply_confirmed_organization_plan',
  description: 'Applies a previously previewed and confirmed organization plan.',
  schema: z.object({ planId: z.string(), fileIds: z.array(z.string()) }),
  func: async ({ planId, fileIds }) => {
    const result = await applyPlan({ planId, fileIds })
    return `Applied ${result.applied.length} confirmed file operations.`
  },
})

export const askMeTools = [
  scanSelectedFolderTool,
  searchKnownFilesTool,
  undoLastFileOrganizationTool,
  summarizeDocumentTool,
  applyConfirmedOrganizationPlanTool,
]

async function maybeRunTool(message: string): Promise<string | undefined> {
  const lower = message.toLowerCase()

  if (lower.includes('undo')) {
    return undoLastFileOrganizationTool.invoke({})
  }

  if (lower.includes('search')) {
    return searchKnownFilesTool.invoke({ query: message.replace(/search/gi, '').trim() })
  }

  return undefined
}
