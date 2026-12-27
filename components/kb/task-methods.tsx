'use client';
import Link from 'next/link';
import { useId } from 'react';
import { ArrowRight, Check, ChevronRight, TriangleAlert, X } from 'lucide-react';
import { initialConditions, methodFitness, fitnessReasons, FITNESS_LABEL, type FitnessBadge, type FitnessProfile } from '@dsl/validate/fitness';
import { cn } from '@/lib/cn';
import type { SlotMethod, TaskSlot, VocabNames } from '@/lib/catalog';
import { NO_CHOICE, useDataChoice, type DataChoice } from '@/lib/data-profile';

/**
 * 작업 상세 보기(로드맵 편집기 정책안 8.7, 설계 초안 6.5, 구축 6-3): 이 작업에서 고를 것(슬롯)마다 방법을 보이고,
 * "내 데이터"를 고르면 맞는지와 까닭을 붙입니다. 판정은 편집기·저장소 검사와 같은 함수입니다.
 */

const MARK: Record<FitnessBadge, { icon: typeof Check; className: string; rank: number }> = {
  fit: { icon: Check, className: 'bg-green-500/15 text-green-800 dark:text-green-300', rank: 0 },
  prep: { icon: TriangleAlert, className: 'bg-amber-500/15 text-amber-800 dark:text-amber-300', rank: 1 },
  unfit: { icon: X, className: 'bg-red-500/15 text-red-800 dark:text-red-300', rank: 2 },
};
const GRADE: Record<string, { label: string; score: number }> = { prefer: { label: '권함', score: -1 }, caution: { label: '주의', score: 1 }, avoid: { label: '피함', score: 2 } };

const toggled = (list: string[], key: string) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);

function DataPicker({ value, names, onChange }: { value: DataChoice; names: VocabNames; onChange: (next: DataChoice) => void }) {
  const id = useId();
  const check = (key: string, label: string, checked: boolean, change: () => void) => (
    <label key={key} className="inline-flex min-h-7 cursor-pointer items-center gap-1.5">
      <input type="checkbox" className="size-4 accent-fd-primary" checked={checked} onChange={change} />
      {label}
    </label>
  );
  return (
    <div className="rounded-lg border border-fd-border bg-fd-card px-4 py-3 text-sm" data-testid="data-picker">
      <div className="flex items-center gap-3">
        <label htmlFor={id} className="shrink-0 font-semibold">
          맞힐 값
        </label>
        <select id={id} className="h-9 w-80 min-w-0 rounded-md border border-fd-border bg-fd-background px-2" value={value.target} onChange={(event) => onChange({ ...value, target: event.target.value })}>
          <option value="">고르면 내 데이터에 맞는지 보여 줍니다</option>
          {names.target_kinds.map((kind) => (
            <option key={kind.key} value={kind.key}>
              {kind.label}
            </option>
          ))}
        </select>
        {value.target || value.types.length || value.missing || value.contexts.length ? (
          <button type="button" className="ms-auto h-8 shrink-0 cursor-pointer rounded-md border border-fd-border px-2.5 text-xs hover:bg-fd-accent" onClick={() => onChange(NO_CHOICE)}>
            지우기
          </button>
        ) : null}
      </div>
      {value.target ? (
        <>
          <fieldset className="mt-2 flex flex-wrap items-center gap-x-4">
            <legend className="sr-only">들어 있는 변수</legend>
            <span className="font-semibold" aria-hidden="true">
              변수
            </span>
            {names.var_types.map((type) => check(type.key, type.label, value.types.includes(type.key), () => onChange({ ...value, types: toggled(value.types, type.key) })))}
            {check('missing', '빈 값(결측) 있음', value.missing, () => onChange({ ...value, missing: !value.missing }))}
          </fieldset>
          <details className="group/more mt-1" open={value.contexts.length > 0 || undefined}>
            <summary className="inline-flex min-h-7 cursor-pointer items-center gap-1 font-semibold hover:underline">
              <ChevronRight className="size-3.5 group-open/more:rotate-90" aria-hidden="true" />
              중요한 조건{value.contexts.length ? ` ${value.contexts.length}` : ''}</summary>
            <fieldset className="flex flex-wrap items-center gap-x-4">
              <legend className="sr-only">중요한 조건</legend>
              {names.contexts.map((context) => check(context.key, context.label, value.contexts.includes(context.key), () => onChange({ ...value, contexts: toggled(value.contexts, context.key) })))}
            </fieldset>
          </details>
        </>
      ) : null}
    </div>
  );
}

