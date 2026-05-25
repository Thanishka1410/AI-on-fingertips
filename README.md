# AskMe

AskMe is a simple web AI chatbot built with React, TypeScript, Vite, Tailwind CSS, and Gemini API.

It works as a response-giving assistant for:

- General questions
- Weather
- Calculator queries
- Date
- Time
- Voice input
- Optional text-to-speech responses
- Chat history stored in the browser

## Tech Stack

- React.js
- TypeScript
- Vite
- Tailwind CSS
- Gemini API
- Browser localStorage for chat history and settings

## Features

- Chat interface
- New chat option
- Chat history sidebar
- Typing indicator
- Voice input using browser speech recognition
- Text-to-speech response option
- Gemini-powered general answers
- Built-in date and time replies
- Built-in calculator support
- Weather lookup using Open-Meteo

## Project Structure

```text
AskMe
├─ src
│  ├─ App.tsx           # Main chat UI
│  ├─ browserAskMe.ts   # Browser chat logic, Gemini, weather, calculator, date/time
│  ├─ index.css         # Tailwind/global styles
│  ├─ main.tsx          # React entry
│  └─ vite-env.d.ts     # Browser/global typings
├─ public
├─ package.json
├─ vite.config.ts
└─ README.md
```

## Installation

```powershell
npm.cmd install
```

Use `npm.cmd` on Windows if PowerShell blocks `npm.ps1`.

## Gemini Setup

Create a `.env` file in the project root:

```text
VITE_GEMINI_API_KEY=your_gemini_api_key_here
```

You can also paste the API key inside the app's Settings screen. Settings are saved in browser localStorage.

## Run Locally

```powershell
npm.cmd run web
```

Open:

```text
http://127.0.0.1:5173
```

## Build

```powershell
npm.cmd run build
```

## Example Prompts

```text
hi
weather in Hyderabad
25 * 18
calculate (50 + 20) / 2
date
time
```

## Notes

- This version is focused on web chat only.
- File organizer features were removed.
- Chat history is stored locally in the browser.
- Weather data is fetched from Open-Meteo.
