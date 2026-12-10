import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import {
  LEVEL_LABEL,
  PHASE_INFO,
  STATUS_LABEL,
  TYPE_LABEL,
  type KbType,
  type Phase,
} from '@/lib/kb-schema';
import type { IndexPage } from '@/lib/kb-index';

export function Badge({
  children,
  className,
  tone = 'muted',
}: {
  children: ReactNode;
  className?: string;
  tone?: 'muted' | 'phase' | 'warn' | 'good' | 'bad' | 'outline';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium leading-5 whitespace-nowrap',
        tone === 'muted' && 'bg-fd-muted text-fd-muted-foreground',
        tone === 'phase' && 'bg-[var(--phase-tint)] text-[var(--phase)] ring-1 ring-inset ring-[var(--phase)]/30',
        tone === 'warn' && 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        tone === 'good' && 'bg-green-500/15 text-green-700 dark:text-green-300',
        tone === 'bad' && 'bg-red-500/15 text-red-700 dark:text-red-300',
        tone === 'outline' && 'ring-1 ring-inset ring-fd-border text-fd-muted-foreground',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function PhaseBadge({ phase, withEn = false }: { phase: Phase; withEn?: boolean }) {
  const info = PHASE_INFO[phase];
  return (
    <span data-phase={phase}>
      <Badge tone="phase">
        {info.title}
        {withEn && <span className="opacity-70">· {info.en}</span>}
      </Badge>
    </span>
  );
}

export function StatusBadge({ status }: { status: IndexPage['status'] }) {
  if (status === 'published') return null;
  return (
    <Badge tone={status === 'deprecated' ? 'bad' : status === 'review' ? 'warn' : 'muted'}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function LevelBadge({ level }: { level?: IndexPage['level'] }) {
  if (!level) return null;
  return <Badge tone="outline">{LEVEL_LABEL[level]}</Badge>;
}

export function TypeBadge({ type }: { type: KbType }) {
  return <Badge tone="muted">{TYPE_LABEL[type]}</Badge>;
}

/** 다른 페이지로 가는 카드형 링크 */
export function PageCard({ page, note }: { page: IndexPage; note?: ReactNode }) {
  const phase = page.props.phase as Phase | undefined;
  return (
    <Link
      href={page.url}
      data-phase={phase}
      className={cn(
        'group flex flex-col gap-1 rounded-lg border border-fd-border bg-fd-card px-4 py-3 text-sm no-underline transition-colors hover:bg-fd-accent/60',
        phase && 'border-l-4 border-l-[var(--phase)]',
        page.status === 'draft' && 'opacity-75',
      )}
    >
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-fd-foreground group-hover:underline">{page.title}</span>
        <TypeBadge type={page.type} />
        <StatusBadge status={page.status} />
      </span>
      <span className="text-fd-muted-foreground leading-snug">{page.description}</span>
      {note && <span className="text-xs text-fd-muted-foreground">{note}</span>}
    </Link>
  );
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-3 mt-10 flex items-baseline justify-between gap-3 border-b border-fd-border pb-2">
      <h2 className="m-0 text-lg font-semibold">{children}</h2>
      {hint && <span className="text-xs text-fd-muted-foreground">{hint}</span>}
    </div>
  );
}
