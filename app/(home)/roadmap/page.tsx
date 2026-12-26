import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getRoadmapView } from '@/lib/roadmap-data';
import { methodCounts } from '@/lib/catalog';
import { RoadmapApp } from '@/components/roadmap/roadmap-app';

export const metadata: Metadata = {
  title: 'CRISP-DM 로드맵',
  description: 'CRISP-DM 6단계의 작업을 블록 흐름도로 보고, 내 작업에 맞게 임시로 고쳐 보고, 완료를 체크하며 배우는 로드맵',
};

export default function RoadmapPage() {
  const view = getRoadmapView();
  const sourceJson = fs.readFileSync(path.join(process.cwd(), 'content/roadmap/crisp-dm.json'), 'utf8');

  return (
    // main 랜드마크는 HomeLayout이 그리므로 여기서는 div를 씁니다.
    <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-6 md:px-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{view.title}</h1>
          <p className="mt-1 text-sm text-fd-muted-foreground">
            CRISP-DM 6단계, {view.taskCount}개 작업. 점선은 앞 단계로 돌아가 다시 하는 흐름입니다.
          </p>
        </div>
        <span className="text-xs text-fd-muted-foreground">로드맵 버전 {view.version}</span>
      </header>
      <Suspense fallback={<div className="h-[560px] animate-pulse rounded-2xl border border-fd-border bg-fd-muted/40" />}>
        <RoadmapApp view={view} sourceJson={sourceJson} methodCounts={methodCounts()} />
      </Suspense>
    </div>
  );
}
