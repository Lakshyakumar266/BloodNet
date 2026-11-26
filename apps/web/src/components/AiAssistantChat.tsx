import type { BloodNetApiClient } from '@bloodnet/api-client';
import type { AssistantToolTrace } from '@bloodnet/contracts';
import { Check, CheckCircle2, Loader2, RotateCcw, Wrench, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import CopyIcon from './icons/copy-icon';
import SendIcon from './icons/send-icon';
import SparklesIcon from './icons/sparkles-icon';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  source?: string;
  model?: string | null;
  toolsUsed?: AssistantToolTrace[];
  mutated?: boolean;
  timestamp: string;
}

const STARTER_PROMPTS: ReadonlyArray<{ title: string; subtitle: string; prompt: string }> = [
  {
    title: 'Urgent Shortages',
    subtitle: 'Check hospitals running low on O-negative RBCs',
    prompt: 'Which hospitals currently need O-negative RBC units, and who has surplus nearby?',
  },
  {
    title: 'Expiring Stock (72h)',
    subtitle: 'Find blood units expiring soon across the network',
    prompt: 'List blood units expiring within 72 hours so we can prioritize them.',
  },
  {
    title: 'Take Action',
    subtitle: 'Inspect pending requests and donor transfer matches',
    prompt: 'Check pending blood requests and transfer recommendations ready for approval.',
  },
  {
    title: 'Platform & Standards',
    subtitle: 'Ask about FEFO matching or NBTC cold-chain rules',
    prompt: 'Explain how FEFO donor matching, ABO compatibility, and NBTC storage standards work in BloodNet.',
  },
];

function providerDisplayLabel(source?: string, model?: string | null): string {
  if (source === 'OPENROUTER') return model ? `OpenRouter (${model})` : 'OpenRouter';
  if (source === 'MISTRAL') return model ? `Mistral (${model})` : 'Mistral';
  if (source === 'SLM') return model ? `AI (${model})` : 'External AI';
  return 'BloodNet Summary';
}

