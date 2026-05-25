import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { createBrowserAskMe } from './browserAskMe'
import type { AppSettings, ChatMessage, ChatSession, LocalData } from '../electron/shared/types'

const emptySettings: AppSettings = {
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  voiceResponses: false,
}

if (!window.askMe) {
  Object.defineProperty(window, 'askMe', {
    configurable: true,
    value: createBrowserAskMe(),
  })
}

function App() {
  const [view, setView] = useState<'chat' | 'settings'>('chat')
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string>()
  const [input, setInput] = useState('')
  const [isThinking, setIsThinking] = useState(false)
  const [settings, setSettings] = useState<AppSettings>(emptySettings)
  const [status, setStatus] = useState('Ask weather, time, date, calculations, or anything else.')

  const activeSession = useMemo(
    () => sessions.find((session) => session.id === activeSessionId),
    [activeSessionId, sessions],
  )

  async function boot() {
    const data: LocalData = await window.askMe.getData()
    setSessions(data.chats)
    setSettings(data.settings)
    setActiveSessionId(data.chats[0]?.id)
  }

  useEffect(() => {
    void boot()
  }, [])

  useEffect(() => {
    document.getElementById('message-end')?.scrollIntoView({ behavior: 'smooth' })
  }, [activeSession?.messages.length, isThinking])

  async function startChat() {
    const session = await window.askMe.createChat()
    setSessions((current) => [session, ...current])
    setActiveSessionId(session.id)
    setView('chat')
  }

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault()
    const message = input.trim()
    if (!message) return

    setInput('')
    setIsThinking(true)
    setView('chat')

    const optimisticUser: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: message,
      createdAt: new Date().toISOString(),
    }

    let sessionId = activeSessionId
    if (!sessionId) {
      const session = await window.askMe.createChat()
      sessionId = session.id
      setActiveSessionId(session.id)
      setSessions((current) => [{ ...session, messages: [optimisticUser] }, ...current])
    } else {
      setSessions((current) =>
        current.map((session) =>
          session.id === sessionId ? { ...session, messages: [...session.messages, optimisticUser] } : session,
        ),
      )
    }

    try {
      const response = await window.askMe.sendChat({ sessionId, message })
      setSessions((current) =>
        [response.session, ...current.filter((session) => session.id !== response.session.id)].sort(
          (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
        ),
      )
      setActiveSessionId(response.session.id)
      if (settings.voiceResponses) speak(response.assistantMessage.content)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'AskMe could not send the message.')
    } finally {
      setIsThinking(false)
    }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault()
    const saved = await window.askMe.saveSettings(settings)
    setSettings(saved)
    setStatus('Settings saved.')
    setView('chat')
  }

  function listen() {
    const SpeechRecognition = window.webkitSpeechRecognition || window.SpeechRecognition
    if (!SpeechRecognition) {
      setStatus('Voice input is not available in this browser.')
      return
    }
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      setInput(event.results[0][0].transcript)
    }
    recognition.start()
  }

  function speak(text: string) {
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
  }

  return (
    <main className="flex h-screen bg-[#f6f5ef] text-[#22251f]">
      <aside className="flex w-72 shrink-0 flex-col border-r border-[#d8d5c9] bg-[#eeece2]">
        <div className="border-b border-[#d8d5c9] px-5 py-4">
          <div className="text-2xl font-semibold">AskMe</div>
          <div className="text-sm text-[#6d6a60]">Web AI response giver</div>
        </div>

        <div className="grid gap-2 px-3 py-4">
          <button
            className={`rounded-md px-3 py-2 text-left text-sm font-medium ${
              view === 'chat' ? 'bg-[#253b36] text-white' : 'text-[#3b3a34] hover:bg-[#e1ded2]'
            }`}
            onClick={() => setView('chat')}
            type="button"
          >
            Chat
          </button>
          <button
            className={`rounded-md px-3 py-2 text-left text-sm font-medium ${
              view === 'settings' ? 'bg-[#253b36] text-white' : 'text-[#3b3a34] hover:bg-[#e1ded2]'
            }`}
            onClick={() => setView('settings')}
            type="button"
          >
            Settings
          </button>
        </div>

        <div className="flex items-center justify-between px-4 pb-2">
          <span className="text-xs font-semibold uppercase text-[#716d62]">Chats</span>
          <button className="rounded bg-[#253b36] px-2 py-1 text-xs text-white" onClick={startChat} type="button">
            New
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
          {sessions.map((session) => (
            <button
              className={`mb-2 w-full rounded-md px-3 py-2 text-left text-sm ${
                session.id === activeSessionId ? 'bg-white shadow-sm' : 'hover:bg-[#e1ded2]'
              }`}
              key={session.id}
              onClick={() => {
                setActiveSessionId(session.id)
                setView('chat')
              }}
              type="button"
            >
              <div className="truncate font-medium">{session.title}</div>
              <div className="truncate text-xs text-[#777267]">{session.messages.length} messages</div>
            </button>
          ))}
        </div>

        <div className="border-t border-[#d8d5c9] px-4 py-3 text-xs text-[#6d6a60]">{status}</div>
      </aside>

      {view === 'chat' ? (
        <ChatScreen
          input={input}
          isThinking={isThinking}
          messages={activeSession?.messages ?? []}
          onInput={setInput}
          onListen={listen}
          onSend={sendMessage}
        />
      ) : (
        <SettingsScreen settings={settings} onSave={saveSettings} onSettings={setSettings} />
      )}
    </main>
  )
}

