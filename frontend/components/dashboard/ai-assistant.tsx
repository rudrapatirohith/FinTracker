"use client"

import type React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { useAuth } from "@/components/auth/auth-provider"
import { API, apiRequest } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Activity,
  AudioLines,
  Check,
  ChevronDown,
  Copy,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"

interface Message {
  role: "user" | "assistant"
  content: string
}

// The Web Speech API is not part of the standard DOM type declarations and
// remains unavailable in some browsers. Keep the small surface we use typed.
interface SpeechRecognitionResultLike {
  readonly 0: { readonly transcript: string }
}
interface SpeechRecognitionEventLike extends Event {
  readonly results: ArrayLike<SpeechRecognitionResultLike>
}
interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: Event) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
}

const DEFAULT_PROMPTS = [
  { title: "Read my cash flow", detail: "Summarize money in and out", prompt: "Summarize my cash flow for this month." },
  { title: "Understand spending", detail: "Find my biggest expense patterns", prompt: "Help me understand my spending patterns." },
  { title: "Review my loans", detail: "Explain balances and repayments", prompt: "Summarize my current loan and repayment picture." },
]

export default function AIAssistant() {
  const { accessToken } = useAuth()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [listening, setListening] = useState(false)
  const [notice, setNotice] = useState("")
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const suggestions = pathname.includes("/analytics")
    ? [
        { title: "Explain my cash flow", detail: "What changed this period?", prompt: "Explain my cash flow and the main changes this period." },
        { title: "Find spending patterns", detail: "Where is most going?", prompt: "What patterns should I look for in my spending?" },
        { title: "Review debt service", detail: "Understand repayment activity", prompt: "Help me review my loan repayments and debt obligations." },
      ]
    : pathname.includes("/loans")
      ? [
          { title: "Review my loans", detail: "Summarize balances and payments", prompt: "Summarize my current loan and repayment picture." },
          { title: "Explain interest", detail: "Understand interest paid", prompt: "Help me understand the interest I have paid on my loans." },
          { title: "Plan a repayment", detail: "Explore repayment questions", prompt: "What should I consider when planning loan repayments?" },
        ]
      : DEFAULT_PROMPTS

  useEffect(() => {
    if (!open) return
    const timeout = window.setTimeout(() => inputRef.current?.focus(), 160)
    return () => window.clearTimeout(timeout)
  }, [open])

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [messages, loading])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])

  useEffect(() => () => recognitionRef.current?.stop(), [])

  const sendMessage = useCallback(async (text: string) => {
    const cleanText = text.trim()
    if (!cleanText || loading) return

    const nextHistory = [...messages, { role: "user" as const, content: cleanText }].slice(-10)
    setMessages(nextHistory)
    setInput("")
    setNotice("")
    setLoading(true)

    if (!accessToken) {
      setMessages((previous) => [...previous, {
        role: "assistant",
        content: "Your session has expired. Sign in again to continue using your financial assistant.",
      }])
      setLoading(false)
      return
    }

    try {
      const result = await apiRequest<{ response: string }>(API.aiChat, accessToken, {
        method: "POST",
        body: JSON.stringify({ message: cleanText, history: nextHistory.slice(0, -1) }),
      })
      setMessages((previous) => [...previous, { role: "assistant", content: result.response }])
    } catch (requestError) {
      console.error("AI assistant request failed:", requestError)
      setMessages((previous) => [...previous, {
        role: "assistant",
        content: requestError instanceof Error
          ? requestError.message
          : "The financial assistant is temporarily unavailable. Please try again.",
      }])
    } finally {
      setLoading(false)
    }
  }, [accessToken, loading, messages])

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    void sendMessage(input)
  }

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }

    const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognitionAPI) {
      setNotice("Voice input is not supported in this browser. You can still type your question.")
      return
    }

    try {
      const recognition = new SpeechRecognitionAPI()
      recognition.lang = "en-US"
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      recognition.onresult = (event) => {
        setInput(event.results[0][0].transcript)
        setNotice("")
        setListening(false)
        inputRef.current?.focus()
      }
      recognition.onerror = () => {
        setNotice("Voice input stopped. Please try again or type your question.")
        setListening(false)
      }
      recognition.onend = () => setListening(false)
      recognition.start()
      recognitionRef.current = recognition
      setListening(true)
      setNotice("")
    } catch {
      setNotice("Your browser could not start voice input. Please type your question instead.")
      setListening(false)
    }
  }

  const copyMessage = async (content: string, index: number) => {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedIndex(index)
      window.setTimeout(() => setCopiedIndex((current) => current === index ? null : current), 1400)
    } catch {
      setNotice("Clipboard access is unavailable in this browser.")
    }
  }

  const hasMessages = messages.length > 0

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className={cn("ft-ai-launcher fixed bottom-6 right-6 z-50 flex items-center justify-center", open && "is-open")}
        aria-label={open ? "Close FinTracker assistant" : "Open FinTracker assistant"}
        aria-expanded={open}
        aria-controls="ft-ai-workspace"
      >
        {open ? <X size={21} /> : <><span className="ft-ai-launcher-aura" /><Sparkles size={21} /></>}
      </button>

      <section
        id="ft-ai-workspace"
        role="dialog"
        aria-label="FinTracker AI assistant"
        aria-modal="false"
        aria-hidden={!open}
        className={cn("ft-ai-workspace fixed z-50 flex flex-col", open ? "is-open" : "is-closed")}
      >
        <header className="ft-ai-topbar">
          <div className="ft-ai-brand">
            <span className="ft-ai-brand-mark"><Sparkles size={17} /></span>
            <span><strong>FinTracker intelligence</strong><small>YOUR FINANCIAL COPILOT</small></span>
          </div>
          <div className="ft-ai-top-actions">
            {hasMessages && <button type="button" onClick={() => { setMessages([]); setNotice(""); }} aria-label="Start a new conversation" title="New conversation"><Plus size={16} /></button>}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant"><ChevronDown size={18} /></button>
          </div>
        </header>

        <div className="ft-ai-status"><span><i /> READY WHEN YOU ARE</span><span><ShieldCheck size={12} /> PRIVATE SESSION</span></div>

        <div className="ft-ai-thread" ref={scrollRef} aria-live="polite">
          {!hasMessages ? (
            <div className="ft-ai-welcome">
              <div className="ft-ai-welcome-orbit"><span /><i /><b /><Sparkles size={23} /></div>
              <span className="ft-ai-eyebrow">A CLEARER VIEW STARTS HERE</span>
              <h2>Let's make sense<br />of your <em>money.</em></h2>
              <p>Ask a question about your records, explore a pattern, or think through your next financial decision.</p>
              <div className="ft-ai-prompt-label">START WITH A QUESTION</div>
              <div className="ft-ai-prompt-grid">
                {suggestions.map((suggestion) => (
                  <button key={suggestion.title} type="button" onClick={() => void sendMessage(suggestion.prompt)}>
                    <span><strong>{suggestion.title}</strong><small>{suggestion.detail}</small></span><span className="ft-ai-prompt-arrow">↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ft-ai-messages">
              <div className="ft-ai-date-divider"><span /> CONVERSATION <span /></div>
              {messages.map((message, index) => (
                <article className={cn("ft-ai-message", message.role === "user" ? "from-user" : "from-assistant")} key={index}>
                  {message.role === "assistant" && <span className="ft-ai-message-mark"><Sparkles size={13} /></span>}
                  <div className="ft-ai-message-body">
                    <span className="ft-ai-message-author">{message.role === "user" ? "YOU" : "FINTRACKER AI"}</span>
                    <div className="ft-ai-message-content">{message.content}</div>
                    {message.role === "assistant" && <div className="ft-ai-message-tools"><button type="button" onClick={() => void copyMessage(message.content, index)}>{copiedIndex === index ? <Check size={12} /> : <Copy size={12} />}{copiedIndex === index ? "Copied" : "Copy"}</button></div>}
                  </div>
                </article>
              ))}
              {loading && <div className="ft-ai-thinking"><span className="ft-ai-message-mark"><Sparkles size={13} /></span><span><i /><i /><i /></span><small>Working through your question</small></div>}
            </div>
          )}
        </div>

        {notice && <div className="ft-ai-notice" role="status">{notice}</div>}

        {hasMessages && !loading && (
          <div className="ft-ai-followup"><span>KEEP EXPLORING</span>{suggestions.slice(0, 2).map((suggestion) => <button type="button" key={suggestion.title} onClick={() => void sendMessage(suggestion.prompt)}>{suggestion.title} ↗</button>)}</div>
        )}

        <form className="ft-ai-composer" onSubmit={handleSubmit}>
          <div className="ft-ai-composer-shell">
            <Input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about your financial picture..."
              disabled={loading}
              aria-label="Ask FinTracker a question"
            />
            <div className="ft-ai-composer-actions">
              <button type="button" onClick={toggleVoice} className={cn("ft-ai-mic", listening && "is-listening")} aria-label={listening ? "Stop voice input" : "Start voice input"} title={listening ? "Stop voice input" : "Voice input"}>
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
              <Button type="submit" size="icon" disabled={loading || !input.trim()} aria-label="Send message" className="ft-ai-send">
                {loading ? <Activity size={16} className="animate-pulse" /> : <Send size={15} />}
              </Button>
            </div>
          </div>
          <div className="ft-ai-composer-foot"><span><AudioLines size={12} /> {listening ? "Listening…" : "Enter to send · Shift + Enter for a new line"}</span><span>AI can make mistakes. Verify important details.</span></div>
        </form>
      </section>
    </>
  )
}
