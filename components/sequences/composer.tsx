'use client';
/**
 * 시퀀스 작성 화면(로드맵 편집기 정책안 10절, 15.11, 24.3). 편집기의 레시피 작성기와 배치, 칸 이름, 계산이 같습니다.
 * 고치면 바로 이 브라우저에 저장합니다. 되돌리기는 이 화면을 연 동안 100번까지입니다.
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Download, Plus, Redo2, Undo2 } from 'lucide-react';
import { COMBINATION_LIMITS, type MethodParam, type ParamValue, type RoadmapSlot, type Sequence } from '@dsl/schema/extension';
import { slotRange } from '@dsl/schema/slot-range';
import { FITNESS_LABEL, fitnessReasons, type FitnessBadge, type FitnessState } from '@dsl/validate/fitness';
import {
  addBack, adviceFor, allCombos, backTasks, combinationCount, comboAxes, duplicateOption, executionPlan, fitnessOf, fitnessStates, methodsFor, missingTasks, moveProblem, moveStep, paramFromText, parseSeeds, removeOption,
  removeStep, restoreTask, sameCombo, setMetric, setMode, setNote, setOmitReason, setParam, setSeeds, setStrategy, toggleCombo, toggleMethod, unfilledSlots, type MethodInfo, type PlanItem, type SequenceOption, type SequenceStep,
} from '@dsl/validate/sequence';
import { explainFinding } from '@dsl/validate/sequence-problems';
import { cn } from '@/lib/cn';
import type { SequenceData } from '@/lib/sequence-data';
import { checkSequence } from '@/lib/sequence-file';
import { putSequence } from '@/lib/sequences';
import { bad, Dialog, Fold, input, Menu, muted, NumberField, primary, secondary, small, TextField, type MenuItem } from './parts';
import { dataNote, explainContext, SequenceState, visibleMethods, vocabName } from './shared';

type Change = (now: Sequence) => Sequence;
/** group이 같은 이어진 고침(한 칸을 치는 동안)은 되돌리기 한 번 */
type Edit = (change: Change, group?: string) => void;

const HISTORY = 100;
const COMBO_LIST = 60;
const BADGE: Record<FitnessBadge, { mark: string; className: string }> = {
  fit: { mark: '✓', className: 'text-green-800 dark:text-green-300' },
  prep: { mark: '△', className: 'text-amber-800 dark:text-amber-300' },
  unfit: { mark: '✗', className: 'text-red-700 dark:text-red-300' },
};
const MODE_LABEL = { single: '첫째만 남기기', variants: '나란히 비교', set: '함께 적용' } as const;
const without = <T extends object>(value: T, key: keyof T): T => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)) as T;
const showParam = (value: ParamValue | undefined) => (value === undefined ? '정하지 않음' : value === null ? '없음' : value === true ? '예' : value === false ? '아니오' : String(value));
const paramsOf = (method: MethodInfo | undefined) => (Array.isArray(method?.data.params) ? method.data.params : []) as MethodParam[];
const typing = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input:not([type=checkbox]), textarea, select');

interface History {
  readonly past: readonly Sequence[];
  readonly future: readonly Sequence[];
  readonly group: string | null;
}

