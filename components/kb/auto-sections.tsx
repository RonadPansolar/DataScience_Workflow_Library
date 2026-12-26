import Link from 'next/link';
import { ArrowRight, CornerDownRight } from 'lucide-react';
import { getIndex, resolveIds, type IndexPage } from '@/lib/kb-index';
import { nextSteps, prevSteps, type StepLink } from '@/lib/roadmap-data';
import { PHASE_INFO, type Phase } from '@/lib/kb-schema';
import { familyTitles, familyTree, publishedIn, taskSlots, tasksOfMethod, vocabNames, type FamilyBranch } from '@/lib/catalog';
import { PageCard, SectionTitle, Badge } from './ui';
import { TaskMethods } from './task-methods';

/**
 * 템플릿의 "(자동)" 섹션들. 작성자가 쓰지 않고 속성·역참조·로드맵에서 만듭니다.
 * (정책: 페이지 템플릿, 빌드가 자동 계산하는 역참조)
 */

function Cards({ ids, empty }: { ids?: string[]; empty?: string }) {
  const pages = resolveIds(ids).filter((p) => p.status !== 'deprecated');
  if (!pages.length) {
    return empty ? <p className="text-sm text-fd-muted-foreground">{empty}</p> : null;
  }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {pages.map((p) => (
        <PageCard key={p.id} page={p} />
      ))}
    </div>
  );
}

function Section({ title, hint, ids, empty }: { title: string; hint?: string; ids?: string[]; empty?: string }) {
  if (!ids?.length && !empty) return null;
  return (
    <section>
      <SectionTitle hint={hint}>{title}</SectionTitle>
      <Cards ids={ids} empty={empty} />
    </section>
  );
}

