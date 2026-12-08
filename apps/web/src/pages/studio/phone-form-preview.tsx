import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { StudioField } from '@imake/shared';

const inputClass =
  'mt-0.5 w-full rounded-md border border-[#e5e7eb] bg-white px-2.5 py-1.5 text-[13px] leading-5 text-[#1f2933] outline-none';

function FieldLabel({ field }: { field: StudioField }) {
  return (
    <span className="text-xs font-medium text-[#1f2933]">
      {field.label}
      {field.required ? <span className="ml-0.5 text-[#dc2626]">*</span> : null}
    </span>
  );
}

function PreviewControl({ field }: { field: StudioField }) {
  if (field.type === 'line') {
    return <hr className="my-0.5 border-[#e5e7eb]" />;
  }

  if (field.type === 'caption') {
    return (
      <div>
        <p className="text-[13px] font-semibold leading-5 text-[#1f2933]">{field.label}</p>
        {field.content ? (
          <p className="mt-0.5 whitespace-pre-wrap text-xs leading-4 text-[#6b7280]">{field.content}</p>
        ) : null}
      </div>
    );
  }

  if (field.type === 'image') {
    const src = field.content?.trim() ?? '';
    const showImage = src.startsWith('http') || src.startsWith('data:image');
    return (
      <div>
        <FieldLabel field={field} />
        {showImage ? (
          <img src={src} alt="" className="mt-1 max-h-20 w-full rounded-md object-cover" />
        ) : (
          <div className="mt-1 flex h-14 items-center justify-center rounded-md border border-dashed border-[#e5e7eb] bg-[#f5f6f8] text-xs text-[#6b7280]">
            {src || 'Picture'}
          </div>
        )}
      </div>
    );
  }

  if (field.type === 'choice') {
    const options = field.options ?? [];
    return (
      <label className="block">
        <FieldLabel field={field} />
        <select className={inputClass} defaultValue="">
          <option value="" disabled>
            Select
          </option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === 'scan' || field.type === 'photo' || field.type === 'signature') {
    const hint = field.type === 'scan' ? 'Tap to scan' : field.type === 'photo' ? 'Take a photo' : 'Sign here';
    return (
      <div>
        <FieldLabel field={field} />
        <div className="mt-0.5 flex h-9 items-center justify-center rounded-md border border-dashed border-[#e5e7eb] bg-[#f5f6f8] text-xs text-[#6b7280]">
          {hint}
        </div>
      </div>
    );
  }

  if (field.type === 'calculated') {
    return (
      <div>
        <FieldLabel field={field} />
        <p className={`${inputClass} text-[#6b7280]`}>Calculated</p>
      </div>
    );
  }

  const inputType = field.type === 'datetime' ? 'datetime-local' : 'text';
  const inputMode = field.type === 'numeric' || field.type === 'decimal' ? 'decimal' : undefined;

  return (
    <label className="block">
      <FieldLabel field={field} />
      <input className={inputClass} type={inputType} inputMode={inputMode} placeholder={field.label} />
    </label>
  );
}

export function PhoneFormPreview({ heading, fields }: { heading: string; fields: StudioField[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; top: number; active: boolean } | null>(null);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const target = event.target;
    if (target instanceof Element && target.closest('input, select, textarea')) return;
    const el = scroller.current;
    if (!el) return;
    drag.current = { y: event.clientY, top: el.scrollTop, active: false };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const el = scroller.current;
    const start = drag.current;
    if (!el || !start) return;
    const delta = event.clientY - start.y;
    if (!start.active) {
      if (Math.abs(delta) < 4) return;
      start.active = true;
      el.setPointerCapture(event.pointerId);
    }
    el.scrollTop = start.top - delta;
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const el = scroller.current;
    if (el?.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
    drag.current = null;
  }

  return (
    <div className="mx-auto w-[300px] max-w-full rounded-[32px] bg-[#d7dbe2] p-2 shadow-[var(--shadow-card)]">
      <div className="flex h-[620px] max-h-[72vh] flex-col overflow-hidden rounded-[26px] bg-white">
        <div className="flex h-5 shrink-0 items-end justify-center bg-white pb-0.5">
          <span className="h-1 w-14 rounded-full bg-[#d7dbe2]" />
        </div>
        <div className="shrink-0 border-b border-[#eef0f3] bg-white px-3 py-2">
          <p className="text-sm font-semibold text-[#1f2933]">{heading}</p>
        </div>
        <div
          ref={scroller}
          className="flex min-h-0 flex-1 cursor-grab touch-none flex-col gap-2 overflow-y-auto bg-white px-3 py-2.5 active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: 'none' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {fields.length === 0 ? (
            <p className="text-xs text-[#6b7280]">This form has no fields yet.</p>
          ) : (
            fields.map((field) => <PreviewControl key={field.id} field={field} />)
          )}
        </div>
        <div className="shrink-0 border-t border-[#eef0f3] bg-white px-3 py-2">
          <div className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#76b852] text-[13px] font-semibold text-white">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
              <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Submit
          </div>
        </div>
      </div>
    </div>
  );
}
