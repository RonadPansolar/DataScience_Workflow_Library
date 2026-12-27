'use client';
/** 시퀀스 작성기의 작은 부품: 창, 접는 칸, "더 보기" 목록, 까닭 상자, 글 칸, 파일 칸 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Upload } from 'lucide-react';
import { cn } from '@/lib/cn';

export const primary = 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-fd-primary px-3 text-sm font-semibold text-fd-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
export const secondary = 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-fd-border px-3 text-sm hover:bg-fd-accent disabled:cursor-not-allowed disabled:opacity-50';
export const small = 'inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-fd-border px-2.5 text-xs hover:bg-fd-accent disabled:cursor-not-allowed disabled:opacity-50';
export const input = 'w-full rounded-md border border-fd-border bg-fd-background px-2.5 py-1.5 text-sm';
export const muted = 'text-xs text-fd-muted-foreground';
export const bad = 'text-sm text-red-700 dark:text-red-300';

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-fd-border bg-fd-popover p-0 text-fd-popover-foreground shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex items-center gap-2 border-b border-fd-border px-4 py-3">
        <h2 id={titleId} className="flex-1 text-base font-bold">
          {title}
        </h2>
        <button type="button" onClick={onClose} className="cursor-pointer rounded-md px-2 py-1 text-sm text-fd-muted-foreground hover:bg-fd-accent" aria-label="창 닫기">
          닫기
        </button>
      </div>
      <div className="space-y-3 px-4 py-4 text-sm">{children}</div>
    </dialog>
  );
}

export function Fold({ title, note, defaultOpen = false, phase, children, id }: { title: ReactNode; note?: ReactNode; defaultOpen?: boolean; phase?: string; children: ReactNode; id?: string }) {
  return (
    <details data-phase={phase} data-fold={id} open={defaultOpen || undefined} className={cn('rounded-lg border border-fd-border bg-fd-card', phase && 'border-l-4 border-l-[var(--phase)]')}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 hover:bg-fd-accent/60 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 [details[open]>summary>&]:rotate-90" aria-hidden="true" />
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold">{title}</span>
          {note ? <span className={muted}>{note}</span> : null}
        </span>
      </summary>
      <div className="px-4 pb-4 pt-2">{children}</div>
    </details>
  );
}

/** 단추 바로 아래(자리가 없으면 위)에 놓습니다. 창의 맨 위 층(popover)에 그리므로 어떤 칸 안에서도 잘리지 않습니다. */
function place(button: HTMLElement, panel: HTMLElement, align: 'left' | 'right') {
  const at = button.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const up = height > window.innerHeight - at.bottom - 12 && at.top > window.innerHeight - at.bottom;
  const left = align === 'left' ? at.left : at.right - width;
  panel.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
  panel.style.top = `${up ? Math.max(8, at.top - 4 - height) : at.bottom + 4}px`;
}