function StepLinks({ links }: { links: StepLink[] }) {
  return (
    <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
      {links.map((l) => (
        <li key={`${l.id}-${l.via ?? ''}`} data-phase={l.phase}>
          <Link
            href={l.url ?? `/roadmap?focus=${l.id}`}
            className="flex h-full flex-col gap-1 rounded-lg border border-fd-border border-l-4 border-l-[var(--phase)] bg-fd-card px-4 py-3 text-sm hover:bg-fd-accent/60"
          >
            {l.via && (
              <span className="inline-flex items-center gap-1 text-xs text-fd-muted-foreground">
                <CornerDownRight className="size-3" aria-hidden />
                {l.via}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-semibold">
              {l.title}
              <ArrowRight className="size-3.5" aria-hidden />
            </span>
            {l.phase && <span className="text-xs text-fd-muted-foreground">{PHASE_INFO[l.phase as Phase].title}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 작업 단계 본문 안에서 쓰는 <Prerequisites /> : 앞 단계와 그 산출물 */
export function Prerequisites({ id }: { id: string }) {
  const prev = prevSteps(id);
  if (!prev.length) {
    return (
      <p className="not-prose rounded-lg border border-dashed border-fd-border px-4 py-3 text-sm text-fd-muted-foreground">
        로드맵의 첫 작업이라 앞 단계가 없습니다. 분석을 요청한 사람과 이야기할 준비만 하면 됩니다.
      </p>
    );
  }
  return (
    <div className="not-prose space-y-2">
      {prev.map((p) => (
        <div key={p.id} data-phase={p.phase} className="rounded-lg border border-fd-border border-l-4 border-l-[var(--phase)] bg-fd-card px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-fd-muted-foreground">앞 단계</span>
            {p.url ? (
              <Link href={p.url} className="font-semibold hover:underline">
                {p.title}
              </Link>
            ) : (
              <span className="font-semibold">{p.title}</span>
            )}
            {p.via && <span className="text-xs text-fd-muted-foreground">({p.via})</span>}
          </div>
          {p.outputs.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-xs text-fd-muted-foreground">받아 올 산출물</span>
              {p.outputs.map((o) => (
                <Badge key={o} tone="outline">
                  {o}
                </Badge>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** 방법 개요 페이지. 방법군 나무를 붙입니다. */
const METHODS_URL = '/kb/methods';

/** 방법군과 그 아래 공개 방법(로드맵 편집기 정책안 8.4: 목록은 빌드가 붙임) */
function FamilyTree({ branches }: { branches: FamilyBranch[] }) {
  return (
    <ul className="m-0 list-none space-y-3 p-0 text-sm">
      {branches.map((branch) => (
        <li key={branch.id} className="border-l-2 border-fd-border ps-4">
          <Link href={branch.url} className="font-semibold hover:underline">
            {branch.title}
          </Link>
          <p className="m-0 text-fd-muted-foreground">{branch.description}</p>
          {branch.methods.length > 0 && (
            <div className="mt-2">
              <Cards ids={branch.methods} />
            </div>
          )}
          {branch.families.length > 0 && (
            <div className="mt-3">
              <FamilyTree branches={branch.families} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function Backlinks({ page }: { page: IndexPage }) {
  // 관계로 이미 보여 준 페이지는 빼고, 본문에서 언급한 곳만
  const shown = new Set([
    ...Object.values(page.relations).flat(),
    ...Object.values(page.reverse).flat(),
  ]);
  const ids = page.backlinks.filter((id) => !shown.has(id));
  return <Section title="이 페이지를 언급한 곳" hint="백링크 · 자동" ids={ids} />;
}

function Sources({ page }: { page: IndexPage }) {
  const sources = (page.props.sources as (string | { title: string; url: string })[] | undefined) ?? [];
  if (!sources.length) return null;
  return (
    <section>
      <SectionTitle>참고 문헌</SectionTitle>
      <ul className="list-disc space-y-1 ps-5 text-sm">
        {sources.map((s) => {
          const item = typeof s === 'string' ? { title: s, url: s } : s;
          return (
            <li key={item.url}>
              <a href={item.url} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                {item.title}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function AutoSections({ page }: { page: IndexPage }) {
  const r = page.reverse;
  const rel = page.relations;
  const pages = getIndex().pages;

  switch (page.type) {
    case 'step': {
      const next = nextSteps(page.id);
      const slots = taskSlots(page.id);
      return (
        <div className="not-prose">
          {slots.length > 0 && (
            <section id="methods" className="scroll-mt-20">
              <SectionTitle hint="로드맵의 슬롯 · 자동">이 작업에서 고를 방법</SectionTitle>
              <TaskMethods slots={slots} names={vocabNames()} families={familyTitles()} />
            </section>
          )}
          <Section
            title="관련 이론 · 코드"
            hint="속성 theories, code · 자동"
            ids={[...(rel.theories ?? []), ...(rel.code ?? [])]}
            empty="아직 연결된 이론이나 코드가 없습니다."
          />
          <Section title="자주 겪는 에러" hint="에러 복기의 steps · 자동" ids={r['error.steps']} />
          <Section title="이 단계를 다루는 튜토리얼" hint="자동" ids={r['guide.steps']} />
          {next.length > 0 && (
            <section>
              <SectionTitle hint="로드맵 · 자동">다음 단계</SectionTitle>
              <StepLinks links={next} />
            </section>
          )}
          <Backlinks page={page} />
        </div>
      );
    }
    case 'theory':
      return (
        <div className="not-prose">
          <Section title="먼저 알아 두면 좋은 이론" hint="속성 prerequisites" ids={rel.prerequisites} />
          <Section title="이 이론을 쓰는 작업 단계" hint="자동" ids={r['step.theories']} />
          <Section title="구현 코드" hint="자동" ids={r['code.theories']} />
          <Section title="관련 용어" hint="자동" ids={r['term.theory']} />
          <Section title="이 이론 다음에 배울 이론" hint="자동" ids={r['theory.prerequisites']} />
          <Backlinks page={page} />
          <Sources page={page} />
        </div>
      );
    case 'method':
      return (
        <div className="not-prose">
          <Section title="이 방법을 고를 수 있는 작업" hint="로드맵의 슬롯 · 자동" ids={tasksOfMethod(page.id)} />
          <Section title="관련 이론" hint="속성 theories" ids={rel.theories} />
          <Backlinks page={page} />
          <Sources page={page} />
        </div>
      );
    case 'code':
      return (
        <div className="not-prose">
          <Section title="관련 이론" hint="속성 theories" ids={rel.theories} />
          <Section title="이 코드를 쓰는 작업 단계" hint="자동" ids={r['step.code']} />
          <Section title="관련 에러" hint="자동" ids={r['error.code']} />
          <Backlinks page={page} />
        </div>
      );
    case 'error':
      return (
        <div className="not-prose">
          <Section title="이 에러가 나는 작업 단계" hint="속성 steps" ids={rel.steps} />
          <Section title="관련 코드" hint="속성 code" ids={rel.code} />
          <Backlinks page={page} />
        </div>
      );
    case 'term':
      return (
        <div className="not-prose">
          <Section title="자세히 보기" hint="속성 theory" ids={rel.theory} />
          <Backlinks page={page} />
        </div>
      );
    case 'guide': {
      const steps = resolveIds(rel.steps);
      return (
        <div className="not-prose">
          <section>
            <SectionTitle hint="속성 steps">이 튜토리얼이 지나가는 작업 단계</SectionTitle>
            <ol className="m-0 list-none space-y-2 p-0">
              {steps.map((s, i) => (
                <li key={s.id} data-phase={s.props.phase as string}>
                  <Link
                    href={s.url}
                    className="flex items-center gap-3 rounded-lg border border-fd-border border-l-4 border-l-[var(--phase)] bg-fd-card px-4 py-3 text-sm hover:bg-fd-accent/60"
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-fd-muted text-xs font-semibold">
                      {i + 1}
                    </span>
                    <span className="font-semibold">{s.title}</span>
                    <span className="text-fd-muted-foreground">{String(s.props.crisp_task)}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <Backlinks page={page} />
        </div>
      );
    }
    case 'family': {
      const branches = familyTree(page.id);
      const methods = publishedIn(page.id);
      return (
        <div className="not-prose">
          {branches.length > 0 && (
            <section>
              <SectionTitle hint="자동">이 방법군의 방법</SectionTitle>
              <FamilyTree branches={branches} />
            </section>
          )}
          <Section title={branches.length ? '바로 아래의 방법' : '이 방법군의 방법'} hint="자동" ids={methods} empty={branches.length ? undefined : '아직 공개한 방법이 없습니다.'} />
          <Backlinks page={page} />
        </div>
      );
    }
    default:
      return pages[page.id] ? (
        <div className="not-prose">
          {page.url === METHODS_URL && (
            <section>
              <SectionTitle hint="자동">방법 지도</SectionTitle>
              <FamilyTree branches={familyTree(null)} />
            </section>
          )}
          <Backlinks page={page} />
        </div>
      ) : null;
  }
}
