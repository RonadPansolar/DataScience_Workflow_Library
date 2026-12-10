'use client';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useProgress } from '@/lib/progress';

/** 작업 단계 완료 체크. 로드맵과 같은 저장소를 씁니다. */
export function CompleteToggle({ id }: { id: string }) {
  const { isDone, toggle } = useProgress();
  const done = isDone(id);
  return (
    <button
      type="button"
      onClick={() => toggle(id)}
      aria-pressed={done}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors',
        done
          ? 'border-[var(--done)] bg-[var(--done)]/10 text-[var(--done)]'
          : 'border-fd-border bg-fd-card hover:bg-fd-accent',
      )}
    >
      <Check className={cn('size-4', !done && 'opacity-40')} aria-hidden />
      {done ? '완료함' : '완료로 표시'}
    </button>
  );
}