function usePopover(open: boolean, close: () => void, align: 'left' | 'right') {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useLayoutEffect(() => {
    const [from, box] = [button.current, panel.current];
    if (!open || !from || !box) return;
    box.showPopover();
    place(from, box, align);
    const follow = (event: Event) => {
      if (event.target === box) return;
      const at = from.getBoundingClientRect();
      if (at.bottom < 0 || at.top > window.innerHeight) closeRef.current();
      else place(from, box, align);
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open, align]);
  return { button, panel };
}

const popoverBox = 'fixed inset-auto m-0 rounded-lg border border-fd-border bg-fd-popover text-fd-popover-foreground shadow-xl';

export interface MenuItem {
  readonly label: string;
  /** 화면 낭독기에 더 읽어 줄 대상 */
  readonly of?: string;
  readonly danger?: boolean;
  readonly onSelect: () => void;
}

export function Menu({ label = '더 보기', of, items }: { label?: string; of?: string; items: readonly MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const { button, panel } = usePopover(open, () => setOpen(false), 'right');
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [open]);
  return (
    <div
      ref={root}
      className="inline-block shrink-0"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" className={small} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {label}
        {of ? <span className="sr-only">: {of}</span> : null}
        <ChevronDown className="size-3.5" aria-hidden="true" />
      </button>
      {open ? (
        <div ref={panel} id={id} popover="manual" data-testid="menu-panel" className={cn(popoverBox, 'grid min-w-44 gap-0.5 p-1')}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              className={cn('flex min-h-9 w-full cursor-pointer items-center rounded-md px-3 text-left text-sm whitespace-nowrap hover:bg-fd-accent', item.danger && 'text-red-700 dark:text-red-300')}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
              {item.of ? <span className="sr-only">: {item.of}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** 까닭 상자: 커서를 0.5초 올리거나, 누르거나, 키보드로 옮겨 가면 바로 아래에 보입니다. Esc로 닫습니다(정책안 20.2, 29-1). */
export function Why({ className, label, title, children }: { className?: string; label: ReactNode; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const { button, panel } = usePopover(open, () => setOpen(false), 'left');
  const later = (next: boolean, wait: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), wait);
  };
  const now = (next: boolean) => {
    clearTimeout(timer.current);
    setOpen(next);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open]);
  return (
    <span className="inline-block" onPointerEnter={() => later(true, 500)} onPointerLeave={() => later(false, 150)}>
      <button
        ref={button}
        type="button"
        data-testid="sequence-state"
        aria-describedby={open ? id : undefined}
        className={cn('inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border border-current/40 px-2.5 text-xs font-medium hover:bg-fd-accent', className)}
        onClick={() => now(true)}
        onFocus={() => now(true)}
        onBlur={() => now(false)}
      >
        {label}
      </button>
      {open ? (
        <div ref={panel} id={id} role="tooltip" popover="manual" className={cn(popoverBox, 'max-w-[min(24rem,calc(100vw-16px))] px-3 py-2.5 text-sm')}>
          <p className="font-semibold">{title}</p>
          {children}
        </div>
      ) : null}
    </span>
  );
}

/** 치는 동안 저장하는 글 칸. 저장할 수 없는 값이면 까닭을 아래에 보이고, 칸을 떠나면 저장된 값으로 돌아갑니다. */
export function TextField({ label, hideLabel, value, hint, multiline, onCommit }: { label: string; hideLabel?: boolean; value: string; hint?: string; multiline?: boolean; onCommit: (text: string, group: string) => string | null | void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const shared = {
    id,
    className: input,
    value: draft ?? value,
    'aria-describedby': problem ? `${id}-problem` : hint ? `${id}-hint` : undefined,
    'aria-invalid': problem ? true : undefined,
    onChange: (event: { target: { value: string } }) => {
      setDraft(event.target.value);
      setProblem(onCommit(event.target.value, id) ?? null);
    },
    onBlur: () => {
      setDraft(null);
      setProblem(null);
    },
  };
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'block text-xs font-medium'}>
        {label}
      </label>
      {multiline ? <textarea rows={2} {...shared} /> : <input type="text" {...shared} />}
      {problem ? (
        <p id={`${id}-problem`} role="alert" className={cn(bad, 'text-xs')}>
          {problem}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className={muted}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** 숫자 하나를 적는 칸. 비우면 적지 않음(required면 막음) */
export function NumberField({ label, value, min = 0, max, scale = 1, integer = true, required = false, onCommit }: { label: string; value: number | undefined; min?: number; max?: number; scale?: number; integer?: boolean; required?: boolean; onCommit: (value: number | undefined, group: string) => void }) {
  return (
    <TextField
      label={label}
      value={value === undefined ? '' : String(Math.round(value * scale * 1000) / 1000)}
      onCommit={(text, group) => {
        const raw = text.trim();
        if (raw === '' && !required) return void onCommit(undefined, group);
        const n = Number(raw);
        if (raw === '' || !Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || (max !== undefined && n > max)) return `${min}${max === undefined ? ' 이상' : `~${max}`}의 ${integer ? '정수' : '숫자'}로 적습니다.`;
        onCommit(n / scale, group);
      }}
    />
  );
}

export function FileDrop({ label, onFile }: { label: string; onFile: (file: File) => void }) {
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  // 칸 밖에 놓은 파일 때문에 브라우저가 이 페이지를 떠나지 않게 합니다.
  useEffect(() => {
    const stop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);
  const take = (files: FileList | null) => {
    setProblem(files && files.length > 1 ? '파일을 하나만 놓으세요.' : null);
    if (files?.length === 1) onFile(files[0]!);
  };
  return (
    <div
      data-testid="sequence-drop"
      onDragEnter={() => setOver(true)}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files);
      }}
      className={cn('flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center', over ? 'border-fd-primary bg-fd-accent' : 'border-fd-muted-foreground/50')}
    >
      <Upload className="size-6 text-fd-muted-foreground" aria-hidden="true" />
      <p>파일을 여기로 끌어 놓거나, 아래 단추로 고르세요.</p>
      <button type="button" data-autofocus className={secondary} onClick={() => picker.current?.click()}>
        파일 고르기
      </button>
      <input
        ref={picker}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label={label}
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      {problem ? (
        <p role="alert" className={bad}>
          {problem}
        </p>
      ) : null}
      <p className={muted}>파일은 이 브라우저 안에서만 읽습니다.</p>
    </div>
  );
}
