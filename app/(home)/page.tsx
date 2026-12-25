import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, BookA, BookOpen, Bug, Code, GraduationCap, ListChecks, Map as MapIcon, MousePointerClick, Layers } from 'lucide-react';
import { getRoadmapView } from '@/lib/roadmap-data';
import { getIndex, isPublic } from '@/lib/kb-index';
import { PHASES, PHASE_INFO, type KbType } from '@/lib/kb-schema';
import type { ViewPhaseNode, ViewTaskNode } from '@/lib/roadmap-schema';
import { HomeProgress, type HomeTask } from '@/components/home/home-progress';
import { kbRoute, roadmapRoute } from '@/lib/shared';

export default function HomePage() {
  const view = getRoadmapView();
  const { pages } = getIndex();

  const tasks = view.nodes.filter((n): n is ViewTaskNode => n.type === 'task');
  const phaseNodes = view.nodes.filter((n): n is ViewPhaseNode => n.type === 'phase');
  const phases = PHASES.map((ph, i) => {
    const node = phaseNodes.find((n) => n.phase === ph);
    const list = tasks.filter((t) => t.phase === ph).sort((a, b) => a.order - b.order);
    return {
      ph,
      no: i + 1,
      info: PHASE_INFO[ph],
      url: node?.url ?? kbRoute,
      tasks: list,
      published: list.filter((t) => t.status === 'published').length,
    };
  });
  const homeTasks: HomeTask[] = phases.flatMap((p) =>
    p.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      phaseTitle: p.info.title,
      published: t.status === 'published',
    })),
  );

  const publicPages = Object.values(pages).filter(isPublic);
  const count = (type: KbType) => publicPages.filter((p) => p.type === type).length;
  const publishedSteps = homeTasks.filter((t) => t.published).length;

  const collections: { href: string; label: string; question: string; count: number; icon: ReactNode }[] = [
    { href: `${kbRoute}/steps`, label: '작업 단계', question: '이 단계에서 무엇을 하나?', count: publishedSteps, icon: <ListChecks /> },
    { href: `${kbRoute}/theory`, label: '이론', question: '왜 그렇게 하나?', count: count('theory'), icon: <BookOpen /> },
    { href: `${kbRoute}/code`, label: '코드 레시피', question: '코드로 어떻게 쓰나?', count: count('code'), icon: <Code /> },
    { href: `${kbRoute}/errors`, label: '에러 복기', question: '이 에러는 왜 나나?', count: count('error'), icon: <Bug /> },
    { href: `${kbRoute}/glossary`, label: '용어집', question: '이 단어는 무슨 뜻인가?', count: count('term'), icon: <BookA /> },
    { href: `${kbRoute}/guides`, label: '튜토리얼', question: '처음부터 따라 해 보기', count: count('guide'), icon: <GraduationCap /> },
  ];

  return (
    // main 랜드마크는 HomeLayout이 그리므로 여기서는 div를 씁니다.
    <div className="flex flex-1 flex-col">
      {/* 첫 화면 */}
      <section className="border-b border-fd-border">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.05fr_1fr] md:px-6 md:py-20">
          <div>
            <p className="text-sm font-medium text-fd-muted-foreground">CRISP-DM 기반 데이터 분석 작업 체계도</p>
            <h1 className="mt-3 text-[2rem] font-bold leading-[1.25] tracking-tight md:text-5xl md:leading-[1.15]">
              데이터 분석,
              <br />
              처음부터 끝까지 순서대로
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-fd-muted-foreground md:text-lg">
              CRISP-DM 6단계 24개 작업을 로드맵으로 따라가고, 단계마다 필요한 이론·실습 코드·에러 복기를 한곳에서
              찾아보세요.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={roadmapRoute}
                className="inline-flex items-center gap-2 rounded-xl bg-fd-primary px-5 py-3 text-sm font-semibold text-fd-primary-foreground transition-opacity hover:opacity-90"
              >
                <MapIcon className="size-4" aria-hidden />
                로드맵 보기
              </Link>
              <Link
                href={kbRoute}
                className="inline-flex items-center gap-2 rounded-xl border border-fd-border bg-fd-card px-5 py-3 text-sm font-semibold transition-colors hover:bg-fd-accent"
              >
                <BookOpen className="size-4" aria-hidden />
                지식 베이스 둘러보기
              </Link>
            </div>
          </div>

          <MiniRoadmap phases={phases} />
        </div>
      </section>

      {/* 사용법과 내 진행 */}
      <section className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-12 md:grid-cols-[1.6fr_1fr] md:px-6">
        <div>
          <h2 className="text-xl font-bold tracking-tight">이렇게 사용하세요</h2>
          <ol className="mt-5 grid gap-3 sm:grid-cols-3">
            <HowTo no={1} icon={<MapIcon className="size-4" />} title="흐름 보기">
              로드맵에서 6단계와 작업 순서, 앞 단계로 돌아가는 흐름을 봅니다. 작업을 누르면 요약이 열립니다.
            </HowTo>
            <HowTo no={2} icon={<MousePointerClick className="size-4" />} title="할 일 확인">
              작업 페이지에서 목표 체크리스트, 진행 가이드, 남겨야 할 산출물 양식을 확인합니다.
            </HowTo>
            <HowTo no={3} icon={<Layers className="size-4" />} title="깊이 들어가기">
              인용된 이론 요약과 실행 결과가 붙은 코드, 실제 에러 기록으로 필요한 만큼 더 들어갑니다.
            </HowTo>
          </ol>
        </div>
        <HomeProgress tasks={homeTasks} />
      </section>

      {/* 6단계 */}
      <section className="border-t border-fd-border bg-fd-muted/30">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 md:px-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-xl font-bold tracking-tight">CRISP-DM 6단계</h2>
            <p className="text-sm text-fd-muted-foreground">
              작업 페이지 {homeTasks.length}개 중 {publishedSteps}개 완성 · 나머지는 작성 중
            </p>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {phases.map((p) => (
              <Link
                key={p.ph}
                href={p.url}
                data-phase={p.ph}
                className="group relative flex flex-col overflow-hidden rounded-2xl border border-fd-border bg-fd-card p-5 transition-colors hover:border-[var(--phase)]"
              >
                <span className="absolute inset-y-0 left-0 w-1 bg-[var(--phase)]" aria-hidden />
                <div className="flex items-center gap-2.5">
                  <span className="flex size-7 items-center justify-center rounded-full bg-[var(--phase-ink)] text-sm font-bold text-white dark:text-black">
                    {p.no}
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-semibold leading-tight">{p.info.title}</h3>
                    <p className="text-xs text-fd-muted-foreground">{p.info.en}</p>
                  </div>
                  {p.published === p.tasks.length && (
                    <span className="ms-auto rounded-full bg-[var(--phase-tint)] px-2 py-0.5 text-[11px] font-medium text-[var(--phase-ink)] ring-1 ring-[var(--phase)]/30">
                      작성 완료
                    </span>
                  )}
                </div>
                <p className="mt-3 text-sm leading-relaxed text-fd-muted-foreground">{p.info.summary}</p>
                <ul className="mt-4 space-y-1 text-sm">
                  {p.tasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-2">
                      <span
                        className={
                          t.status === 'published'
                            ? 'size-1.5 shrink-0 rounded-full bg-[var(--phase)]'
                            : 'size-1.5 shrink-0 rounded-full border border-[var(--phase)]'
                        }
                        aria-hidden
                      />
                      <span className={t.status === 'published' ? '' : 'text-fd-muted-foreground'}>{t.title}</span>
                    </li>
                  ))}
                </ul>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-[var(--phase-ink)]">
                  단계 개요 보기
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 지식 베이스 */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 md:px-6">
        <h2 className="text-xl font-bold tracking-tight">지식 베이스</h2>
        <p className="mt-2 text-sm text-fd-muted-foreground">
          노션처럼 속성·관계·인용으로 엮인 페이지 모음입니다. 질문에 따라 찾아갈 곳이 다릅니다.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {collections.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="flex flex-col gap-2 rounded-2xl border border-fd-border bg-fd-card p-4 transition-colors hover:bg-fd-accent [&_svg]:size-4"
            >
              <span className="text-fd-muted-foreground">{c.icon}</span>
              <span className="font-semibold">{c.label}</span>
              <span className="text-xs text-fd-muted-foreground">{c.question}</span>
              <span className="mt-auto text-2xl font-bold tabular-nums">{c.count}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function HowTo({ no, icon, title, children }: { no: number; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="rounded-2xl border border-fd-border bg-fd-card p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-6 items-center justify-center rounded-full bg-fd-muted text-xs">{no}</span>
        {icon}
        {title}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-fd-muted-foreground">{children}</p>
    </li>
  );
}

/** 첫 화면의 작은 로드맵 그림. 색이 찬 칸은 완성된 작업 페이지입니다. */
function MiniRoadmap({
  phases,
}: {
  phases: { ph: string; no: number; info: { title: string }; url: string; tasks: ViewTaskNode[] }[];
}) {
  return (
    <figure className="rounded-3xl border border-fd-border bg-fd-card p-4 shadow-sm md:p-5">
      <div className="relative">
        {/* 되돌아가기 흐름(점선) */}
        <svg className="pointer-events-none absolute left-0 top-0 h-7 w-full" viewBox="0 0 600 28" preserveAspectRatio="none" aria-hidden>
          {[
            'M 150 27 C 150 16, 50 16, 50 27',
            'M 350 27 C 350 16, 250 16, 250 27',
            'M 450 27 C 450 8, 50 8, 50 27',
            'M 550 27 C 550 1, 50 1, 50 27',
          ].map((d) => (
            <path
              key={d}
              d={d}
              fill="none"
              stroke="var(--rf-edge)"
              strokeWidth="1.25"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className="grid grid-cols-6 gap-1.5 pt-7 md:gap-2">
          {phases.map((p) => (
            <Link
              key={p.ph}
              href={p.url}
              data-phase={p.ph}
              className="group flex min-w-0 flex-col gap-1.5 rounded-xl bg-[var(--phase-tint)] p-1.5 ring-1 ring-[var(--phase)]/25 transition hover:ring-[var(--phase)] md:p-2"
              aria-label={`${p.no}. ${p.info.title} 단계`}
            >
              <span className="truncate text-center text-[11px] font-semibold text-[var(--phase-ink)]">{p.no}</span>
              {p.tasks.map((t) => (
                <span
                  key={t.id}
                  className={
                    t.status === 'published'
                      ? 'h-4 rounded-[5px] bg-[var(--phase)] md:h-5'
                      : 'h-4 rounded-[5px] border border-dashed border-[var(--phase)]/60 md:h-5'
                  }
                />
              ))}
            </Link>
          ))}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-fd-muted-foreground">
        <span className="flex flex-wrap gap-x-2">
          {phases.map((p) => (
            <span key={p.ph}>
              {p.no}. {p.info.title}
            </span>
          ))}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-sm bg-[var(--phase-du)]" aria-hidden /> 완성
          <span className="ms-1.5 inline-block h-2.5 w-4 rounded-sm border border-dashed border-fd-muted-foreground" aria-hidden /> 작성 중
        </span>
      </figcaption>
    </figure>
  );
}
