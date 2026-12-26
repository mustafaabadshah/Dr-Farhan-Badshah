import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Clock,
  ExternalLink,
  HelpCircle,
  MapPin,
  MessageSquareText,
  RotateCcw,
  Send,
  Sparkles,
  Stethoscope,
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

const QUICK_PROMPTS: Array<{ label: string; icon: React.ReactNode }> = [
  {
    label: "Clinic timings & locations",
    icon: <MapPin size={13} className="text-primary" />,
  },
  {
    label: "Which clinic is open now?",
    icon: <Clock size={13} className="text-primary" />,
  },
  {
    label: "Services & conditions",
    icon: <Stethoscope size={13} className="text-primary" />,
  },
  {
    label: "Fees & charges",
    icon: <HelpCircle size={13} className="text-primary" />,
  },
  {
    label: "Education & licenses",
    icon: <Sparkles size={13} className="text-primary" />,
  },
  {
    label: "Book on WhatsApp",
    icon: <FaWhatsapp size={13} className="text-[#1ebe5d]" />,
  },
];

const TEASER_DISMISS_KEY = "df_chat_teaser_dismissed_v2";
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
  // Tokenize **bold**, *italic*, `code`, markdown links [label](url), and raw https:// URLs safely without innerHTML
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
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground"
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
          className="inline-flex items-center gap-0.5 font-semibold text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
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
              className="inline-flex items-center gap-0.5 font-semibold text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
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
        className="my-2 space-y-1.5 pl-4 text-[13.5px] leading-relaxed"
      >
        {bullets.map((item, i) => (
          <li key={i} className="list-disc marker:text-primary">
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
        className={cn("text-[13.5px] leading-[1.55]", index > 0 && "mt-2")}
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
  const [activeMode, setActiveMode] = useState<"llm" | "knowledge" | null>(
    null,
  );
  const [messages, setMessages] = useState<UiMessage[]>(() =>
    loadStoredMessages(),
  );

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
      content: `Assalam-o-Alaikum! I'm **${data.hero.name}'s** AI assistant.\n\nAsk me anything about **clinic timings**, **Islamabad locations**, **treatments**, **qualifications**, or **fees** — and I'll connect you directly on **WhatsApp** whenever you're ready to book.`,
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
    window.dispatchEvent(
      new CustomEvent("df:chat-toggle", { detail: { open: isOpen } }),
    );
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

  useEffect(() => {
    if (isHiddenRoute) return;
    try {
      const dismissed = sessionStorage.getItem(TEASER_DISMISS_KEY);
      if (!dismissed) {
        const timer = window.setTimeout(() => setShowTeaser(true), 1200);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // sessionStorage unavailable
    }
  }, [isHiddenRoute]);

  useEffect(() => {
    if (isOpen) {
      setShowTeaser(false);
      window.setTimeout(() => inputRef.current?.focus(), 80);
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

  const lastMessage = displayedMessages[displayedMessages.length - 1];
  const contextualFollowUps =
    !isSending &&
    lastMessage?.role === "assistant" &&
    lastMessage.meta?.followUps?.length
      ? lastMessage.meta.followUps
      : [];

  return (
    <>
      {/* Friendly First-Visit Concierge Teaser Card */}
      {!isOpen && showTeaser && (
        <div
          role="status"
          className="fixed bottom-[86px] right-4 z-40 w-[285px] max-w-[calc(100vw-2rem)] rounded-2xl border border-primary/20 bg-background/95 p-3.5 text-foreground shadow-2xl shadow-primary/15 backdrop-blur-md animate-in fade-in slide-in-from-bottom-3 sm:bottom-[92px] sm:right-6"
        >
          <button
            type="button"
            onClick={dismissTeaser}
            aria-label="Dismiss chat prompt"
            className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X size={13} />
          </button>
          <div className="flex items-start gap-2.5 pr-5">
            <img
              src={data.hero.avatarUrl || "/doc-farhan.png"}
              alt={data.hero.name}
              className="h-9 w-9 shrink-0 rounded-full border border-primary/25 object-cover object-top"
            />
            <div className="min-w-0">
              <p className="font-display text-xs font-bold text-foreground">
                Ask Dr. Farhan&apos;s AI Assistant
              </p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">
                Questions about timings, pain, or fees? Chat here or connect on
                WhatsApp.
              </p>
              <button
                type="button"
                onClick={handleOpen}
                className="mt-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11.5px] font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                Start Chat
                <ArrowUpRight size={12} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Chat Panel */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Dr. Farhan Badshah AI Assistant"
          className="fixed inset-x-2.5 bottom-[78px] z-50 flex h-[76dvh] max-h-[620px] flex-col overflow-hidden rounded-3xl border border-border/80 bg-background shadow-2xl shadow-primary/20 animate-in fade-in slide-in-from-bottom-4 sm:inset-x-auto sm:bottom-[86px] sm:right-6 sm:h-[630px] sm:max-h-[calc(100dvh-6.2rem)] sm:w-[420px]"
        >
          {/* Header */}
          <header
            className="flex shrink-0 items-center justify-between px-4 py-3.5 text-primary-foreground"
            style={{ background: "var(--gradient-primary)" }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-white/60 bg-white/20">
                <img
                  src={data.hero.avatarUrl || "/doc-farhan.png"}
                  alt={data.hero.name}
                  className="h-full w-full object-cover object-top"
                />
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-primary bg-[#25D366]" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate font-display text-[15px] font-bold leading-tight">
                  Dr. Farhan&apos;s Assistant
                </h2>
                <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-white/90">
                  <Sparkles size={11} />
                  {activeMode === "llm"
                    ? "AI Live · WhatsApp Ready"
                    : activeMode === "knowledge"
                      ? "Clinic Guide · WhatsApp Ready"
                      : "AI Assistant · WhatsApp Ready"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <a
                href={headerWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Continue on WhatsApp"
                aria-label="Continue on WhatsApp"
                className="grid h-8.5 w-8.5 place-items-center rounded-full bg-[#25D366] text-white shadow-sm transition-transform hover:scale-105"
              >
                <FaWhatsapp size={17} />
              </a>
              {hasUserMessages && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="New conversation"
                  aria-label="Start new conversation"
                  className="grid h-8.5 w-8.5 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close chat"
                className="grid h-8.5 w-8.5 place-items-center rounded-full text-white/90 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {/* Messages */}
          <div
            ref={scrollRef}
            aria-live="polite"
            className="flex-1 space-y-3.5 overflow-x-hidden overflow-y-auto bg-muted/30 px-3.5 py-4 [scrollbar-width:thin]"
          >
            {displayedMessages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col gap-2",
                  msg.role === "user" ? "items-end" : "items-start",
                )}
              >
                <div
                  className={cn(
                    "flex max-w-[92%] items-end gap-2",
                    msg.role === "user" && "justify-end",
                  )}
                >
                  {msg.role === "assistant" && (
                    <img
                      src={data.hero.avatarUrl || "/doc-farhan.png"}
                      alt=""
                      aria-hidden="true"
                      className="mb-0.5 h-6.5 w-6.5 shrink-0 rounded-full border border-border object-cover object-top"
                    />
                  )}
                  <div
                    className={cn(
                      "min-w-0 break-words rounded-2xl px-3.5 py-2.5 shadow-sm [overflow-wrap:anywhere]",
                      msg.role === "user"
                        ? "rounded-br-sm bg-primary text-primary-foreground"
                        : "rounded-bl-sm border border-border/75 bg-background text-foreground",
                    )}
                  >
                    {msg.role === "user" ? (
                      <p className="whitespace-pre-wrap text-[13.5px] leading-[1.55]">
                        {msg.content}
                      </p>
                    ) : msg.content ? (
                      <SafeMessageText text={msg.content} />
                    ) : (
                      <div
                        className="flex items-center gap-1 py-1.5"
                        aria-label="Typing"
                      >
                        <span className="h-2 w-2 animate-bounce rounded-full bg-primary/60 [animation-delay:-0.2s]" />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-primary/60 [animation-delay:-0.1s]" />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-primary/60" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Verified Article / Map / Portal Links */}
                {msg.role === "assistant" &&
                  msg.meta?.links &&
                  msg.meta.links.length > 0 &&
                  !msg.isStreaming && (
                    <div className="flex max-w-[90%] flex-wrap gap-1.5 pl-8">
                      {msg.meta.links.map((link: ChatActionLink) =>
                        link.external ? (
                          isSafeExternalUrl(link.href) ? (
                            <a
                              key={link.href}
                              href={link.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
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
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
                          >
                            {link.label}
                            <ArrowUpRight size={11} />
                          </Link>
                        ),
                      )}
                    </div>
                  )}

                {/* Contextual WhatsApp Handoff Card */}
                {msg.role === "assistant" &&
                  msg.meta?.suggestWhatsApp &&
                  !msg.isStreaming && (
                    <div className="w-full max-w-[92%] pl-8">
                      <a
                        href={msg.meta.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex w-full items-center justify-between gap-2.5 rounded-2xl border border-[#25D366]/40 bg-[#25D366]/10 px-3.5 py-2.5 text-left transition-all hover:border-[#25D366]/65 hover:bg-[#25D366]/16"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#25D366] text-white shadow-sm">
                            <FaWhatsapp size={18} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] font-bold text-foreground">
                              {msg.meta.whatsappReason ||
                                "Continue on WhatsApp"}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              Pre-filled summary • {data.contact.phone}
                            </p>
                          </div>
                        </div>
                        <ArrowUpRight
                          size={16}
                          className="shrink-0 text-[#1ebe5d] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        />
                      </a>
                    </div>
                  )}
              </div>
            ))}

            {/* Welcome Quick Prompts Grid */}
            {!hasUserMessages && (
              <div className="pl-8 pt-1">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Popular questions
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {QUICK_PROMPTS.map(({ label, icon }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => void sendMessage(label)}
                      className="flex items-center gap-2 rounded-xl border border-border/80 bg-background px-3 py-2 text-left text-[12px] font-medium text-foreground shadow-xs transition-all hover:border-primary/50 hover:bg-primary/5 hover:text-primary"
                    >
                      <span className="shrink-0">{icon}</span>
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Follow-up Chips */}
            {hasUserMessages && contextualFollowUps.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pl-8 pt-0.5">
                {contextualFollowUps.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendMessage(chip)}
                    className="rounded-full border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Persistent WhatsApp Bar after conversation starts */}
          {hasUserMessages && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-[#25D366]/8 px-3.5 py-2">
              <span className="text-[11.5px] font-medium text-foreground/85">
                Need Dr. Farhan&apos;s team directly?
              </span>
              <a
                href={headerWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#25D366] px-3 py-1.5 text-[11.5px] font-bold text-white shadow-sm transition-colors hover:bg-[#1ebe5d]"
              >
                <FaWhatsapp size={13} />
                Continue on WhatsApp
              </a>
            </div>
          )}

          {/* Composer + Medical Trust Disclaimer */}
          <div className="shrink-0 border-t border-border/70 bg-background px-3 pb-2.5 pt-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="flex items-end gap-2"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={1000}
                placeholder="Ask about timings, pain, fees, degrees..."
                aria-label="Ask a question"
                className="max-h-24 min-h-[42px] flex-1 resize-none rounded-2xl border border-input bg-muted/40 px-3.5 py-2.5 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:bg-background focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="submit"
                disabled={!input.trim() || isSending}
                aria-label="Send message"
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-md shadow-primary/25 transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send size={17} />
              </button>
            </form>
            <p className="mt-1.5 text-center text-[10.5px] text-muted-foreground">
              General clinic info only — not a medical diagnosis.
            </p>
          </div>
        </section>
      )}

      {/* Prominent, Clearly Labeled Floating Chat Pill Launcher */}
      <button
        type="button"
        onClick={() => (isOpen ? setIsOpen(false) : handleOpen())}
        aria-label={
          isOpen
            ? "Close AI chat assistant"
            : "Open Dr. Farhan's AI chat assistant"
        }
        aria-expanded={isOpen}
        className={cn(
          "fixed bottom-5 right-4 z-50 flex items-center justify-center gap-2 rounded-full text-primary-foreground shadow-xl shadow-primary/35 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-primary/45 active:scale-95 sm:bottom-6 sm:right-6",
          isOpen
            ? "h-[52px] w-[52px]"
            : "h-[54px] px-4.5 ring-4 ring-primary/15 sm:h-[56px] sm:px-5",
        )}
        style={{ background: "var(--gradient-primary)" }}
      >
        {isOpen ? (
          <X size={22} />
        ) : (
          <>
            <span className="relative flex items-center">
              <MessageSquareText size={21} />
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-primary bg-[#25D366]" />
            </span>
            <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap sm:hidden">
              Chat
            </span>
            <span className="hidden font-display text-sm font-bold tracking-tight whitespace-nowrap sm:inline">
              Ask AI Assistant
            </span>
          </>
        )}
      </button>
    </>
  );
}
