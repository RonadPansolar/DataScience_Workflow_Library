'use client';
/**
 * 실험 시퀀스(로드맵 편집기 정책안 10.5, 24.3, 설계 초안 6.5, 구축 6-3): 내 시퀀스와 레시피의 목록, 만들기·가져오기·지우기.
 * `/sequences?open=<시퀀스 id>`이면 작성 화면을 엽니다. 시퀀스는 이 브라우저에만 저장하고 어디로도 보내지 않습니다.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import type { Recipe, Sequence } from '@dsl/schema/extension';
import { combinationCount, EXAMPLE_PROFILES, refreshSequence, type SequenceBody } from '@dsl/validate/sequence';
import type { SequenceData } from '@/lib/sequence-data';
import { checkSequence, downloadSequence, fromRecipe, fromScratch, readSequence } from '@/lib/sequence-file';
import { newSequenceId } from '@/lib/sequence-new';
import { deleteSequence, putSequence, useSequences, useStorageBlocked } from '@/lib/sequences';
import { bad, Dialog, FileDrop, input, Menu, muted, primary, secondary } from './parts';
import { dataNote, SequenceState } from './shared';
import { SequenceComposer } from './composer';

const timeText = (iso: string | undefined) => (iso ? new Date(iso).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const openUrl = (id: string) => `/sequences?open=${encodeURIComponent(id)}`;

/** 고른 방법을 한 줄로: "학습 알고리즘: 로지스틱 회귀" */
function picksNote(data: SequenceData, body: SequenceBody): string {
  const title = new Map(data.methods.map((method) => [method.id, method.title]));
  const slots = new Map(data.tasks.flatMap((task) => task.slots.map((slot) => [`${task.id}.${slot.id}`, slot.title] as const)));
  return body.steps
    .flatMap((step) => Object.entries(step.choices).map(([slot, choice]) => `${slots.get(`${step.task}.${slot}`) ?? slot}: ${choice.options.map((option) => title.get(option.method) ?? option.method).join(', ')}`))
    .join(' · ');
}

type Ask = { readonly kind: 'new' } | { readonly kind: 'import' } | { readonly kind: 'rename' | 'delete'; readonly sequence: Sequence };

