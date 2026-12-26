import { useEffect, useState } from "react";
import { useCMS } from "@/lib/cms-store";
import { Calendar, Phone } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";

interface FloatingActionBarProps {
  onOpenBooking: () => void;
}

export function FloatingActionBar({ onOpenBooking }: FloatingActionBarProps) {
  const { data } = useCMS();
  const [visible, setVisible] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 280) {
        setVisible(true);
      } else {
        setVisible(false);
      }
    };
    const handleChatToggle = (e: Event) => {
      const custom = e as CustomEvent<{ open?: boolean }>;
      setChatOpen(Boolean(custom.detail?.open));
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("df:chat-toggle", handleChatToggle);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("df:chat-toggle", handleChatToggle);
    };
  }, []);

  if (!visible || chatOpen) return null;

  return (
    <aside
      aria-label="Quick contact actions"
      className="fixed bottom-5 left-4 z-40 flex items-center gap-2 transition-all duration-300 sm:bottom-6 sm:left-6 sm:gap-2.5 animate-in fade-in slide-in-from-bottom-4"
    >
      {/* Quick Call */}
      <a
        href={data.contact.phoneHref}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-border/60 bg-white text-foreground shadow-lg shadow-black/10 transition-transform duration-200 hover:scale-110 hover:text-primary active:scale-95"
        title={`Call Dr. Farhan (${data.contact.phone})`}
        aria-label="Call clinic"
      >
        <Phone size={18} />
      </a>

      {/* WhatsApp Quick Chat */}
      <a
        href={
          data.contact.whatsappUrl ||
          `https://wa.me/${(data.contact.whatsappNumber || "923329579368").replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
            data.contact.whatsappMessage ||
              "Hello Dr. Farhan, I would like to book an appointment.",
          )}`
        }
        target="_blank"
        rel="noreferrer"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-xl shadow-[#25D366]/40 transition-transform duration-200 hover:scale-110 hover:bg-[#1ebe5d] active:scale-95"
        title="Chat on WhatsApp"
        aria-label="Chat on WhatsApp"
      >
        <FaWhatsapp size={24} />
      </a>

      {/* Quick Booking CTA */}
      <button
        type="button"
        onClick={onOpenBooking}
        className="hidden items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-white shadow-xl shadow-primary/35 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-primary/45 sm:flex"
      >
        <Calendar size={16} /> Book Appointment
      </button>
    </aside>
  );
}
