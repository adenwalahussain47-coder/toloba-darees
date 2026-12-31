import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Send, X } from 'lucide-react';
import type { GuestSlot, Member, Thaal, TolobaEvent } from '../types/toloba';

interface Props {
  guest: GuestSlot;
  member?: Member;
  event: TolobaEvent | null;
  thaal: Thaal;
  initialPhone: string;
  loadingPhone: boolean;
  ownerName: string;
  onSent: (guest: GuestSlot, phoneUsed: string) => Promise<void>;
  onClose: () => void;
}

function normalizeWaDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function buildDefaultMessage(
  guest: GuestSlot,
  event: TolobaEvent | null,
  thaal: Thaal,
  ownerName: string
): string {
  const eventTitle = event?.name || 'Dares & Jamman';
  const lines = [
    `Salaam ${guest.memberName},`,
    '',
    `You are warmly invited to ${eventTitle} hosted by ${ownerName}.`,
  ];
  if (event?.eventDate) {
    lines.push(`Date: ${event.eventDate}${event.eventTime ? ` at ${event.eventTime}` : ''}`);
  }
  if (event?.venue) {
    lines.push(`Venue: ${event.venue}`);
  }
  lines.push(`Thaal: #${thaal.thaalNumber} · Slot ${guest.slotNumber}`);
  lines.push('');
  lines.push('Please reply YES to confirm or NO if you cannot attend.');
  lines.push('JazakAllah Khair.');
  return lines.join('\n');
}

export function WhatsAppInviteComposer({
  guest,
  member,
  event,
  thaal,
  initialPhone,
  loadingPhone,
  ownerName,
  onSent,
  onClose,
}: Props) {
  const [phone, setPhone] = useState(initialPhone);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [message, setMessage] = useState(() =>
    buildDefaultMessage(guest, event, thaal, ownerName)
  );
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const effectivePhone = phoneTouched ? phone : phone || initialPhone;
  const waDigits = useMemo(() => normalizeWaDigits(effectivePhone), [effectivePhone]);
  const isValidPhone = waDigits.length >= 10 && waDigits.length <= 15;
  const isValidMessage = message.trim().length > 0;

  const waUrl = useMemo(() => {
    if (!isValidPhone || !isValidMessage) return '';
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(message.trim())}`;
  }, [waDigits, isValidPhone, isValidMessage, message]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setLocalError('Could not copy message. Select the text manually.');
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-[#d6e0da] bg-[#f8faf9] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#064e3b] flex items-center gap-1.5">
          <Send className="w-3.5 h-3.5" />
          WhatsApp Invitation · {guest.memberName}
        </span>
        <button
          onClick={onClose}
          aria-label="Close invitation composer"
          className="p-1 text-[#6c8279] hover:text-[#10241d] rounded"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-medium text-[#4b635b]">
            Guest WhatsApp number
          </label>
          {member?.whatsappLast4 && (
            <span className="text-[11px] font-mono text-[#6c8279] tabular-nums">
              On file: ••••{member.whatsappLast4}
            </span>
          )}
        </div>
        <input
          type="tel"
          value={effectivePhone}
          onChange={(e) => {
            setPhoneTouched(true);
            setPhone(e.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder={loadingPhone ? 'Loading saved number...' : '+919876543210'}
          className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#d6e0da] rounded-lg focus:outline-none focus:border-[#064e3b]"
        />
      </div>

      <div className="space-y-1">
        <label className="text-[11px] font-medium text-[#4b635b]">
          Invitation message (editable)
        </label>
        <textarea
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-[#d6e0da] rounded-lg focus:outline-none focus:border-[#064e3b] resize-y"
        />
      </div>

      {localError && <p className="text-xs text-[#b91c1c]">{localError}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#d6e0da] bg-white rounded-lg text-[#4b635b] hover:text-[#064e3b] hover:border-[#064e3b] transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#047857]" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy text'}
        </button>

        <a
          href={waUrl || '#'}
          target={waUrl ? '_blank' : undefined}
          rel={waUrl ? 'noopener noreferrer' : undefined}
          onClick={(e) => {
            if (!isValidPhone) {
              e.preventDefault();
              setLocalError('Enter a valid WhatsApp number (10 digits or with country code, e.g. +919876543210).');
              return;
            }
            if (!isValidMessage) {
              e.preventDefault();
              setLocalError('Enter an invitation message before sending.');
              return;
            }
            setLocalError(null);
            void onSent(guest, waDigits);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] transition-colors"
        >
          Send on WhatsApp
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
}
