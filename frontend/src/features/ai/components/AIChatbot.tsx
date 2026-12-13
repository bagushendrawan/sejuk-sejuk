import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import {
  ArrowUpIcon,
  ChatCircleTextIcon,
  SparkleIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ErrorText, Field, message } from '../../../components/common'
import { ApiError, request } from '../../../services/api'
import type { User } from '../../../services/api'

type Turn = { question: string; answer: string }
type Mode = 'assistant' | 'insight'

export function AIChatbot({
  token,
  signOut,
}: {
  token: string
  signOut: () => void
}) {
  const [mode, setMode] = useState<Mode>('assistant')
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const panel = useRef<HTMLDialogElement>(null)
  const transcript = useRef<HTMLDivElement>(null)
  const active = useRef<AbortController | null>(null)
  const company = useRef<string | null>(null)
  const title = useId()

  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight
  }, [turns, ready, busy])

  function cancel() {
    active.current?.abort()
    active.current = null
    setBusy(false)
  }

  function failed(failure: unknown, scope?: string) {
    if (
      failure instanceof ApiError &&
      (failure.status === 401 ||
        failure.status === 403 ||
        (scope === 'chat' && failure.status === 409))
    ) {
      setTurns([])
      setQuestion('')
      signOut()
      return
    }
    setError(message(failure))
  }

  async function open() {
    panel.current?.showModal()
    setReady(false)
    setError('')
    const controller = new AbortController()
    active.current = controller
    try {
      const { user } = await request<{ user: User & { company_id: string } }>(
        'auth/me',
        token,
        { signal: controller.signal },
      )
      if (controller.signal.aborted) return
      if (!user.company_id || !['admin', 'manager'].includes(user.role)) {
        signOut()
        return
      }
      if (company.current && company.current !== user.company_id) {
        setTurns([])
        setQuestion('')
      }
      company.current = user.company_id
      setReady(true)
    } catch (failure) {
      if (!controller.signal.aborted) failed(failure)
    } finally {
      if (active.current === controller) active.current = null
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (active.current || !ready || !text || !company.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      const path = mode === 'assistant' ? 'assistant/chat' : 'insight/analyze'
      const { answer } = await request<{ answer: string }>(
        'ai/' + path,
        token,
        {
          method: 'POST',
          signal: controller.signal,
          body: {
            question: text,
            history: turns.slice(-3).map((turn) => turn.question),
            session_company: company.current,
          },
        },
      )
      if (controller.signal.aborted) return
      setTurns((current) => [...current.slice(-19), { question: text, answer }])
      setQuestion('')
    } catch (failure) {
      if (!controller.signal.aborted) failed(failure, 'chat')
    } finally {
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return (
    <>
      <Button
        className="fixed right-4 bottom-20 z-10 shadow-md lg:bottom-5"
        type="button"
        size="lg"
        aria-haspopup="dialog"
        onClick={() => void open()}
      >
        <ChatCircleTextIcon aria-hidden="true" /> Ask AI
      </Button>
      <dialog
        ref={panel}
        aria-labelledby={title}
        onClose={cancel}
        className="fixed inset-auto right-3 bottom-20 m-0 max-h-[calc(100dvh-6rem)] w-[min(30rem,calc(100%-1.5rem))] max-w-none overflow-auto rounded-lg border bg-card text-card-foreground shadow-lg backdrop:bg-black/40 lg:right-5 lg:bottom-5"
      >
        <div className="grid gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id={title} className="text-base font-semibold">
              Operations assistant
            </h2>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Close assistant"
              onClick={() => panel.current?.close()}
            >
              <XIcon aria-hidden="true" />
            </Button>
          </div>
          <ErrorText error={error} />
          {!ready && !error && <p role="status">Checking workspace access…</p>}
          {ready && (
            <>
              <div
                ref={transcript}
                role="log"
                aria-label="Conversation"
                className="chat-transcript"
              >
                {turns.length === 0 && (
                  <div className="chat-empty">
                    <SparkleIcon aria-hidden="true" />
                    <strong>How can I help?</strong>
                    <p>Ask about jobs, payments, or technician workload.</p>
                  </div>
                )}
                {turns.map((turn, index) => (
                  <div key={index} className="chat-turn">
                    <div className="chat-user">
                      <span>You</span>
                      <p>{turn.question}</p>
                    </div>
                    <div className="chat-answer">
                      <span>
                        <SparkleIcon aria-hidden="true" /> Operations assistant
                      </span>
                      <div className="chat-markdown">
                        <Markdown remarkPlugins={[remarkGfm]}>
                          {turn.answer}
                        </Markdown>
                      </div>
                    </div>
                  </div>
                ))}
                {busy && (
                  <div className="chat-turn">
                    <div className="chat-user">
                      <span>You</span>
                      <p>{question.trim()}</p>
                    </div>
                    <div className="chat-answer" role="status">
                      <span>
                        <SparkleIcon aria-hidden="true" /> Operations assistant
                      </span>
                      <p>Looking up data…</p>
                    </div>
                  </div>
                )}
              </div>
              <form
                onSubmit={(event) => void submit(event)}
                className="grid gap-2"
              >
                <Field label="Mode">
                  <NativeSelect
                    value={mode}
                    onChange={(event) =>
                      setMode(
                        event.target.value === 'insight'
                          ? 'insight'
                          : 'assistant',
                      )
                    }
                    disabled={busy}
                  >
                    <NativeSelectOption value="assistant">
                      Assistant
                    </NativeSelectOption>
                    <NativeSelectOption value="insight">
                      Operational insight
                    </NativeSelectOption>
                  </NativeSelect>
                </Field>
                <Field label="Question">
                  <Textarea
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    required
                    maxLength={700}
                    rows={2}
                    readOnly={busy}
                    placeholder="Ask a question…"
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault()
                        event.currentTarget.form?.requestSubmit()
                      }
                    }}
                  />
                </Field>
                <p className="chat-hint">
                  Press Enter to send · Shift + Enter for a new line
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" disabled={busy || !question.trim()}>
                    <ArrowUpIcon aria-hidden="true" /> Send
                  </Button>
                  {busy && (
                    <Button type="button" variant="outline" onClick={cancel}>
                      Cancel
                    </Button>
                  )}
                  {turns.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setTurns([])
                        setQuestion('')
                        setError('')
                      }}
                    >
                      <TrashIcon aria-hidden="true" />
                      Clear conversation
                    </Button>
                  )}
                </div>
              </form>
            </>
          )}
        </div>
      </dialog>
    </>
  )
}
