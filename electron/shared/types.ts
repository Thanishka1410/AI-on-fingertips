export type AppView = 'welcome' | 'chat' | 'organizer' | 'preview' | 'history' | 'settings'

export type ChatRole = 'user' | 'assistant' | 'system'

export type ChatMessage = {
  id: string
  role: ChatRole
  content: string
  createdAt: string
}

export type ChatSession = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
}

export type FileCategory =
  | 'Images'
  | 'Videos'
  | 'PDFs'
  | 'Word Documents'
  | 'Excel Files'
  | 'PPTs'
  | 'Code Files'
  | 'Resumes'
  | 'Certificates'
  | 'Notes'
  | 'Projects'
  | 'Others'

export type FileRecord = {
  id: string
  name: string
  suggestedName: string
  extension: string
  path: string
  directory: string
  size: number
  modifiedAt: string
  mimeHint: string
  category: FileCategory
  duplicateGroup?: string
  summary?: string
}

export type OrganizationPlan = {
  id: string
  folderPath: string
  createdAt: string
  files: FileRecord[]
}

export type FileOperation = {
  id: string
  type: 'move' | 'rename'
  fromPath: string
  toPath: string
}

export type UndoAction = {
  id: string
  createdAt: string
  operations: FileOperation[]
}

export type AppSettings = {
  geminiApiKey: string
  geminiModel: string
  voiceResponses: boolean
}

export type LocalData = {
  chats: ChatSession[]
  recentPlans: OrganizationPlan[]
  undoStack: UndoAction[]
  settings: AppSettings
}

export type ChatRequest = {
  sessionId?: string
  message: string
}

export type ChatResponse = {
  session: ChatSession
  assistantMessage: ChatMessage
}

export type ApplyPlanRequest = {
  planId: string
  fileIds: string[]
}

export type SearchFilesRequest = {
  query: string
  category?: FileCategory | 'All'
}
