import * as electron from 'electron'
import path from 'node:path'
import { createChat, deleteChat, listChats, sendChat } from './agentService.js'
import { applyPlan, scanFolder, searchFiles, selectFolder, undoLastAction } from './fileService.js'
import { readData, updateData } from './localDb.js'
import type { ApplyPlanRequest, AppSettings, ChatRequest, SearchFilesRequest } from '../shared/types.js'

const { app, BrowserWindow, ipcMain } = electron
const isDev = process.env.ASKME_DEV_SERVER === '1'

let mainWindow: InstanceType<typeof BrowserWindow> | undefined

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 680,
    title: 'AskMe',
    backgroundColor: '#f7f7f4',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  if (isDev) {
    await mainWindow.loadURL('http://127.0.0.1:5173')
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle('app:get-data', () => readData())
  ipcMain.handle('settings:save', async (_event, settings: AppSettings) => {
    const data = await updateData((stored) => {
      stored.settings = settings
    })
    return data.settings
  })

  ipcMain.handle('chat:list', () => listChats())
  ipcMain.handle('chat:create', () => createChat())
  ipcMain.handle('chat:delete', (_event, sessionId: string) => deleteChat(sessionId))
  ipcMain.handle('chat:send', (_event, request: ChatRequest) => sendChat(request))

  ipcMain.handle('files:select-folder', () => selectFolder())
  ipcMain.handle('files:scan-folder', (_event, folderPath: string) => scanFolder(folderPath))
  ipcMain.handle('files:apply-plan', (_event, request: ApplyPlanRequest) => applyPlan(request))
  ipcMain.handle('files:undo-last', () => undoLastAction())
  ipcMain.handle('files:search', (_event, request: SearchFilesRequest) => searchFiles(request))
}

app.whenReady().then(async () => {
  registerIpc()
  await createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