export function SequenceApp({ data }: { data: SequenceData }) {
  const router = useRouter();
  const id = useSearchParams().get('open');
  const items = useSequences();
  const blocked = useStorageBlocked();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [notice, setNotice] = useState<{ text: string; at: number } | null>(null);
  const current = items.find((item) => item.id === id);
  const former = useMemo(() => new Map(Object.entries(data.former)), [data]);
  const say = useCallback((text: string) => setNotice({ text, at: Date.now() }), []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  // 예전 라이브러리에서 만든 시퀀스를 열면 지금 판에 맞춥니다(10.5). 바꿀 것이 없으면 저장하지 않습니다.
  useEffect(() => {
    if (!current) return;
    const { body, renamed } = refreshSequence(current, data.roadmap.version, former);
    if (body !== current) {
      putSequence(body);
      const timer = setTimeout(() => say(`로드맵 v${current.basedOn.roadmapVersion}에서 만든 시퀀스를 지금 판 v${data.roadmap.version}에 맞췄습니다${renamed.length ? `. 이름이 바뀐 방법 ${renamed.length}개도 새 이름으로 바꿨습니다` : ''}.`), 0);
      return () => clearTimeout(timer);
    }
  }, [current, data, former, say]);

  const add = (sequence: Sequence) => {
    putSequence(sequence);
    router.push(openUrl(sequence.id));
  };
  const copy = (sequence: Sequence) => {
    const at = new Date().toISOString();
    add({ ...sequence, id: newSequenceId(), title: `${sequence.title} 복사`, createdAt: at, updatedAt: at });
  };
  const save = (sequence: Sequence) => say(`${downloadSequence(sequence)} 파일을 내려받았습니다.`);
  const start = (recipe: Recipe) => add(fromRecipe(recipe, data));
  const menuOf = (sequence: Sequence) => [
    { label: '복제', of: sequence.title, onSelect: () => copy(sequence) },
    { label: '이름 바꾸기…', of: sequence.title, onSelect: () => setAsk({ kind: 'rename', sequence }) },
    { label: '파일로 내보내기', of: sequence.title, onSelect: () => save(sequence) },
    { label: '지우기…', of: sequence.title, danger: true, onSelect: () => setAsk({ kind: 'delete', sequence }) },
  ];

  return (
    <>
      {blocked ? (
        <p role="alert" className="mb-4 rounded-lg border border-amber-600/40 bg-amber-500/10 px-4 py-2.5 text-sm">
          이 브라우저에 저장할 수 없어 탭을 닫으면 시퀀스가 사라집니다. 남기려면 파일로 내보내세요.
        </p>
      ) : null}
      {current ? (
        <SequenceComposer key={current.id} sequence={current} data={data} menu={menuOf(current)} onExport={() => save(current)} say={say} />
      ) : (
        <div data-testid="sequence-list">
          <header className="flex flex-wrap items-end gap-x-3 gap-y-3">
            <div className="flex-1 basis-80">
              <h1 className="text-2xl font-bold tracking-tight md:text-3xl">실험 시퀀스</h1>
              <p className="mt-1 text-sm text-fd-muted-foreground">어떤 순서로, 어떤 방법을 견줄지 적은 내 실험 계획입니다. 이 브라우저에만 저장됩니다.</p>
            </div>
            <button type="button" className={secondary} onClick={() => setAsk({ kind: 'import' })}>
              <Upload className="size-4" aria-hidden="true" /> 파일 가져오기
            </button>
            <button type="button" className={secondary} onClick={() => setAsk({ kind: 'new' })}>
              <Plus className="size-4" aria-hidden="true" /> 빈 시퀀스 만들기
            </button>
          </header>
          {id ? (
            <p role="alert" className={`${bad} mt-4`}>
              이 브라우저에 그 시퀀스가 없습니다. 다른 기기에서 만들었다면 파일로 내보내 가져오세요.
            </p>
          ) : null}

          <h2 className="mb-3 mt-8 text-lg font-semibold">내 시퀀스</h2>
          {items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-fd-border px-4 py-5 text-sm text-fd-muted-foreground">아직 없습니다. 아래 레시피에서 &quot;이 레시피로 시작&quot;을 누르면 내 시퀀스가 하나 생깁니다.</p>
          ) : (
            <ul className="grid list-none gap-2 p-0">
              {items.map((sequence) => (
                <li key={sequence.id} data-sequence={sequence.id} className="flex items-start gap-3 rounded-lg border border-fd-border bg-fd-card px-4 py-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Link href={openUrl(sequence.id)} className="font-semibold underline underline-offset-4 hover:no-underline">
                        {sequence.title}
                      </Link>
                      <SequenceState body={sequence} findings={checkSequence(sequence, data)} data={data} />
                    </p>
                    <p className={`${muted}`}>
                      {dataNote(data, sequence)} · {combinationCount(sequence)}번 실행{sequence.updatedAt ? ` · ${timeText(sequence.updatedAt)}에 고침` : ''}
                    </p>
                  </div>
                  <Menu of={sequence.title} items={menuOf(sequence)} />
                </li>
              ))}
            </ul>
          )}

          <h2 className="mb-1 mt-8 text-lg font-semibold">레시피</h2>
          <p className="mb-3 text-sm text-fd-muted-foreground">라이브러리가 검사해 둔 견본입니다. 복제해서 내 실험을 시작합니다.</p>
          <ul className="grid list-none gap-3 p-0 md:grid-cols-2">
            {data.recipes.map((recipe) => (
              <li key={recipe.id} data-recipe={recipe.id} className="flex flex-col gap-2 rounded-lg border border-fd-border bg-fd-card px-4 py-3 text-sm">
                <h3 className="text-base font-semibold">{recipe.title}</h3>
                {recipe.description ? <p className="text-fd-muted-foreground">{recipe.description}</p> : null}
                <p className={`${muted}`}>
                  {dataNote(data, recipe)} · 작업 {recipe.steps.length}개 · {combinationCount(recipe)}번 실행
                  <br />
                  {picksNote(data, recipe)}
                </p>
                <div className="mt-auto pt-1">
                  <button type="button" className={primary} onClick={() => start(recipe)}>
                    이 레시피로 시작<span className="sr-only">: {recipe.title}</span>
                  </button>
                </div>
              </li>
            ))}
            {data.recipes.length === 0 ? <li className="text-sm text-fd-muted-foreground">아직 공개한 레시피가 없습니다.</li> : null}
          </ul>
        </div>
      )}

      {ask?.kind === 'new' ? <NewDialog data={data} onClose={() => setAsk(null)} onAdd={add} /> : null}
      {ask?.kind === 'import' ? <ImportDialog data={data} items={items} onClose={() => setAsk(null)} onAdd={add} /> : null}
      {ask?.kind === 'rename' ? <RenameDialog key={ask.sequence.id} sequence={ask.sequence} onClose={() => setAsk(null)} /> : null}
      {ask?.kind === 'delete' ? (
        <Dialog title="시퀀스 지우기" onClose={() => setAsk(null)}>
          <p>
            &quot;{ask.sequence.title}&quot; 시퀀스를 이 브라우저에서 지웁니다. 되돌릴 수 없으니, 남기려면 먼저 파일로 내보내세요.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" data-autofocus className={secondary} onClick={() => setAsk(null)}>
              취소
            </button>
            <button type="button" className={secondary} onClick={() => save(ask.sequence)}>
              파일로 내보내기
            </button>
            <button
              type="button"
              className="inline-flex h-9 cursor-pointer items-center rounded-md bg-red-700 px-3 text-sm font-semibold text-white hover:bg-red-800"
              onClick={() => {
                deleteSequence(ask.sequence.id);
                setAsk(null);
                say(`"${ask.sequence.title}" 시퀀스를 지웠습니다.`);
                if (id === ask.sequence.id) router.push('/sequences');
              }}
            >
              지우기
            </button>
          </div>
        </Dialog>
      ) : null}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-5 z-50 flex justify-center">
        {notice ? <p className="rounded-xl bg-fd-foreground px-4 py-2 text-sm text-fd-background shadow-lg">{notice.text}</p> : null}
      </div>
    </>
  );
}

