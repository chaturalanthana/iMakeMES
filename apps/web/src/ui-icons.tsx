/** Shared action icons for labeled buttons (icon + text). */

const iconClass = 'h-4 w-4 shrink-0';

export function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M8 3v10M3 8h10" strokeLinecap="round" />
    </svg>
  );
}

export function RotateIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M13 8a5 5 0 1 1-1.46-3.54" strokeLinecap="round" />
      <path d="M13.5 1.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MinusIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3 8h10" strokeLinecap="round" />
    </svg>
  );
}

export function TrashIcon({
  className = iconClass,
  strokeWidth = 1.75,
}: { className?: string; strokeWidth?: number } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden>
      <path
        d="M3.5 4.5h9M6.5 4.5V3.5h3v1M5.5 4.5l.5 8h4l.5-8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" strokeLinecap="round" />
    </svg>
  );
}

export function ResetIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3 8a5 5 0 1 0 1.5-3.5" strokeLinecap="round" />
      <path d="M3 3.5v3h3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SaveIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3.5 3.5h7L12.5 5.5v7h-9v-9Z" strokeLinejoin="round" />
      <path d="M5.5 3.5v3h5v-3M5.5 12.5v-3h5v3" strokeLinecap="round" />
    </svg>
  );
}

export function CancelIcon({ className = iconClass }: { className?: string } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" strokeLinecap="round" />
    </svg>
  );
}

export function PencilIcon({
  className = iconClass,
  strokeWidth = 1.75,
}: { className?: string; strokeWidth?: number } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden>
      <path d="M11.5 2.5 13.5 4.5 6 12H4v-2L11.5 2.5Z" strokeLinejoin="round" />
      <path d="m10 4 2 2" strokeLinecap="round" />
    </svg>
  );
}

export function QrIcon({
  className = iconClass,
  strokeWidth = 1.75,
}: { className?: string; strokeWidth?: number } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden>
      <path d="M2.5 2.5h4v4h-4v-4ZM9.5 2.5h4v4h-4v-4ZM2.5 9.5h4v4h-4v-4Z" strokeLinejoin="round" />
      <path d="M9.5 9.5h2v2h-2v-2ZM12.5 9.5v2M9.5 12.5h2M12.5 12.5h1v1h-1v-1Z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CopyIcon({
  className = iconClass,
  strokeWidth = 1.75,
}: { className?: string; strokeWidth?: number } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} aria-hidden>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5v-1a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4.5v5A1.5 1.5 0 0 0 4 11h1.5" strokeLinecap="round" />
    </svg>
  );
}

export function DrawRectIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1" strokeDasharray="3 2" />
      <path d="M8 6v4M6 8h4" strokeLinecap="round" />
    </svg>
  );
}

export function SelectIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M4 2.5 12 7l-3.2.7L11 11l-1.8.9-1.9-3.2L5 10.5v-8Z" strokeLinejoin="round" />
    </svg>
  );
}

export function PhoneIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="4.5" y="1.5" width="7" height="13" rx="1.6" />
      <path d="M7 12.5h2" strokeLinecap="round" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M13 8H3.5M6.5 4.5 3 8l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TextFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3 4.5h10M3 8h10M3 11.5h6" strokeLinecap="round" />
    </svg>
  );
}

export function NumberFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M6 3.5 5 12.5M11 3.5 10 12.5M3.5 6.5h9M3 10h9" strokeLinecap="round" />
    </svg>
  );
}

export function DecimalFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3.5 11.5 6.5 4.5h0L9.5 11.5M4.6 9h3.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12.2" cy="11.2" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function DateFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
      <path d="M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2" strokeLinecap="round" />
    </svg>
  );
}

export function ChoiceFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <circle cx="4" cy="4.5" r="1.25" />
      <circle cx="4" cy="11.5" r="1.25" />
      <path d="M7 4.5h6M7 11.5h6" strokeLinecap="round" />
    </svg>
  );
}

export function DatasetFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="2.5" y="2.5" width="11" height="3.5" rx="1" />
      <rect x="2.5" y="8" width="11" height="5.5" rx="1" />
    </svg>
  );
}

export function ScanFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3 5.5V3.5h2M11 3.5h2V5.5M13 10.5v2h-2M5 12.5H3v-2M6 8h4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PhotoFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" />
      <circle cx="6" cy="6.5" r="1" />
      <path d="m4 11 2.5-2.5L8 10l1.5-1.5L12 11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function NoteFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M4 3.5h8M4 6.5h8M4 9.5h5" strokeLinecap="round" />
      <path d="M3 12.5h10" strokeLinecap="round" />
    </svg>
  );
}

export function PictureFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" />
      <path d="m4.5 10 2-2 1.5 1.5L10 7.5 12 10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DividerFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M2.5 8h11" strokeLinecap="round" />
    </svg>
  );
}

export function SignatureFieldIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M2.5 11.5c2-3 3.2-3 4.2-1s.8 2.5 2.3 0 2.2-2 4.5-1" strokeLinecap="round" />
      <path d="M3 13.5h10" strokeLinecap="round" />
    </svg>
  );
}

export function UploadIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M8 10.5V3.5M5.5 5.5 8 3l2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.5 12.5h9" strokeLinecap="round" />
    </svg>
  );
}
