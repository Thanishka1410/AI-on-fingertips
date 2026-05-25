/// <reference types="vite/client" />

import type { AskMeApi } from '../electron/preload/preload'

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEY?: string
}

declare global {
  interface Window {
    SpeechRecognition?: typeof SpeechRecognition
    webkitSpeechRecognition?: typeof SpeechRecognition
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>
  }

  interface Window {
    askMe: AskMeApi
  }
}
