'use client';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useProgress } from '@/lib/progress';

export interface HomeTask {
  id: string;
  title: string;
  url?: string;
  phaseTitle: string;
  published: boolean;
}

/** 홈 화면의 "내 진행" 카드. 로드맵과 같은 브라우저 저장소를 읽습니다. */
export function HomeProgress({ tasks }: { tasks: HomeTask[] }) {
  const { isDone } = useProgress();
  const done = tasks.filter((t) => isDone(t.id)).length;
  const percent = Math.round((done / tasks.length) * 100);
  // 완성된 페이지 중 아직 하지 않은 첫 작업을 추천합니다.
  const next = tasks.find((t) => t.published && !isDone(t.id)) ?? tasks.find((t) => !isDone(t.id));

  return (
    <div className="rounded-2xl border border-fd-border bg-fd-card p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">내 진행 상황</h2>
        <span className="text-xs text-fd-muted-foreground">이 브라우저에 저장됨</span>
      </div>
      <p className="mt-3 text-3xl font-bold tabular-nums">
        {done}
        <span className="text-base font-medium text-fd-muted-foreground"> / {tasks.length} 작업</span>
      </p>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-fd-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={tasks.length}
        aria-valuenow={done}
        aria-label="완료한 작업 비율"
      >
        <div className="h-full rounded-full bg-[var(--done)] transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      {next ? (
        <Link
          href={next.url ?? `/roadmap?focus=${next.id}`}
          className="group mt-4 flex items-center justify-between gap-3 rounded-xl border border-fd-border px-3 py-2.5 text-sm transition-colors hover:bg-fd-accent"
        >
          <span className="min-w-0">
            <span className="block text-xs text-fd-muted-foreground">
              {done === 0 ? '여기서 시작하세요' : '이어서 하기'} · {next.phaseTitle}
            </span>
            <span className="block truncate font-medium">{next.title}</span>
          </span>
          <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      ) : (
        <p className="mt-4 text-sm text-fd-muted-foreground">모든 작업을 완료했습니다. 다음 사이클을 시작해 보세요.</p>
      )}
    </div>
  );
}