function ChatScreen(props: {
  input: string
  isThinking: boolean
  messages: ChatMessage[]
  onInput: (value: string) => void
  onListen: () => void
  onSend: (event?: FormEvent) => void
}) {
  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <div className="border-b border-[#d8d5c9] px-8 py-5">
        <h1 className="text-2xl font-semibold">Chat</h1>
        <p className="mt-1 text-sm text-[#6d6a60]">Try: “weather in Hyderabad”, “25*18”, “date”, or “time”.</p>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-8 py-6">
        {props.messages.length === 0 && (
          <div className="rounded-lg border border-[#d8d5c9] bg-white px-4 py-3 text-[#777267]">
            Hi, I am AskMe. Ask me for weather, calculations, date, time, or general answers.
          </div>
        )}

        {props.messages.map((message) => (
          <div className={`mb-4 flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`} key={message.id}>
            <div
              className={`max-w-3xl whitespace-pre-wrap rounded-lg px-4 py-3 leading-7 ${
                message.role === 'user' ? 'bg-[#253b36] text-white' : 'border border-[#d8d5c9] bg-white'
              }`}
            >
              {message.content}
            </div>
          </div>
        ))}

        {props.isThinking && <div className="rounded-lg border border-[#d8d5c9] bg-white px-4 py-3">AskMe is typing...</div>}
        <div id="message-end" />
      </div>

      <form className="border-t border-[#d8d5c9] bg-[#f0eee5] p-5" onSubmit={props.onSend}>
        <div className="flex gap-3">
          <button className="rounded-md border border-[#bcb7aa] px-4" onClick={props.onListen} type="button">
            Mic
          </button>
          <input
            className="min-w-0 flex-1 rounded-md border border-[#cfcbbf] bg-white px-4 py-3 outline-none focus:border-[#253b36]"
            onChange={(event) => props.onInput(event.target.value)}
            placeholder="Ask anything..."
            value={props.input}
          />
          <button className="rounded-md bg-[#253b36] px-5 font-semibold text-white" type="submit">
            Send
          </button>
        </div>
      </form>
    </section>
  )
}

function SettingsScreen(props: {
  settings: AppSettings
  onSave: (event: FormEvent) => void
  onSettings: (settings: AppSettings) => void
}) {
  return (
    <section className="flex-1 px-8 py-7">
      <form className="max-w-2xl rounded-lg border border-[#d8d5c9] bg-white p-6" onSubmit={props.onSave}>
        <h1 className="mb-5 text-2xl font-semibold">Settings</h1>
        <label className="mb-4 block">
          <span className="mb-2 block text-sm font-semibold">Gemini API Key</span>
          <input
            className="w-full rounded-md border border-[#cfcbbf] px-3 py-2"
            onChange={(event) => props.onSettings({ ...props.settings, geminiApiKey: event.target.value })}
            placeholder="Stored in this browser"
            type="password"
            value={props.settings.geminiApiKey}
          />
        </label>
        <label className="mb-4 block">
          <span className="mb-2 block text-sm font-semibold">Gemini Model</span>
          <input
            className="w-full rounded-md border border-[#cfcbbf] px-3 py-2"
            onChange={(event) => props.onSettings({ ...props.settings, geminiModel: event.target.value })}
            value={props.settings.geminiModel}
          />
        </label>
        <label className="mb-5 flex items-center gap-3">
          <input
            checked={props.settings.voiceResponses}
            onChange={(event) => props.onSettings({ ...props.settings, voiceResponses: event.target.checked })}
            type="checkbox"
          />
          <span>Read assistant responses aloud</span>
        </label>
        <button className="rounded-md bg-[#253b36] px-5 py-3 font-semibold text-white" type="submit">
          Save Settings
        </button>
      </form>
    </section>
  )
}

export default App
