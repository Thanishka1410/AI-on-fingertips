import * as electron from 'electron'
import type {
  ApplyPlanRequest,
  AppSettings,
  ChatRequest,
  ChatResponse,
  ChatSession,
  FileRecord,
  LocalData,
  OrganizationPlan,
  SearchFilesRequest,
} from '../shared/types.js'

const { contextBridge, ipcRenderer } = electron
const api = {
  getData: (): Promise<LocalData> => ipcRenderer.invoke('app:get-data'),
  saveSettings: (settings: AppSettings): Promise<AppSettings> => ipcRenderer.invoke('settings:save', settings),
  listChats: (): Promise<ChatSession[]> => ipcRenderer.invoke('chat:list'),
  createChat: (): Promise<ChatSession> => ipcRenderer.invoke('chat:create'),
  deleteChat: (sessionId: string): Promise<void> => ipcRenderer.invoke('chat:delete', sessionId),
  sendChat: (request: ChatRequest): Promise<ChatResponse> => ipcRenderer.invoke('chat:send', request),
  selectFolder: (): Promise<string | undefined> => ipcRenderer.invoke('files:select-folder'),
  scanFolder: (folderPath: string): Promise<OrganizationPlan> => ipcRenderer.invoke('files:scan-folder', folderPath),
  applyPlan: (request: ApplyPlanRequest): Promise<{ applied: unknown[] }> => ipcRenderer.invoke('files:apply-plan', request),
  undoLast: (): Promise<{ undone: unknown[] }> => ipcRenderer.invoke('files:undo-last'),
  searchFiles: (request: SearchFilesRequest): Promise<FileRecord[]> => ipcRenderer.invoke('files:search', request),
}

contextBridge.exposeInMainWorld('askMe', api)

export type AskMeApi = typeof api