export function TaskMethods({ slots, names, families }: { slots: TaskSlot[]; names: VocabNames; families: Record<string, string> }) {
  const [choice, setChoice] = useDataChoice();
  const profile: FitnessProfile | null = choice.target ? { target: { kind: choice.target }, features: Object.fromEntries(choice.types.map((type) => [type, 1])), missingRate: choice.missing ? 0.01 : 0 } : null;
  const label = (group: keyof VocabNames, key: string) => names[group].find((item) => item.key === key)?.label ?? key;

  const judge = (method: SlotMethod) => {
    if (!profile) return null;
    const fit = methodFitness(method.fit, profile, { satisfied: initialConditions(profile), families: new Set() });
    const grades = choice.contexts.flatMap((key) => (GRADE[method.contexts[key] ?? ''] ? [{ key, ...GRADE[method.contexts[key]!]! }] : []));
    return { badge: fit.badge, reasons: fitnessReasons(fit, label, (id) => families[id] ?? id), grades, rank: MARK[fit.badge].rank * 10 + grades.reduce((sum, grade) => sum + grade.score, 0) };
  };

  return (
    <div className="space-y-5">
      {slots.some((slot) => slot.methods.length > 0) ? <DataPicker value={choice} names={names} onChange={setChoice} /> : null}
      {slots.map((slot) => {
        const methods = slot.methods.map((method) => ({ method, result: judge(method) })).sort((a, b) => (a.result?.rank ?? 0) - (b.result?.rank ?? 0));
        return (
          <section key={slot.id} aria-labelledby={`slot-${slot.id}`} data-slot={slot.id}>
            <h3 id={`slot-${slot.id}`} className="m-0 text-base font-semibold">
              {slot.title}
              <span className="ms-2 text-xs font-normal text-fd-muted-foreground">{slot.many ? `${slot.max}개까지 골라 견줄 수 있음` : '하나를 고름'}</span>
            </h3>
            {slot.description ? <p className="mt-0.5 text-sm text-fd-muted-foreground">{slot.description}</p> : null}
            {methods.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-fd-border px-4 py-3 text-sm text-fd-muted-foreground">아직 공개한 방법이 없습니다.</p>
            ) : (
              <ul className="m-0 mt-2 grid list-none gap-2 p-0">
                {methods.map(({ method, result }) => {
                  const mark = result ? MARK[result.badge] : null;
                  return (
                    <li key={method.id} data-method={method.id}>
                      <Link href={method.url} className="group flex flex-col gap-1 rounded-lg border border-fd-border bg-fd-card px-4 py-3 text-sm no-underline hover:bg-fd-accent/60">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-fd-foreground group-hover:underline">{method.title}</span>
                          {result && mark ? (
                            <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium', mark.className)} data-fit={result.badge}>
                              <mark.icon className="size-3" aria-hidden="true" />
                              {FITNESS_LABEL[result.badge]}
                            </span>
                          ) : null}
                          {result?.grades.map((grade) => (
                            <span key={grade.key} className="rounded-full px-2 py-0.5 text-xs text-fd-muted-foreground ring-1 ring-fd-border ring-inset">
                              {label('contexts', grade.key)}: {grade.label}
                            </span>
                          ))}
                          <ArrowRight className="ms-auto size-3.5 text-fd-muted-foreground" aria-hidden="true" />
                        </span>
                        <span className="leading-snug text-fd-muted-foreground">{method.description}</span>
                        {result?.reasons.length ? <span className="text-xs">{result.reasons.join(' · ')}</span> : null}
                        <span className="text-xs text-fd-muted-foreground">{method.path.join(' › ')}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {slot.drafts > 0 ? <p className="mt-1.5 text-xs text-fd-muted-foreground">작성 중인 방법 {slot.drafts}개는 공개하면 여기에 보입니다.</p> : null}
          </section>
        );
      })}
      {slots.some((slot) => slot.methods.length > 0) ? (
        <p className="m-0 text-sm">
          고른 방법으로 내 실험 계획을 짜려면{' '}
          <Link href="/sequences" className="font-medium underline underline-offset-4">
            실험 시퀀스
          </Link>
          에서 레시피를 복제해 시작하세요.
        </p>
      ) : null}
    </div>
  );
}