export function AiAssistantChat({
  client,
  compact = false,
  onClose,
  onWorkspaceMutated,
}: {
  client: BloodNetApiClient;
  compact?: boolean;
  onClose?: () => void;
  onWorkspaceMutated?: () => Promise<void>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxHeight = compact ? 112 : 160;
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
  }, [input, compact]);

  async function sendQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const historyPayload = messages
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await client.askAssistant(trimmed, undefined, historyPayload);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          source: res.source,
          model: res.model,
          toolsUsed: res.toolsUsed ?? [],
          mutated: res.mutated ?? false,
          timestamp: new Date().toISOString(),
        },
      ]);
      if (res.mutated && onWorkspaceMutated) {
        await onWorkspaceMutated();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Unable to reach the assistant right now: ${
            err instanceof Error ? err.message : 'Please try again.'
          }`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion(input);
    }
  }

  async function handleCopy(id: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard optional
    }
  }

  function renderThreadContent() {
    if (messages.length === 0) {
      if (compact) {
        return (
          <div className="flex flex-col justify-center min-h-full py-4 space-y-4">
            <div className="space-y-1.5 text-center px-2">
              <img
                src="/bloodnet-logo.png"
                alt="BloodNet mark"
                width={36}
                height={36}
                className="h-9 w-9 mx-auto object-contain"
              />
              <h4 className="font-brand text-base font-bold text-foreground">
                BloodNet AI Copilot
              </h4>
              <p className="text-xs text-muted-foreground">
                Query live hospital data or raise requests, approve transfers, and resolve alerts.
              </p>
            </div>
            <div className="space-y-2">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(item.prompt)}
                  className="w-full text-left rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs hover:border-primary hover:bg-accent/50 transition-colors cursor-pointer"
                >
                  <div className="font-semibold text-foreground">{item.title}</div>
                  <div className="text-muted-foreground mt-0.5 line-clamp-1">{item.prompt}</div>
                </button>
              ))}
            </div>
          </div>
        );
      }

      return (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="flex flex-col items-center justify-center min-h-full py-10 px-4"
        >
          <div className="w-full max-w-2xl space-y-8 text-center">
            <div className="space-y-3">
              <img
                src="/bloodnet-logo.png"
                alt="BloodNet mark"
                width={44}
                height={44}
                className="h-11 w-11 mx-auto object-contain"
              />
              <h3 className="font-brand text-2xl sm:text-3xl font-bold text-foreground">
                How can I help your blood bank today?
              </h3>
              <p className="text-sm text-muted-foreground max-w-lg mx-auto">
                Ask about hospital stock, shortage risks, or workflow rules, or tell me to create a request, approve a transfer, or log usage.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(item.prompt)}
                  className="rounded-xl border border-border bg-card p-4 hover:border-primary hover:bg-accent/45 transition-colors cursor-pointer space-y-1"
                >
                  <div className="text-sm font-semibold text-foreground">{item.title}</div>
                  <div className="text-xs text-muted-foreground leading-relaxed">
                    {item.subtitle}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      );
    }

    return (
      <div className={compact ? 'space-y-5' : 'max-w-3xl mx-auto w-full space-y-7 py-2'}>
        {messages.map((msg) => (
          <motion.div
            key={msg.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={msg.role === 'user' ? 'flex justify-end' : 'flex items-start gap-3'}
          >
            {msg.role === 'assistant' && (
              <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <SparklesIcon size={15} />
              </span>
            )}

            {msg.role === 'user' ? (
              <div className="max-w-[82%] rounded-2xl bg-secondary px-4 py-2.5 text-sm text-foreground leading-relaxed break-words">
                {msg.content}
              </div>
            ) : (
              <div className="min-w-0 flex-1 space-y-2">
                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {msg.toolsUsed.map((t, idx) => (
                      <span
                        key={`${msg.id}-tool-${idx}`}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                          t.mutated
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-border bg-card text-muted-foreground'
                        }`}
                      >
                        {t.mutated ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-700 shrink-0" />
                        ) : (
                          <Wrench className="h-3 w-3 shrink-0" />
                        )}
                        <span className="truncate max-w-[260px]">{t.summary}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="prose prose-sm prose-slate prose-bloodnet max-w-none text-sm text-foreground break-words">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({ children }) => (
                        <div className="my-2.5 w-full overflow-x-auto rounded-xl border border-border bg-card">
                          <table className="w-full">{children}</table>
                        </div>
                      ),
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                </div>

                <div className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground">
                  <span>
                    {msg.source ? providerDisplayLabel(msg.source, msg.model) : 'BloodNet AI'}
                  </span>
                  <span className="tabular-nums">
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(msg.id, msg.content)}
                    className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                    aria-label="Copy response"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon size={13} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        ))}

        {sending && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <SparklesIcon size={15} className="animate-pulse" />
            </span>
            <span>Running BloodNet tools and checking live hospital records…</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    );
  }

  const rootContainerClass = compact
    ? 'flex flex-col h-full rounded-2xl border border-border bg-card overflow-hidden'
    : 'flex flex-col flex-1 min-h-0 bg-background';

  const composerFormClass = compact
    ? 'flex flex-col'
    : 'max-w-3xl mx-auto flex flex-col rounded-2xl border border-input bg-card transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/20';

  return (
    <div className={rootContainerClass}>
      {compact ? (
        <div className="shrink-0 px-4 py-3 flex items-center justify-between gap-2 text-foreground shadow-[inset_0_-1px_0_0_var(--border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <SparklesIcon size={15} />
            </span>
            <span className="text-sm font-semibold truncate">Quick AI Copilot</span>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                aria-label="Start new chat"
                onClick={() => setMessages([])}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            {onClose && (
              <button
                type="button"
                aria-label="Close AI chat"
                onClick={onClose}
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        messages.length > 0 && (
          <div className="shrink-0 px-4 sm:px-8 py-2 shadow-[inset_0_-1px_0_0_var(--border)] flex items-center justify-between bg-background">
            <span className="text-xs font-medium text-muted-foreground">
              Conversation grounded in live BloodNet tools
            </span>
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground hover:bg-secondary/80 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>New chat</span>
            </button>
          </div>
        )
      )}

      <div
        role="log"
        aria-live="polite"
        aria-label="BloodNet AI conversation"
        className={compact ? 'flex-1 min-h-0 overflow-y-auto p-4 bg-background/60' : 'flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6'}
      >
        {renderThreadContent()}
      </div>

      <div
        className={
          compact
            ? 'shrink-0 border-t border-border'
            : 'shrink-0 px-4 sm:px-8 pb-4 pt-2 bg-background'
        }
      >
        <form
          onSubmit={handleSubmit}
          onClick={() => textareaRef.current?.focus()}
          className={composerFormClass}
        >
          <div className={compact ? 'px-3 pt-2.5 pb-1' : 'px-4 pt-3.5 pb-1.5'}>
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Message BloodNet AI"
              placeholder={
                compact
                  ? 'Ask BloodNet Copilot or give an instruction…'
                  : 'Message BloodNet AI: ask a question or give a coordinator instruction…'
              }
              disabled={sending}
              className={
                compact
                  ? 'composer-textarea block w-full resize-none overflow-y-auto bg-transparent text-base sm:text-sm leading-5 text-foreground placeholder:text-muted-foreground max-h-28 disabled:opacity-60'
                  : 'composer-textarea block w-full resize-none overflow-y-auto bg-transparent text-base sm:text-sm leading-6 text-foreground placeholder:text-muted-foreground max-h-40 disabled:opacity-60'
              }
            />
          </div>

          <div
            className={
              compact
                ? 'flex items-center justify-between gap-2 px-3 pb-2 pt-1'
                : 'flex items-center justify-between gap-3 px-3.5 pb-2.5 pt-1'
            }
          >
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground min-w-0">
              <span
                className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
                  sending ? 'bg-destructive animate-pulse' : 'bg-primary'
                }`}
              />
              <span className="truncate">
                {sending ? 'Running tools…' : 'Live tools active'}
              </span>
              {!compact && (
                <span className="hidden sm:inline text-border">·</span>
              )}
              {!compact && (
                <span className="hidden sm:inline">
                  Enter to send, Shift+Enter for new line
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {input.length > 0 && !sending && (
                <button
                  type="button"
                  aria-label="Clear draft"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInput('');
                    textareaRef.current?.focus();
                  }}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className={
                  compact
                    ? 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors'
                    : 'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors'
                }
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <SendIcon size={15} />
                    {!compact && <span>Send</span>}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
        {!compact && (
          <p className="max-w-3xl mx-auto text-center text-[11px] text-muted-foreground mt-2">
            BloodNet AI uses live facility tools for logistics support. Mandatory serologic crossmatching remains with your hospital laboratory.
          </p>
        )}
      </div>
    </div>
  );
}