function NewDialog({ data, onClose, onAdd }: { data: SequenceData; onClose: () => void; onAdd: (sequence: Sequence) => void }) {
  const [title, setTitle] = useState('');
  const [profile, setProfile] = useState(EXAMPLE_PROFILES[0]!.id);
  const id = useId();
  return (
    <Dialog title="빈 시퀀스 만들기" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) return;
          onClose();
          onAdd(fromScratch(title.trim(), EXAMPLE_PROFILES.find((item) => item.id === profile)!, data));
        }}
      >
        <div className="space-y-1">
          <label htmlFor={`${id}-title`} className="block text-xs font-medium">
            제목
          </label>
          <input id={`${id}-title`} data-autofocus className={input} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="예: 이탈 예측 실험 A" />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-profile`} className="block text-xs font-medium">
            내 데이터와 가까운 것
          </label>
          <select id={`${id}-profile`} className={input} value={profile} onChange={(event) => setProfile(event.target.value)}>
            {EXAMPLE_PROFILES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className={`${muted}`}>변수의 수와 결측은 만든 뒤에 고칩니다.</p>
        </div>
        <button type="submit" className={primary} disabled={!title.trim()}>
          만들기
        </button>
      </form>
    </Dialog>
  );
}

function RenameDialog({ sequence, onClose }: { sequence: Sequence; onClose: () => void }) {
  const [title, setTitle] = useState(sequence.title);
  const id = useId();
  return (
    <Dialog title="이름 바꾸기" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) return;
          putSequence({ ...sequence, title: title.trim(), updatedAt: new Date().toISOString() });
          onClose();
        }}
      >
        <div className="space-y-1">
          <label htmlFor={id} className="block text-xs font-medium">
            제목
          </label>
          <input id={id} data-autofocus className={input} value={title} onChange={(event) => setTitle(event.target.value)} />
        </div>
        <button type="submit" className={primary} disabled={!title.trim()}>
          바꾸기
        </button>
      </form>
    </Dialog>
  );
}

function ImportDialog({ data, items, onClose, onAdd }: { data: SequenceData; items: readonly Sequence[]; onClose: () => void; onAdd: (sequence: Sequence) => void }) {
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [twin, setTwin] = useState<Sequence | null>(null);
  const finish = (sequence: Sequence) => {
    onClose();
    onAdd(sequence);
  };
  const read = async (file: File) => {
    setTwin(null);
    if (file.size > 1024 * 1024) return setErrors(['파일이 1MB를 넘습니다. 시퀀스 파일이 맞는지 확인하세요.']);
    const result = readSequence(await file.text(), data);
    if ('errors' in result) return setErrors(result.errors);
    setErrors([]);
    if (items.some((item) => item.id === result.sequence.id)) setTwin(result.sequence);
    else finish(result.sequence);
  };
  return (
    <Dialog title="파일 가져오기" onClose={onClose}>
      <p>
        다른 브라우저나 동료가 내보낸 시퀀스 파일(<code>*.dsl-sequence.json</code>)을 내 시퀀스에 더합니다.
      </p>
      <FileDrop label="시퀀스 파일" onFile={(file) => void read(file)} />
      {errors.length ? (
        <ul role="alert" className={`${bad} list-none space-y-1 p-0`}>
          {errors.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
      {twin ? (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-600/40 bg-amber-500/10 px-3 py-2.5">
          <p>&quot;{twin.title}&quot; 시퀀스가 이미 있습니다. 지금 있는 것을 파일의 내용으로 바꿀까요?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => finish({ ...twin, id: newSequenceId() })}>
              따로 더하기
            </button>
            <button type="button" className={secondary} onClick={() => finish(twin)}>
              지금 것 바꾸기
            </button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
