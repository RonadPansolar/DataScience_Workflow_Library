'use client';
import Link from 'next/link';
import { Check, ChevronDown, Diamond } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useProgress } from '@/lib/progress';
import type { RoadmapView, ViewDecisionNode, ViewTaskNode } from '@/lib/roadmap-schema';

/** 모바일용 단계별 접이식 목록 (정책: 화면 크기별 동작) */
export function ListView({ view, onSelect }: { view: RoadmapView; onSelect: (id: string) => void }) {
  const { isDone, toggle } = useProgress();
  const phases = view.nodes.filter((n) => n.type === 'phase');

  return (
    <div className="space-y-3">
      {phases.map((ph, i) => {
        if (ph.type !== 'phase') return null;
        const items = view.nodes
          .filter((n): n is ViewTaskNode | ViewDecisionNode => (n.type === 'task' || n.type === 'decision') && n.parent === ph.id)
          .sort((a, b) => a.y - b.y);
        const done = ph.taskIds.filter((id) => isDone(id)).length;
        return (
          <details key={ph.id} data-phase={ph.phase} open={i < 2} className="group rounded-xl border border-fd-border bg-[var(--phase-tint)]">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3">
              <span className="flex size-6 items-center justify-center rounded-full bg-[var(--phase-ink)] text-xs font-bold text-white dark:text-black">
                {i + 1}
              </span>
              <span className="flex-1">
                <span className="block font-semibold text-[var(--phase-ink)]">{ph.title}</span>
                <span className="block text-xs text-fd-muted-foreground">{ph.en}</span>
              </span>
              <span className="text-xs text-fd-muted-foreground">
                {done}/{ph.taskIds.length} 완료
              </span>
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ol className="space-y-2 px-3 pb-3">
              {items.map((n) =>
                n.type === 'task' ? (
                  <li key={n.id} className={cn('flex items-center gap-3 rounded-lg border border-fd-border px-3 py-2.5', n.status === 'draft' ? 'bg-fd-card/40' : 'bg-fd-card')}>
                    <button
                      type="button"
                      onClick={() => toggle(n.id)}
                      aria-pressed={isDone(n.id)}
                      aria-label={isDone(n.id) ? `${n.title} 완료 취소` : `${n.title} 완료로 표시`}
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-md border',
                        isDone(n.id) ? 'border-[var(--done)] bg-[var(--done)] text-white' : 'border-fd-border',
                      )}
                    >
                      {isDone(n.id) && <Check className="size-4" strokeWidth={3} />}
                    </button>
                    <button type="button" onClick={() => onSelect(n.id)} className="min-w-0 flex-1 text-left">
                      <span className={cn('block truncate text-sm', n.status === 'draft' ? 'font-medium text-fd-muted-foreground' : 'font-semibold')}>
                        {n.order}. {n.title}
                      </span>
                      <span className="block truncate text-xs text-fd-muted-foreground">
                        {n.crispTask}
                        {n.status === 'draft' ? ' · 작성 중' : ''}
                      </span>
                    </button>
                    {n.url && (
                      <Link href={n.url} className="shrink-0 text-xs font-medium text-fd-primary underline-offset-2 hover:underline">
                        열기
                      </Link>
                    )}
                  </li>
                ) : (
                  <li key={n.id} className="flex items-center gap-2 rounded-lg border-2 border-dashed border-[var(--phase)]/50 px-3 py-2 text-sm">
                    <Diamond className="size-4 text-[var(--phase)]" aria-hidden />
                    <button type="button" onClick={() => onSelect(n.id)} className="text-left font-medium">
                      판단: {n.title}
                    </button>
                  </li>
                ),
              )}
            </ol>
          </details>
        );
      })}
    </div>
  );
}
