# AskMe

AskMe is a desktop AI agent built with Electron, React, TypeScript, Tailwind CSS, LangChain, and Gemini. It works as a local personal assistant for chat and safe file organization.

## Features

- ChatGPT-style chat UI with chat history and new chats
- Gemini API integration through LangChain
- Local conversation memory in a JSON database
- Voice input and optional text-to-speech responses
- Secure Electron preload API with context isolation
- Folder picker based scanning
- File categorization, rename suggestions, duplicate detection, search, preview, apply, and undo
- Safety-first file operations: AskMe never scans the whole system and never moves files without confirmation

## Folder Structure

```text
AskMe
├─ electron
│  ├─ main
│  │  ├─ agentService.ts      # LangChain/Gemini chat workflow and tool routing
│  │  ├─ fileService.ts       # Local folder scan, categorize, move, undo, duplicate logic
│  │  ├─ localDb.ts           # Local JSON database in Electron userData
│  │  └─ main.ts              # Electron window and IPC handlers
│  ├─ preload
│  │  └─ preload.ts           # Secure renderer API bridge
│  └─ shared
│     └─ types.ts             # Shared app, chat, file, and settings types
├─ src
│  ├─ App.tsx                 # React desktop UI screens
│  ├─ index.css               # Tailwind CSS and global styles
│  ├─ main.tsx                # React entry
│  └─ vite-env.d.ts           # Renderer globals and preload API typing
├─ dist                       # Built React app
├─ dist-electron              # Built Electron backend
├─ package.json
├─ tsconfig.electron.json
└─ vite.config.ts
```

## Installation

```powershell
npm.cmd install
```

PowerShell may block `npm.ps1` on some Windows machines. Use `npm.cmd` if that happens.

## Development

```powershell
npm.cmd run dev
```

This starts Vite, watches the Electron TypeScript files, waits for both builds, then launches the Electron desktop app.

## Gemini Setup

AskMe reads `GEMINI_API_KEY` from a local `.env` file and also lets you override it from Settings.

1. Copy `.env.example` to `.env`.
2. Set `GEMINI_API_KEY`.
3. Open AskMe.
4. Keep the default model or set another Gemini chat model in Settings.
5. Save settings if you want the UI value to override `.env`.

The `.env` file is ignored by Git. Settings are stored locally in Electron's user data JSON file.

## Build

```powershell
npm.cmd run build
```

This compiles the React renderer and Electron main/preload code.

## Windows Installer

```powershell
npm.cmd run dist
```

The installer output is written to:

```text
release/
```

## Safety Rules

- AskMe scans only the manually selected folder.
- AskMe does not scan the whole computer automatically.
- AskMe shows a preview before organization.
- AskMe moves or renames files only after the user clicks Apply Selected.
- AskMe records undo history for confirmed organization actions.
- File access stays local through Electron main-process IPC.