function useEditing(sequence: Sequence) {
  const [history, setHistory] = useState<History>({ past: [], future: [], group: null });
  const edit: Edit = (change, group) => {
    const next = change(sequence);
    if (next === sequence || JSON.stringify(next) === JSON.stringify(sequence)) return;
    setHistory((now) => (group && now.group === group ? { ...now, future: [] } : { past: [...now.past.slice(1 - HISTORY), sequence], future: [], group: group ?? null }));
    putSequence({ ...next, updatedAt: new Date().toISOString() });
  };
  const undo = () => {
    const prev = history.past.at(-1);
    if (!prev) return;
    setHistory({ past: history.past.slice(0, -1), future: [sequence, ...history.future], group: null });
    putSequence(prev);
  };
  const redo = () => {
    const next = history.future[0];
    if (!next) return;
    setHistory({ past: [...history.past, sequence], future: history.future.slice(1), group: null });
    putSequence(next);
  };
  return { edit, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}

type StepAsk = { readonly kind: 'note' | 'back' | 'remove'; readonly step: SequenceStep };

export function SequenceComposer({ sequence, data, menu, onExport, say }: { sequence: Sequence; data: SequenceData; menu: readonly MenuItem[]; onExport: () => void; say: (text: string) => void }) {
  const { edit, undo, redo, canUndo, canRedo } = useEditing(sequence);
  const [ask, setAsk] = useState<StepAsk | null>(null);
  const { tasks, roadmap } = data;
  const methods = useMemo(() => visibleMethods(data, sequence), [data, sequence]);
  const findings = useMemo(() => checkSequence(sequence, data), [data, sequence]);
  const place = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const states = fitnessStates(sequence, tasks, methods);
  const unfilled = new Set(unfilledSlots(sequence, tasks));
  const missing = missingTasks(sequence, tasks);
  const required = missing.filter((item) => !item.task.optional);
  const taskTitle = useCallback((id: string) => place.get(id)?.title ?? id, [place]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || document.querySelector('dialog[open]')) return;
      const key = event.code;
      if (key === 'KeyS') {
        event.preventDefault();
        onExport();
      } else if (typing(event.target)) return;
      else if (key === 'KeyZ' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (key === 'KeyY' || key === 'KeyZ') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // 이어진 같은 단계끼리 묶습니다. 되돌아가면 그 자리에 단계가 한 번 더 나옵니다.
  const groups: { readonly phase: string; readonly steps: SequenceStep[] }[] = [];
  for (const step of sequence.steps) {
    const phase = place.get(step.task)?.phase ?? '';
    if (groups.at(-1)?.phase === phase) groups.at(-1)!.steps.push(step);
    else groups.push({ phase, steps: [step] });
  }

  const move = (step: SequenceStep, direction: -1 | 1) => {
    const problem = moveProblem(roadmap, tasks, sequence, step.key, direction);
    if (problem) return say(problem);
    edit((now) => moveStep(now, step.key, direction));
    say(`"${taskTitle(step.task)}" 작업을 ${direction < 0 ? '위로' : '아래로'} 옮겼습니다.`);
  };

  const stepRow = (step: SequenceStep): ReactNode => {
    const task = place.get(step.task);
    const title = taskTitle(step.task);
    const again = sequence.steps.findIndex((item) => item.task === step.task) < sequence.steps.indexOf(step);
    const back = backTasks(roadmap, tasks, sequence, step.key);
    const free = task?.optional || again;
    return (
      <li key={step.key} data-step={step.key} data-task={step.task} className="rounded-lg border border-fd-border bg-fd-background px-3 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 text-sm font-semibold">
            {data.taskUrls[step.task] ? (
              <Link href={data.taskUrls[step.task]!} className="underline decoration-fd-muted-foreground/50 underline-offset-4 hover:decoration-current">
                {title}
              </Link>
            ) : (
              title
            )}
            {again ? <span className="ms-2 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-fd-border ring-inset">다시</span> : null}
            {task?.slots.some((slot) => unfilled.has(`${step.key}.${slot.id}`)) ? <span className={cn(bad, 'ms-2 text-xs font-medium')}>고를 것 있음</span> : null}
          </h3>
          <Menu
            label="순서·메모"
            of={title}
            items={[
              { label: '위로', onSelect: () => move(step, -1) },
              { label: '아래로', onSelect: () => move(step, 1) },
              { label: '되돌아가 다시 하기…', onSelect: () => (back.length ? setAsk({ kind: 'back', step }) : say('여기서 되돌아가는 길이 로드맵에 없습니다.')) },
              { label: '메모…', onSelect: () => setAsk({ kind: 'note', step }) },
              { label: free ? '빼기' : '빼기…', onSelect: () => (free ? edit((now) => removeStep(now, tasks, step.key, '')) : setAsk({ kind: 'remove', step })) },
            ]}
          />
        </div>
        {step.note ? <p className={cn(muted, 'mt-1 whitespace-pre-wrap')}>메모: {step.note}</p> : null}
        {task?.slots.map((slot) => <SlotPicker key={slot.id} step={step} slot={slot} sequence={sequence} methods={methods} state={states.get(`${step.key}.${slot.id}`)} data={data} edit={edit} />)}
      </li>
    );
  };

  const context = explainContext(data, methods);
  const listed = findings.filter((finding) => finding.level !== 'notice');
  return (
    <div data-testid="sequence-composer">
      <header className="flex flex-wrap items-center gap-2">
        <Link href="/sequences" className={secondary}>
          <ArrowLeft className="size-4" aria-hidden="true" /> 목록
        </Link>
        <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-bold tracking-tight">{sequence.title}</h1>
          <SequenceState body={sequence} findings={findings} data={data} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={cn(secondary, 'w-9 justify-center px-0')} aria-label="되돌리기" title="되돌리기 (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
            <Undo2 className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className={cn(secondary, 'w-9 justify-center px-0')} aria-label="다시 하기" title="다시 하기 (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
            <Redo2 className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className={primary} title="파일로 내보내기 (Ctrl+S)" onClick={onExport}>
            <Download className="size-4" aria-hidden="true" /> 파일로 내보내기
          </button>
          <Menu of={sequence.title} items={menu.filter((item) => item.label !== '파일로 내보내기')} />
        </div>
      </header>
      <p className={cn(muted, 'mb-0 mt-2')}>고치면 이 브라우저에 바로 저장됩니다. 다른 기기로 옮기거나 나누려면 파일로 내보내세요.</p>

      <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-2">
          <Fold id="basics" title="기본 정보와 데이터" note={`${dataNote(data, sequence)}${sequence.contexts.length ? ` · ${sequence.contexts.map((key) => vocabName(data, 'contexts', key)).join(', ')}` : ''}`}>
            <Basics sequence={sequence} data={data} edit={edit} />
          </Fold>
          <h2 className="mb-2 mt-6 text-base font-semibold">단계</h2>
          {groups.map((group) => {
            const slots = group.steps.flatMap((step) => place.get(step.task)?.slots ?? []).length;
            const waiting = group.steps.filter((step) => place.get(step.task)?.slots.some((slot) => unfilled.has(`${step.key}.${slot.id}`))).length;
            return (
              <Fold key={group.steps[0]!.key} id={group.phase} phase={data.phases[group.phase]?.phase} title={data.phases[group.phase]?.title ?? group.phase} note={`작업 ${group.steps.length}개 · ${slots === 0 ? '고를 것 없음' : waiting ? `고를 것 ${waiting}` : '모두 고름'}`} defaultOpen={slots > 0}>
                <ol className="list-none space-y-2 p-0">{group.steps.map(stepRow)}</ol>
              </Fold>
            );
          })}
          {missing.length ? (
            <Fold id="missing" title="뺀 작업" note={`${missing.length}개${required.length ? ` · 필수 ${required.length}` : ''}`} defaultOpen={required.some((item) => !item.reason)}>
              <ul className="list-none space-y-2 p-0">
                {missing.map(({ task, reason }) => (
                  <li key={task.id} className="space-y-2 rounded-lg border border-fd-border bg-fd-background px-3 py-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="flex-1 font-semibold">
                        {task.title} {task.optional ? <span className={cn(muted, 'font-normal')}>선택 작업</span> : null}
                      </span>
                      <button type="button" className={small} onClick={() => edit((now) => restoreTask(now, tasks, task.id))}>
                        넣기<span className="sr-only">: {task.title}</span>
                      </button>
                    </div>
                    {task.optional ? null : <TextField label={`"${task.title}" 작업을 뺀 까닭`} value={reason ?? ''} onCommit={(text, group) => edit((now) => setOmitReason(now, task.id, text), group)} />}
                  </li>
                ))}
              </ul>
            </Fold>
          ) : null}
        </div>

        <aside aria-label="견줄 조합과 실행할 차례" className="space-y-5 rounded-lg border border-fd-border bg-fd-card p-4 text-sm lg:sticky lg:top-20" data-testid="sequence-summary">
          <Summary sequence={sequence} methods={methods} data={data} edit={edit} />
          {listed.length ? (
            <section>
              <h2 className="text-base font-semibold">이 시퀀스의 문제</h2>
              <ul className="mt-2 list-none space-y-2 p-0">
                {listed.map((finding) => {
                  const reason = explainFinding(finding, sequence, context);
                  return (
                    <li key={finding.message}>
                      {reason.what}
                      {reason.todo ? <span className={cn(muted, 'block')}>{reason.todo}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>

      {ask ? (
        <StepDialog
          key={`${ask.kind}:${ask.step.key}`}
          ask={ask}
          title={taskTitle(ask.step.task)}
          back={ask.kind === 'back' ? backTasks(roadmap, tasks, sequence, ask.step.key).map((task) => ({ id: task.id, title: `${data.phases[task.phase]?.title ?? ''} › ${task.title}` })) : []}
          onClose={() => setAsk(null)}
          onDone={(value) => {
            const { kind, step } = ask;
            setAsk(null);
            edit((now) => (kind === 'note' ? setNote(now, step.key, value) : kind === 'remove' ? removeStep(now, tasks, step.key, value) : addBack(now, step.key, value)));
          }}
        />
      ) : null}
    </div>
  );
}

function StepDialog({ ask, title, back, onClose, onDone }: { ask: StepAsk; title: string; back: readonly { id: string; title: string }[]; onClose: () => void; onDone: (value: string) => void }) {
  const [value, setValue] = useState(ask.kind === 'note' ? (ask.step.note ?? '') : ask.kind === 'back' ? (back[0]?.id ?? '') : '');
  const text = { note: ['메모', '이 작업에서 정한 것이나 확인할 것을 적습니다.', '저장'], back: ['되돌아가 다시 하기', `"${title}" 다음에 다시 할 작업을 고릅니다.`, '다시 하기'], remove: ['작업 빼기', `"${title}" 작업은 필수입니다. 빼는 까닭을 적어 두면 나중에 알아볼 수 있습니다.`, '빼기'] }[ask.kind];
  return (
    <Dialog title={`${text[0]}: ${title}`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          onDone(value);
        }}
      >
        <label className="block space-y-1">
          <span className="block">{text[1]}</span>
          {ask.kind === 'back' ? (
            <select data-autofocus className={input} value={value} onChange={(event) => setValue(event.target.value)}>
              {back.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          ) : (
            <textarea data-autofocus rows={3} className={input} value={value} onChange={(event) => setValue(event.target.value)} />
          )}
        </label>
        <button type="submit" className={primary}>
          {text[2]}
        </button>
      </form>
    </Dialog>
  );
}

/* ---------------- 기본 정보와 데이터 ---------------- */

function Basics({ sequence, data, edit }: { sequence: Sequence; data: SequenceData; edit: Edit }) {
  const profile = sequence.dataProfile;
  const { vocab } = data;
  const set = (change: (now: Sequence['dataProfile']) => Sequence['dataProfile'], group?: string) => edit((now) => ({ ...now, dataProfile: change(now.dataProfile) }), group);
  const kinds = vocab.target_kinds.filter((item) => !item.deprecated || item.key === profile.target.kind);
  return (
    <div className="space-y-4 text-sm">
      <TextField label="제목" value={sequence.title} onCommit={(text, group) => (text.trim() ? edit((now) => ({ ...now, title: text.trim() }), group) : '제목을 비울 수 없습니다.')} />
      <TextField label="설명" multiline value={sequence.description ?? ''} onCommit={(text, group) => edit((now) => (text.trim() ? { ...now, description: text } : without(now, 'description')), group)} />
      <fieldset>
        <legend className="mb-1 font-semibold">중요한 조건</legend>
        <div className="flex flex-wrap gap-x-4">
          {vocab.contexts
            .filter((item) => !item.deprecated || sequence.contexts.includes(item.key))
            .map((item) => (
              <label key={item.key} className="inline-flex min-h-7 cursor-pointer items-center gap-1.5" title={item.description}>
                <input
                  type="checkbox"
                  className="size-4 accent-fd-primary"
                  checked={sequence.contexts.includes(item.key)}
                  onChange={(event) => {
                    const on = event.target.checked;
                    edit((now) => ({ ...now, contexts: vocab.contexts.map((context) => context.key).filter((key) => (key === item.key ? on : now.contexts.includes(key))) }));
                  }}
                />
                {item.label}
              </label>
            ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">데이터</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="space-y-1">
            <span className="block text-xs font-medium">맞힐 값의 종류</span>
            <select
              className={input}
              value={profile.target.kind}
              onChange={(event) => {
                const kind = event.target.value;
                set((now) => ({ ...now, target: { ...(kind === 'binary' ? now.target : without(now.target, 'positiveRate')), kind } }));
              }}
            >
              {kinds.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {profile.target.kind === 'none' ? null : <TextField label="맞힐 변수 이름" value={profile.target.name ?? ''} onCommit={(text, group) => set((now) => ({ ...now, target: text.trim() ? { ...now.target, name: text.trim() } : without(now.target, 'name') }), group)} />}
          {profile.target.kind === 'binary' ? <NumberField label="맞힐 쪽의 비율(%)" value={profile.target.positiveRate} max={100} scale={100} integer={false} onCommit={(value, group) => set((now) => ({ ...now, target: value === undefined ? without(now.target, 'positiveRate') : { ...now.target, positiveRate: value } }), group)} /> : null}
          <NumberField label="행 수" value={profile.rows} onCommit={(value, group) => set((now) => (value === undefined ? without(now, 'rows') : { ...now, rows: value }), group)} />
          <NumberField label="결측 비율(%)" value={profile.missingRate} max={100} scale={100} integer={false} onCommit={(value, group) => set((now) => (value === undefined ? without(now, 'missingRate') : { ...now, missingRate: value }), group)} />
          {vocab.var_types.map((type) => (
            <NumberField key={type.key} label={`${type.label} 변수의 수`} value={profile.features[type.key] ?? 0} required onCommit={(value, group) => set((now) => ({ ...now, features: { ...now.features, [type.key]: value ?? 0 } }), group)} />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/* ---------------- 방법 고르기 ---------------- */

function SlotPicker({ step, slot, sequence, methods, state, data, edit }: { step: SequenceStep; slot: RoadmapSlot; sequence: Sequence; methods: ReadonlyMap<string, MethodInfo>; state: FitnessState | undefined; data: SequenceData; edit: Edit }) {
  const choice = step.choices[slot.id];
  const picked = choice?.options ?? [];
  const { min, max } = slotRange(slot);
  const available = methodsFor(slot, methods);
  const gone = [...new Set(picked.map((option) => option.method))].filter((id) => !available.some((method) => method.id === id));
  const full = picked.length >= max && slot.modes.some((mode) => mode !== 'single');
  const range = min === max ? `${min}개` : min === 0 ? `${max}개까지` : `${min}~${max}개`;
  const box = 'flex cursor-pointer items-start gap-2 py-1.5';
  return (
    <fieldset className="mt-2 rounded-lg bg-fd-muted/50 px-3 py-2.5 text-sm" data-slot={`${step.key}.${slot.id}`}>
      <legend className="float-left mb-0.5 w-full font-semibold">
        {slot.title} <span className={cn(muted, 'font-normal')}>{range}</span>
      </legend>
      <div className="clear-both">
        {slot.description ? <p className={muted}>{slot.description}</p> : null}
        {available.length + gone.length === 0 ? <p className={cn(bad, 'mt-1')}>고를 수 있는 방법을 아직 공개하지 않았습니다.</p> : null}
        {available.map((method) => {
          const on = picked.some((option) => option.method === method.id);
          const fit = fitnessOf(sequence, method, state);
          const why = fitnessReasons(fit, (group, key) => vocabName(data, group, key), (id) => data.families[id] ?? id);
          const grades = sequence.contexts.flatMap((key) => {
            const grade = { prefer: '권함', caution: '주의', avoid: '피함' }[String((method.data.contexts as Record<string, string> | undefined)?.[key])];
            return grade ? [`${vocabName(data, 'contexts', key)}: ${grade}`] : [];
          });
          const blocked = !on && (fit.badge === 'unfit' || full);
          return (
            <label key={method.id} className={cn(box, blocked && 'cursor-not-allowed')}>
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-fd-primary" checked={on} disabled={blocked} onChange={() => edit((now) => toggleMethod(now, step.key, slot, method.id))} />
              <span>
                {method.title}{' '}
                <span className={cn('text-xs font-medium', BADGE[fit.badge].className)}>
                  {BADGE[fit.badge].mark} {FITNESS_LABEL[fit.badge]}
                </span>
                {why.length || grades.length ? <span className={cn(muted, 'block')}>{[...why, ...grades].join(' · ')}</span> : null}
              </span>
            </label>
          );
        })}
        {gone.map((id) => (
          <label key={id} className={box}>
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-fd-primary" checked onChange={() => edit((now) => toggleMethod(now, step.key, slot, id))} />
            <span className={bad}>{methods.get(id)?.title ?? id} — 이제 이 자리에서 고를 수 없음</span>
          </label>
        ))}
        {full && available.length > max ? <p className={cn(muted, 'mt-1')}>{max}개까지 고릅니다. 다른 것을 고르려면 하나를 빼세요.</p> : null}
        {choice && picked.length > 1 && slot.modes.length > 1 ? (
          <div role="group" aria-label={`${slot.title}의 고르는 방식`} className="mt-2 flex flex-wrap gap-1.5">
            {[...slot.modes].sort((a, b) => Number(a === 'single') - Number(b === 'single')).map((mode) => (
              <button key={mode} type="button" className={cn(small, choice.mode === mode && 'border-fd-primary bg-fd-accent font-semibold')} aria-pressed={choice.mode === mode} onClick={() => edit((now) => setMode(now, step.key, slot.id, mode))}>
                {MODE_LABEL[mode]}
              </button>
            ))}
          </div>
        ) : null}
        {picked.map((option, index) => (
          <OptionCard
            key={index}
            option={option}
            index={index}
            step={step}
            slot={slot}
            method={methods.get(option.method)}
            sequence={sequence}
            data={data}
            repeated={picked.filter((other) => other.method === option.method).length > 1}
            canRepeat={slot.modes.includes('variants') && picked.length < max && choice?.mode !== 'set'}
            edit={edit}
          />
        ))}
      </div>
    </fieldset>
  );
}

function OptionCard({ option, index, step, slot, method, sequence, data, repeated, canRepeat, edit }: { option: SequenceOption; index: number; step: SequenceStep; slot: RoadmapSlot; method: MethodInfo | undefined; sequence: Sequence; data: SequenceData; repeated: boolean; canRepeat: boolean; edit: Edit }) {
  const params = paramsOf(method);
  const now = option.params ?? {};
  const title = method?.title ?? option.method;
  const url = data.methods.find((item) => item.id === option.method)?.url;
  const advice = adviceFor(params, sequence.contexts, now);
  const change = (name: string, value: ParamValue | undefined, group?: string) => edit((current) => setParam(current, step.key, slot.id, index, name, value), group);
  const note = Object.keys(now).length ? Object.entries(now).map(([name, value]) => `${name} = ${showParam(value)}`).join(', ') : '기본값 그대로';
  return (
    <div className="mt-2" data-option={`${option.method}.${index}`}>
      <Fold title={title} note={advice.length ? `${note} · 권하는 값 ${advice.length}` : note}>
        {params.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {params.map((param) => (
              <ParamField key={param.name} param={param} value={now[param.name]} onChange={(value, group) => change(param.name, value, group)} />
            ))}
          </div>
        ) : (
          <p className={muted}>고칠 파라미터가 없습니다.</p>
        )}
        {advice.length ? (
          <ul className="mt-3 list-none space-y-2 p-0">
            {advice.map((item) => (
              <li key={`${item.param.name}:${item.context}`} className="space-y-1">
                <p>
                  <strong>{vocabName(data, 'contexts', item.context)}</strong>: {item.reason}
                </p>
                {item.value === undefined ? null : (
                  <button type="button" className={small} onClick={() => change(item.param.name, item.value)}>
                    {item.param.label ?? item.param.name}에 {showParam(item.value)} 넣기
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {/* 고칠 값이 없으면 같은 것을 두 번 견주게 되므로 단추를 두지 않습니다. */}
          {canRepeat && params.length ? (
            <button type="button" className={small} onClick={() => edit((current) => duplicateOption(current, step.key, slot.id, index))}>
              <Plus className="size-3.5" aria-hidden="true" /> 다른 값으로 하나 더 견주기
            </button>
          ) : null}
          {repeated ? (
            <button type="button" className={small} onClick={() => edit((current) => removeOption(current, step.key, slot.id, index))}>
              이것 빼기
            </button>
          ) : null}
          {url ? (
            <Link href={url} className="text-xs underline underline-offset-4">
              {title} 설명 보기
            </Link>
          ) : null}
        </div>
      </Fold>
    </div>
  );
}

function ParamField({ param, value, onChange }: { param: MethodParam; value: ParamValue | undefined; onChange: (value: ParamValue | undefined, group?: string) => void }) {
  const label = param.label ?? param.name;
  const choices = param.type === 'bool' ? [true, false] : param.type === 'enum' ? (param.options ?? []) : null;
  if (choices)
    return (
      <label className="space-y-1">
        <span className="block text-xs font-medium">{label}</span>
        <select className={input} value={value === undefined ? '' : JSON.stringify(value)} onChange={(event) => onChange(event.target.value === '' ? undefined : (JSON.parse(event.target.value) as ParamValue))}>
          <option value="">기본값({showParam(param.default)})</option>
          {choices.map((option) => (
            <option key={JSON.stringify(option)} value={JSON.stringify(option)}>
              {showParam(option)}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <TextField
      label={`${label}(비우면 ${showParam(param.default)})`}
      value={value === undefined ? '' : String(value)}
      onCommit={(text, group) => {
        const parsed = paramFromText(param, text);
        if ('problem' in parsed) return parsed.problem;
        onChange(parsed.value, group);
      }}
    />
  );
}

/* ---------------- 견줄 조합과 실행할 차례 ---------------- */

function Summary({ sequence, methods, data, edit }: { sequence: Sequence; methods: ReadonlyMap<string, MethodInfo>; data: SequenceData; edit: Edit }) {
  const place = new Map(data.tasks.map((task) => [task.id, task]));
  const axes = comboAxes(sequence);
  const { strategy, seeds, combinations, primaryMetric } = sequence.comparison;
  const total = combinationCount(sequence);
  const possible = axes.reduce((n, axis) => n * axis.options.length, 1);
  const slotTitle = (task: string, slot: string) => place.get(task)?.slots.find((item) => item.id === slot)?.title ?? slot;
  const nameOf = (id: string) => methods.get(id)?.title ?? id;
  const optionName = (option: SequenceOption) => `${nameOf(option.method)}${option.params ? `(${Object.entries(option.params).map(([name, value]) => `${name}=${showParam(value)}`).join(', ')})` : ''}`;
  const metrics = [...methods.values()].filter((method) => method.data.role === 'metric' && method.status !== 'deprecated');
  const plan = executionPlan(sequence, data.tasks, methods);
  const parts: { title: string; hint: string; items: readonly PlanItem[] }[] = [
    { title: '먼저 한 번', hint: '데이터를 나누기 전에 합니다.', items: plan.before },
    { title: '조합마다', hint: '학습용 데이터에만 맞추고, 나눈 데이터마다 다시 합니다.', items: plan.pipeline },
    { title: '모델 뒤', hint: '학습을 마친 뒤에 합니다.', items: plan.after },
  ].filter((part) => part.items.length > 0);
  const toggle = (on: boolean) => cn(small, on && 'border-fd-primary bg-fd-accent font-semibold');
  return (
    <>
      <section className="space-y-3">
        <h2 className="text-base font-semibold">견줄 조합</h2>
        <p data-testid="sequence-count">
          <strong className="text-2xl">{total}</strong>번 실행{' '}
          <span className={muted}>
            조합 {total / Math.max(1, seeds.length)}개 × 시드 {seeds.length}개
          </span>
        </p>
        {total > COMBINATION_LIMITS.max ? (
          <p role="alert" className={bad}>
            {COMBINATION_LIMITS.max}번을 넘어 실행할 수 없습니다.
          </p>
        ) : total > COMBINATION_LIMITS.warn ? (
          <p className={muted}>{COMBINATION_LIMITS.warn}번을 넘으면 오래 걸립니다.</p>
        ) : null}
        {axes.length ? null : <p className={muted}>견줄 것이 없어 한 가지로만 합니다. 방법을 둘 이상 고르거나 값을 달리해 하나 더 견주면 조합이 늘어납니다.</p>}
        {possible > 1 ? (
          <div role="group" aria-label="견줄 조합" className="flex flex-wrap gap-1.5">
            <button type="button" className={toggle(strategy === 'full')} aria-pressed={strategy === 'full'} onClick={() => strategy !== 'full' && edit((now) => setStrategy(now, 'full'))}>
              모든 조합
            </button>
            <button type="button" className={toggle(strategy === 'selected')} aria-pressed={strategy === 'selected'} disabled={strategy !== 'selected' && possible > COMBO_LIST} onClick={() => strategy !== 'selected' && edit((now) => setStrategy(now, 'selected'))}>
              골라서 견주기
            </button>
          </div>
        ) : null}
        {strategy === 'selected' && possible <= COMBO_LIST ? (
          <div role="group" aria-label="고른 조합">
            {allCombos(sequence).map((combo) => {
              const on = (combinations ?? []).some((item) => sameCombo(item, combo));
              return (
                <label key={JSON.stringify(combo)} className="flex cursor-pointer items-start gap-2 py-1">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-fd-primary" checked={on} disabled={on && combinations?.length === 1} onChange={() => edit((now) => toggleCombo(now, combo))} />
                  <span>{axes.map((axis) => optionName(axis.options[combo[axis.ref]!]!)).join(' · ')}</span>
                </label>
              );
            })}
          </div>
        ) : null}
        <TextField
          label="시드"
          value={seeds.join(', ')}
          hint="무작위를 정하는 정수입니다. 쉼표로 여러 개를 적으면 그만큼 되풀이해 결과가 흔들리는지 봅니다."
          onCommit={(text, group) => {
            const parsed = parseSeeds(text);
            if ('problem' in parsed) return parsed.problem;
            edit((now) => setSeeds(now, parsed.seeds), group);
          }}
        />
        {metrics.length || primaryMetric ? (
          <label className="block space-y-1">
            <span className="block text-xs font-medium">순위를 정하는 지표</span>
            <select
              className={input}
              value={primaryMetric ?? ''}
              onChange={(event) => {
                const next = event.target.value;
                edit((now) => setMetric(now, next || null));
              }}
            >
              <option value="">정하지 않음</option>
              {primaryMetric && !metrics.some((method) => method.id === primaryMetric) ? <option value={primaryMetric}>{primaryMetric} (없는 방법)</option> : null}
              {metrics.map((method) => (
                <option key={method.id} value={method.id}>
                  {method.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </section>
      <section>
        <h2 className="text-base font-semibold">실행할 차례</h2>
        {parts.length === 0 ? <p className={cn(muted, 'mt-1')}>고른 방법이 아직 없습니다.</p> : null}
        {parts.map((part) => (
          <div key={part.title} className="mt-2">
            <h3 className="text-sm font-semibold">{part.title}</h3>
            <p className={muted}>{part.hint}</p>
            <ul className="mt-1 list-disc ps-5">
              {part.items.map((item) => (
                <li key={`${item.key}.${item.slot}.${item.moved}`}>
                  {slotTitle(item.task, item.slot)}: {item.methods.map(nameOf).join(item.mode === 'set' ? ' + ' : ', ')}
                  {item.moved ? <span className={cn(muted, 'block')}>데이터에서 값을 배우는 준비라 여기로 옮겨 학습할 때마다 다시 맞춥니다.</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {plan.manual.length ? <p className={cn(muted, 'mt-2')}>나머지 작업 {plan.manual.length}개는 사람이 합니다.</p> : null}
      </section>
    </>
  );
}
