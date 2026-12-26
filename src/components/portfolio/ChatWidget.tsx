import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  X,
} from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { useCMS } from "@/lib/cms-store";
import {
  buildConversationWhatsAppMessage,
  buildWhatsAppLink,
  generateGroundedReply,
  type ChatActionLink,
  type ChatMessage,
  type ChatMeta,
} from "@/lib/chatbot/knowledge";
import { cn } from "@/lib/utils";

interface UiMessage extends ChatMessage {
  id: string;
  meta?: ChatMeta;
  isStreaming?: boolean;
}

const QUICK_PROMPTS = [
  "Clinic timings & locations",
  "Which clinic is open now?",
  "Services & conditions",
  "Fees & charges",
  "Education & licenses",
  "Book on WhatsApp",
];

const TEASER_DISMISS_KEY = "df_chat_teaser_dismissed_v3";
const CHAT_HISTORY_KEY = "df_chat_history_v1";
const MAX_STORED_MESSAGES = 24;

function loadStoredMessages(): UiMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(CHAT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is UiMessage =>
          m &&
          typeof m.id === "string" &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.length > 0,
      )
      .slice(-MAX_STORED_MESSAGES)
      .map((m) => ({ ...m, isStreaming: false }));
  } catch {
    return [];
  }
}

function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function getCompactUrlLabel(url: string): string {
  try {
    const parsed = new URL(url);
    if (/wa\.me|api\.whatsapp\.com/i.test(parsed.hostname))
      return "Open WhatsApp";
    if (/maps\.google|goo\.gl/i.test(parsed.hostname))
      return "Open Google Maps";
    if (/oladoc/i.test(parsed.hostname)) return "View on Oladoc";
    if (/marham/i.test(parsed.hostname)) return "View on Marham";
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "Open Link";
  }
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)]+)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const mdLink = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLink && isSafeExternalUrl(mdLink[2])) {
      return (
        <a
          key={idx}
          href={mdLink[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-medium text-primary underline decoration-primary/35 underline-offset-2 hover:decoration-primary"
        >
          {mdLink[1]}
          <ArrowUpRight size={12} className="shrink-0" />
        </a>
      );
    }

    if (/^https?:\/\//i.test(part)) {
      const cleaned = part.replace(/[.,;!?]+$/, "");
      const trailing = part.slice(cleaned.length);
      if (isSafeExternalUrl(cleaned)) {
        return (
          <React.Fragment key={idx}>
            <a
              href={cleaned}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-primary underline decoration-primary/35 underline-offset-2 hover:decoration-primary"
            >
              {getCompactUrlLabel(cleaned)}
              <ArrowUpRight size={12} className="shrink-0" />
            </a>
            {trailing}
          </React.Fragment>
        );
      }
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMessageText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = (keyPrefix: string) => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul
        key={`${keyPrefix}-ul`}
        className="my-1.5 space-y-1 pl-4 text-[14px] leading-[1.5] sm:text-[13.5px]"
      >
        {bullets.map((item, i) => (
          <li key={i} className="list-disc marker:text-primary/70">
            {renderInlineFormatting(item)}
          </li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(`b-${index}`);
      return;
    }
    if (/^[•\-*]\s+/.test(line)) {
      bullets.push(line.replace(/^[•\-*]\s+/, ""));
      return;
    }
    flushBullets(`b-${index}`);
    blocks.push(
      <p
        key={`p-${index}`}
        className={cn(
          "text-[14px] leading-[1.5] sm:text-[13.5px]",
          index > 0 && "mt-1.5",
        )}
      >
        {renderInlineFormatting(line)}
      </p>,
    );
  });

  flushBullets("end");
  return <div>{blocks}</div>;
}

export function ChatWidget() {
  const { data } = useCMS();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const [isOpen, setIsOpen] = useState(false);
  const [showTeaser, setShowTeaser] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<"llm" | "knowledge" | null>(
    null,
  );
  const [messages, setMessages] = useState<UiMessage[]>(() =>
    loadStoredMessages(),
  );

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isHiddenRoute = pathname.startsWith("/admin");

  const publicCmsOverride = useMemo(
    () => ({
      hero: data.hero,
      contact: data.contact,
      bio: data.bio,
      services: data.services,
      clinics: data.clinics,
      faqs: data.faqs,
    }),
    [data.hero, data.contact, data.bio, data.services, data.clinics, data.faqs],
  );

  const welcomeMessage: UiMessage = useMemo(
    () => ({
      id: "welcome",
      role: "assistant",
      content: `Assalam-o-Alaikum! I'm **${data.hero.name}'s** assistant.\n\nAsk about **clinic timings**, **treatments**, **qualifications**, or **fees** — I can also hand you straight over to **WhatsApp** to book.`,
    }),
    [data.hero.name],
  );

  const headerWhatsAppUrl = useMemo(() => {
    const lastMeta = [...messages].reverse().find((m) => m.meta)?.meta;
    const summaryMsg = lastMeta?.whatsappMessage
      ? lastMeta.whatsappMessage
      : buildConversationWhatsAppMessage(
          messages.map((m) => ({ role: m.role, content: m.content })),
        );
    return buildWhatsAppLink(data.contact.whatsappNumber, summaryMsg);
  }, [messages, data.contact.whatsappNumber]);

  useEffect(() => {
    try {
      const settled = messages
        .filter((m) => !m.isStreaming && m.content.trim().length > 0)
        .slice(-MAX_STORED_MESSAGES);
      if (settled.length > 0) {
        sessionStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(settled));
      } else {
        sessionStorage.removeItem(CHAT_HISTORY_KEY);
      }
    } catch {
      // sessionStorage unavailable
    }
  }, [messages]);

  // Notify FloatingActionBar & lock body scroll only on mobile full-screen sheet
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("df:chat-toggle", { detail: { open: isOpen } }),
    );
    if (!isOpen) return;

    const mq = window.matchMedia("(max-width: 639px)");
    const applyLock = () => {
      document.body.style.overflow = mq.matches ? "hidden" : "";
    };
    applyLock();
    mq.addEventListener("change", applyLock);
    return () => {
      document.body.style.overflow = "";
      mq.removeEventListener("change", applyLock);
    };
  }, [isOpen]);

  useEffect(() => {
    const onOpenRequest = () => {
      setIsOpen(true);
      setShowTeaser(false);
      try {
        sessionStorage.setItem(TEASER_DISMISS_KEY, "1");
      } catch {
        // ignore
      }
    };
    window.addEventListener("df:open-chat", onOpenRequest);
    return () => window.removeEventListener("df:open-chat", onOpenRequest);
  }, []);

  // Desktop-only subtle teaser after a short delay (never blocks mobile screens)
  useEffect(() => {
    if (isHiddenRoute) return;
    try {
      const dismissed = sessionStorage.getItem(TEASER_DISMISS_KEY);
      if (!dismissed && window.matchMedia("(min-width: 640px)").matches) {
        const timer = window.setTimeout(() => setShowTeaser(true), 2200);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // sessionStorage unavailable
    }
  }, [isHiddenRoute]);

  useEffect(() => {
    if (isOpen) {
      setShowTeaser(false);
      // Avoid auto-opening mobile keyboard abruptly on sheet entry
      if (window.matchMedia("(min-width: 640px)").matches) {
        window.setTimeout(() => inputRef.current?.focus(), 100);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isSending, isOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (isHiddenRoute) return null;

  const displayedMessages = messages.length > 0 ? messages : [welcomeMessage];
  const hasUserMessages = messages.some((m) => m.role === "user");

  const dismissTeaser = () => {
    setShowTeaser(false);
    try {
      sessionStorage.setItem(TEASER_DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleOpen = () => {
    setIsOpen(true);
    dismissTeaser();
  };

  const handleReset = () => {
    abortRef.current?.abort();
    setMessages([]);
    setActiveMode(null);
    setIsSending(false);
    setInput("");
    try {
      sessionStorage.removeItem(CHAT_HISTORY_KEY);
    } catch {
      // ignore
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const applyMetaWithLiveWhatsApp = (meta: ChatMeta): ChatMeta => ({
    ...meta,
    whatsappUrl: buildWhatsAppLink(
      data.contact.whatsappNumber,
      meta.whatsappMessage,
    ),
  });

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || isSending) return;

    const userMsg: UiMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const placeholder: UiMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      isStreaming: true,
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholder]);
    setInput("");
    setIsSending(true);

    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }

    const apiPayload: ChatMessage[] = nextHistory
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let receivedAny = false;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ messages: apiPayload }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          let eventName = "message";
          let dataLine = "";
          for (const line of frame.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;

          try {
            const parsed = JSON.parse(dataLine);
            if (eventName === "meta") {
              const meta = applyMetaWithLiveWhatsApp(parsed as ChatMeta);
              setActiveMode(meta.mode);
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, meta } : m)),
              );
            } else if (
              eventName === "delta" &&
              typeof parsed?.content === "string"
            ) {
              receivedAny = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + parsed.content }
                    : m,
                ),
              );
            } else if (eventName === "done") {
              if (parsed?.mode === "llm" || parsed?.mode === "knowledge") {
                setActiveMode(parsed.mode);
              }
            }
          } catch {
            // ignore malformed SSE frame
          }
        }
      }

      if (!receivedAny) {
        throw new Error("Empty stream");
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, isStreaming: false } : m,
        ),
      );
    } catch (err) {
      if ((err as Error)?.name === "AbortError") {
        setIsSending(false);
        return;
      }

      const fallback = generateGroundedReply(apiPayload, publicCmsOverride);
      const liveMeta = applyMetaWithLiveWhatsApp({
        ...fallback.meta,
        mode: "knowledge",
      });
      setActiveMode("knowledge");
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: fallback.reply,
                meta: liveMeta,
                isStreaming: false,
              }
            : m,
        ),
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 96)}px`;
  };

  const lastMessage = displayedMessages[displayedMessages.length - 1];
  const contextualFollowUps =
    !isSending &&
    lastMessage?.role === "assistant" &&
    lastMessage.meta?.followUps?.length
      ? lastMessage.meta.followUps
      : [];

  return (
    <>
      {/* Subtle Desktop-Only Teaser (never crowds mobile viewport) */}
      {!isOpen && showTeaser && (
        <div
          role="status"
          className="fixed bottom-[76px] right-6 z-40 hidden w-[264px] items-start gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3 text-foreground shadow-[0_10px_30px_rgba(15,23,42,0.12)] animate-in fade-in slide-in-from-bottom-2 sm:flex"
        >
          <img
            src={data.hero.avatarUrl || "/doc-farhan.png"}
            alt={data.hero.name}
            className="h-8 w-8 shrink-0 rounded-full object-cover object-top ring-1 ring-primary/15"
          />
          <button
            type="button"
            onClick={handleOpen}
            className="min-w-0 flex-1 pr-4 text-left"
          >
            <p className="text-[12px] font-semibold text-foreground">
              Need quick info?
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
              Ask about timings, fees, or book on WhatsApp.
            </p>
          </button>
          <button
            type="button"
            onClick={dismissTeaser}
            aria-label="Dismiss chat prompt"
            className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-slate-100 hover:text-foreground"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Chat Surface: Native Full-Screen Sheet on Mobile, Restrained Floating Window on Desktop */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Dr. Farhan Badshah AI Assistant"
          className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-white sm:inset-auto sm:bottom-[76px] sm:right-6 sm:h-[560px] sm:max-h-[calc(100dvh-6rem)] sm:w-[380px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-slate-200/90 sm:shadow-[0_18px_50px_rgba(15,23,42,0.18)]"
        >
          {/* Clean, Restrained Header */}
          <header
            className="flex shrink-0 items-center justify-between gap-2 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white sm:py-3"
            style={{ background: "var(--gradient-primary)" }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full ring-2 ring-white/40">
                <img
                  src={data.hero.avatarUrl || "/doc-farhan.png"}
                  alt={data.hero.name}
                  className="h-full w-full object-cover object-top"
                />
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-[1.5px] border-white bg-[#25D366]" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-display text-[14.5px] font-semibold leading-tight">
                  {data.hero.name}
                </h2>
                <p className="truncate text-[11px] text-white/85">
                  {activeMode === "llm"
                    ? "AI Assistant · Online"
                    : activeMode === "knowledge"
                      ? "Clinic Guide · Online"
                      : "Clinic Assistant · Online"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <a
                href={headerWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open in WhatsApp"
                aria-label="Continue on WhatsApp"
                className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-white transition-colors hover:bg-[#25D366]"
              >
                <FaWhatsapp size={17} />
              </a>
              {hasUserMessages && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="New chat"
                  aria-label="Start new conversation"
                  className="grid h-9 w-9 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close"
                aria-label="Close chat"
                className="grid h-9 w-9 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
          </header>

          {/* Calm Thread Canvas */}
          <div
            ref={scrollRef}
            aria-live="polite"
            className="flex-1 space-y-3 overflow-x-hidden overflow-y-auto bg-slate-50/85 px-4 py-4 [scrollbar-width:thin]"
          >
            {displayedMessages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col gap-1.5",
                  msg.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "group relative max-w-[85%] break-words px-3.5 py-2.5 [overflow-wrap:anywhere]",
                    msg.role === "user"
                      ? "rounded-2xl rounded-br-md bg-primary text-white shadow-xs"
                      : "rounded-2xl rounded-bl-md border border-slate-200/80 bg-white text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]",
                  )}
                >
                  {msg.role === "user" ? (
                    <p className="whitespace-pre-wrap text-[14px] leading-[1.45] sm:text-[13.5px]">
                      {msg.content}
                    </p>
                  ) : msg.content ? (
                    <SafeMessageText text={msg.content} />
                  ) : (
                    <div
                      className="flex items-center gap-1 py-1"
                      aria-label="Typing"
                    >
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.2s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.1s]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                    </div>
                  )}
                </div>

                {/* Subtle Message Actions (Links, WhatsApp pill, Copy) */}
                {msg.role === "assistant" &&
                  msg.content &&
                  !msg.isStreaming && (
                    <div className="flex max-w-[90%] flex-wrap items-center gap-1.5 px-0.5">
                      {msg.meta?.suggestWhatsApp && (
                        <a
                          href={msg.meta.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3 py-1.5 text-[12px] font-semibold text-white shadow-xs transition-colors hover:bg-[#1ebe5d]"
                        >
                          <FaWhatsapp size={13} />
                          {msg.meta.whatsappReason || "Continue on WhatsApp"}
                        </a>
                      )}

                      {msg.meta?.links?.map((link: ChatActionLink) =>
                        link.external ? (
                          isSafeExternalUrl(link.href) ? (
                            <a
                              key={link.href}
                              href={link.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 transition-colors hover:border-primary/40 hover:text-primary"
                            >
                              {link.label}
                              <ExternalLink size={11} />
                            </a>
                          ) : null
                        ) : (
                          <Link
                            key={link.href}
                            to={link.href}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-medium text-slate-700 transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            {link.label}
                            <ArrowUpRight size={11} />
                          </Link>
                        ),
                      )}

                      {msg.id !== "welcome" && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          title="Copy reply"
                          aria-label="Copy reply"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
                        >
                          {copiedId === msg.id ? (
                            <Check size={12} className="text-emerald-600" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      )}
                    </div>
                  )}
              </div>
            ))}

            {/* Clean Quick Chips on Welcome */}
            {!hasUserMessages && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => void sendMessage(label)}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-slate-700 transition-colors hover:border-primary/50 hover:text-primary active:bg-primary/5"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Contextual Follow-Up Chips */}
            {hasUserMessages && contextualFollowUps.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {contextualFollowUps.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendMessage(chip)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-600 transition-colors hover:border-primary/45 hover:text-primary"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Native-Feel Bottom Composer (16px font prevents iOS Safari auto-zoom) */}
          <div className="shrink-0 border-t border-slate-200/80 bg-white px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 sm:pb-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-1.5 pl-3 transition-colors focus-within:border-primary/50 focus-within:bg-white focus-within:ring-2 focus-within:ring-primary/15"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                maxLength={1000}
                placeholder="Ask a question..."
                aria-label="Message"
                className="max-h-24 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-[16px] leading-snug text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-[13.5px]"
              />
              <button
                type="submit"
                disabled={!input.trim() || isSending}
                aria-label="Send message"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary text-white transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <ArrowUp size={17} strokeWidth={2.5} />
              </button>
            </form>
            <div className="mt-1.5 flex items-center justify-between gap-2 px-1 text-[10.5px] text-slate-400">
              <span className="truncate">
                Clinic info only · not medical advice
              </span>
              <a
                href={headerWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-medium text-[#16a34a] hover:underline"
              >
                <FaWhatsapp size={11} />
                WhatsApp
              </a>
            </div>
          </div>
        </section>
      )}

      {/* Sleek, Industry-Standard Floating Launcher (hidden while chat is open!) */}
      {!isOpen && (
        <button
          type="button"
          onClick={handleOpen}
          aria-label="Open Dr. Farhan's AI assistant"
          className="fixed bottom-4 right-4 z-50 flex h-12 items-center gap-2 rounded-full px-4 text-white shadow-[0_8px_24px_rgba(13,92,107,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(13,92,107,0.42)] active:scale-95 sm:bottom-5 sm:right-6"
          style={{ background: "var(--gradient-primary)" }}
        >
          <span className="relative flex items-center">
            <MessageCircle size={19} strokeWidth={2.2} />
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-white bg-[#25D366]" />
          </span>
          <span className="whitespace-nowrap font-display text-[13.5px] font-semibold tracking-tight sm:hidden">
            Chat
          </span>
          <span className="hidden whitespace-nowrap font-display text-[13.5px] font-semibold tracking-tight sm:inline">
            Ask AI
          </span>
        </button>
      )}
    </>
  );
}
