'use client';
/**
 * 로드맵 작업자 모드의 편집 부품 (로드맵 편집기 정책안 24.3~24.5, 구축 5-4)
 *
 * 판단·최종 산출물 더하기와 고치기, 내 연결선 긋기, 파일로 내보내기·가져오기(판이 다르면 다시 얹기),
 * 내 편집 목록(숨긴 노드·엣지, 내 노드·연결선, 문제)을 창으로 보입니다.
 * 이 파일은 편집을 시작할 때 처음 불러옵니다(24.9의 8: 로드맵 화면을 처음 여는 속도를 그대로 둠).
 * 작업자 편집은 어떤 서버에도 보내지 않습니다. 파일은 브라우저가 내려받기만 하고, 가져오기는 고른 파일을 읽기만 합니다(24.5).
 */
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { parseRoadmapEditFile } from '@dsl/schema/roadmap-edit';
import { ROADMAP_EDITOR_VERSION, ROADMAP_EDIT_LIMITS, type RoadmapEditEdge, type RoadmapEditNode, type RoadmapEditOverlay } from '@dsl/schema/roadmap-edit-format';
import { EDGE_TYPE_LABEL, allowedEdgeTypes, connectReason, type EdgeGraphNode, type EdgeType } from '@dsl/validate/edges';
import { nextMyEdgeId, nextMyNodeId, type RoadmapEditBase } from '@dsl/validate/roadmap-edit';
import {
  checkRoadmapEdit,
  droppedKindLabel,
  newEditErrors,
  rebaseRoadmapEdit,
  roadmapEditFileName,
  serializeRoadmapEditFile,
  toRoadmapEditFile,
  type DroppedEditItem,
} from '@dsl/validate/roadmap-edit-check';
import type { RoadmapView, ViewNode } from '@/lib/roadmap-schema';

export type WorkerRequest =
  | { readonly kind: 'decision'; readonly parent?: string | null }
  | { readonly kind: 'deliverable' }
  | { readonly kind: 'node'; readonly id: string }
  | { readonly kind: 'edge'; readonly from?: string | null; readonly to?: string | null }
  | { readonly kind: 'export' }
  | { readonly kind: 'import' }
  | { readonly kind: 'items' };

export interface WorkerToolsProps {
  readonly request: WorkerRequest;
  readonly view: RoadmapView;
  readonly base: RoadmapEditBase;
  readonly edit: RoadmapEditOverlay;
  /** 편집 한 번(되돌리기 한 번). 바뀐 것이 없으면 false */
  readonly apply: (change: (prev: RoadmapEditOverlay) => RoadmapEditOverlay) => boolean;
  readonly onClose: () => void;
  /** 알림(토스트) */
  readonly notify: (message: string) => void;
  /** 만든 노드로 화면을 옮기고 고름 */
  readonly focusNode: (id: string) => void;
  /** 내 연결선의 화살표 모양 고치기(창을 닫고 캔버스의 패널을 엶). 좁은 화면에는 없음 */
  readonly openShape?: (id: string) => void;
  /** 다른 창으로 바꿈 */
  readonly open: (request: WorkerRequest) => void;
}

/* ------------------------------------------------------------------ */
/* 공통 창                                                              */
/* ------------------------------------------------------------------ */

function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      // showModal은 첫 단추(닫기)에 포커스를 두므로, 첫 입력 칸(data-autofocus)으로 옮깁니다.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`roadmap-dialog m-auto max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl border border-fd-border bg-fd-popover p-0 text-fd-popover-foreground shadow-2xl ${wide ? 'max-w-2xl' : 'max-w-md'}`}
    >
      <div className="flex items-center gap-2 border-b border-fd-border px-4 py-3">
        <h2 id={titleId} className="m-0 flex-1 text-base font-bold">
          {title}
        </h2>
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-sm text-fd-muted-foreground hover:bg-fd-accent" aria-label="창 닫기">
          닫기
        </button>
      </div>
      <div className="space-y-3 px-4 py-3 text-sm">{children}</div>
      <p className="border-t border-fd-border px-4 py-2 text-xs text-fd-muted-foreground">
        이 탭에서만 고칩니다. 원본 로드맵은 그대로이고, 고친 내용은 어디에도 보내지 않습니다. · 로드맵 편집기 {ROADMAP_EDITOR_VERSION}
      </p>
    </dialog>
  );
}

const field = 'w-full rounded-md border border-fd-border bg-fd-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-fd-primary';
const primary = 'inline-flex h-9 items-center rounded-md bg-fd-primary px-3 text-sm font-semibold text-fd-primary-foreground disabled:opacity-50';
const secondary = 'inline-flex h-9 items-center rounded-md border border-fd-border px-3 text-sm hover:bg-fd-accent';
const small = 'inline-flex h-7 items-center rounded-md border border-fd-border px-2 text-xs hover:bg-fd-accent';

function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-fd-muted-foreground">
        {label}
      </label>
      {children(id)}
      {hint && <p className="m-0 text-xs text-fd-muted-foreground">{hint}</p>}
    </div>
  );
}

function Errors({ items }: { items: readonly string[] }) {
  if (!items.length) return null;
  return (
    <ul role="alert" className="m-0 space-y-1 rounded-md border border-red-600/40 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
      {items.map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* 노드 이름                                                            */
/* ------------------------------------------------------------------ */

function useNames(view: RoadmapView, edit: RoadmapEditOverlay) {
  return useMemo(() => {
    const names = new Map<string, string>();
    for (const n of view.nodes) {
      if (n.type === 'phase') names.set(n.id, `단계: ${n.title}`);
      else if (n.type === 'task') names.set(n.id, `${n.order}. ${n.title}`);
      else if (n.type === 'decision') names.set(n.id, `판단: ${n.title}`);
      else names.set(n.id, `최종 산출물: ${n.title}`);
    }
    for (const n of edit.nodes) names.set(n.id, `${n.type === 'decision' ? '내 판단' : '내 산출물'}: ${n.title}`);
    return names;
  }, [view, edit]);
}

/** 고를 수 있는 노드(숨긴 정본 노드 빼고), 단계별로 묶음 */
function nodeGroups(view: RoadmapView, edit: RoadmapEditOverlay) {
  const hidden = new Set(edit.hidden.nodes);
  const phases = view.nodes.filter((n) => n.type === 'phase');
  const groups = phases.map((p) => ({
    id: p.id,
    title: p.title,
    ids: [
      p.id,
      ...view.nodes.filter((n) => (n.type === 'task' || n.type === 'decision') && n.parent === p.id && !hidden.has(n.id)).map((n) => n.id),
      ...edit.nodes.filter((n) => n.type === 'decision' && n.parent === p.id).map((n) => n.id),
    ],
  }));
  const deliverables = [...view.nodes.filter((n) => n.type === 'deliverable' && !hidden.has(n.id)).map((n) => n.id), ...edit.nodes.filter((n) => n.type === 'deliverable').map((n) => n.id)];
  if (deliverables.length) groups.push({ id: 'deliverables', title: '최종 산출물', ids: deliverables });
  return groups;
}

function graphOf(base: RoadmapEditBase, edit: RoadmapEditOverlay) {
  const nodes: EdgeGraphNode[] = [...base.nodes];
  for (const n of edit.nodes) nodes.push(n.type === 'decision' ? { id: n.id, type: 'decision', parent: n.parent } : { id: n.id, type: 'deliverable' });
  return { nodes, edges: [...base.edges, ...edit.edges] };
}

/** 조작을 해 보고 새 오류가 생기면 막습니다(19.4). 됐으면 null, 막혔으면 까닭 목록 */
function tryApply(props: WorkerToolsProps, next: (prev: RoadmapEditOverlay) => RoadmapEditOverlay): string[] | null {
  const after = next(props.edit);
  const errors = newEditErrors(props.base, props.edit, after);
  if (errors.length) return errors.map((e) => `[${e.rule}] ${e.message}`);
  props.apply(next);
  return null;
}

/* ------------------------------------------------------------------ */
/* 판단·최종 산출물                                                      */
/* ------------------------------------------------------------------ */

function NodeDialog(props: WorkerToolsProps & { readonly existing: RoadmapEditNode | null; readonly type: RoadmapEditNode['type']; readonly parent: string | null }) {
  const { view, edit, existing, type } = props;
  const phases = view.nodes.filter((n) => n.type === 'phase');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [parent, setParent] = useState(existing?.type === 'decision' ? existing.parent : (props.parent ?? phases[0]?.id ?? ''));
  const [errors, setErrors] = useState<string[]>([]);
  const kind = type === 'decision' ? '판단' : '최종 산출물';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setErrors(['제목을 적습니다.']);
    if (/[\r\n]/.test(t)) return setErrors(['제목은 한 줄로 적습니다.']);
    if (existing) {
      const nextNode: RoadmapEditNode =
        existing.type === 'decision'
          ? { ...existing, title: t, description: description.trim(), parent, ...(parent !== existing.parent ? { x: undefined, y: undefined } : {}) }
          : { ...existing, title: t, description: description.trim() };
      const clean = Object.fromEntries(Object.entries(nextNode).filter(([, v]) => v !== undefined)) as RoadmapEditNode;
      const blocked = tryApply(props, (prev) => ({ ...prev, nodes: prev.nodes.map((n) => (n.id === existing.id ? clean : n)) }));
      if (blocked) return setErrors(blocked);
      props.notify(`${kind} "${t}"을(를) 고쳤습니다.`);
      props.onClose();
      return;
    }
    const id = nextMyNodeId(props.base, edit, type);
    const node: RoadmapEditNode = type === 'decision' ? { id, type, parent, title: t, description: description.trim() } : { id, type, title: t, description: description.trim() };
    const blocked = tryApply(props, (prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
    if (blocked) return setErrors(blocked);
    props.notify(type === 'decision' ? `내 판단 "${t}"을(를) 더했습니다. 갈래 두 개를 이어 주세요(E 또는 "연결선 긋기").` : `내 산출물 "${t}"을(를) 더했습니다.`);
    props.onClose();
    props.focusNode(id);
  };

  const remove = () => {
    if (!existing) return;
    const edges = edit.edges.filter((e) => e.from === existing.id || e.to === existing.id).length;
    props.apply((prev) => ({ ...prev, nodes: prev.nodes.filter((n) => n.id !== existing.id), edges: prev.edges.filter((e) => e.from !== existing.id && e.to !== existing.id) }));
    props.notify(`"${existing.title}"을(를) 지웠습니다${edges ? `(닿은 내 연결선 ${edges}개도)` : ''}. 되돌리기(Ctrl+Z)로 되살립니다.`);
    props.onClose();
  };

  return (
    <Dialog title={existing ? `내 ${kind} 고치기` : `내 ${kind} 더하기`} onClose={props.onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        {type === 'decision' && (
          <Field label="단계(parent)">
            {(id) => (
              <select id={id} className={field} value={parent} onChange={(e) => setParent(e.target.value)}>
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="제목(title)" hint={type === 'decision' ? '물음으로 적습니다. 예: 분석 범위가 정해졌나?' : undefined}>
          {(id) => <input id={id} className={field} value={title} maxLength={ROADMAP_EDIT_LIMITS.title} onChange={(e) => setTitle(e.target.value)} data-autofocus required />}
        </Field>
        <Field label="설명(description)">
          {(id) => <textarea id={id} className={`${field} min-h-20`} value={description} maxLength={ROADMAP_EDIT_LIMITS.description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <Errors items={errors} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primary}>
            {existing ? '고치기' : `${kind} 더하기`}
          </button>
          {existing && (
            <button type="button" className={secondary} onClick={remove}>
              지우기
            </button>
          )}
          <button type="button" className={secondary} onClick={props.onClose}>
            취소
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 내 연결선                                                            */
/* ------------------------------------------------------------------ */

function EdgeDialog(props: WorkerToolsProps & { readonly from: string | null; readonly to: string | null }) {
  const { view, edit, base } = props;
  const names = useNames(view, edit);
  const groups = nodeGroups(view, edit);
  const [from, setFrom] = useState(props.from ?? '');
  const [to, setTo] = useState(props.to ?? '');
  const graph = graphOf(base, edit);
  const types = from && to ? allowedEdgeTypes(graph, from, to, base.orderOf) : [];
  const reason = from && to ? connectReason(graph, from, to, base.orderOf) : null;
  const [picked, setPicked] = useState<EdgeType | ''>('');
  const type: EdgeType | '' = picked && types.includes(picked) ? picked : (types[0] ?? '');
  const [label, setLabel] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  const select = (value: string, set: (v: string) => void, id: string, first: boolean) => (
    <select id={id} className={field} value={value} onChange={(e) => set(e.target.value)} data-autofocus={first ? '' : undefined}>
      <option value="">고르세요</option>
      {groups.map((g) => (
        <optgroup key={g.id} label={g.title}>
          {g.ids.map((nodeId) => (
            <option key={nodeId} value={nodeId}>
              {/* id를 앞에 두어 키보드로 id 앞글자를 쳐서 고를 수 있게 합니다(13.5: 제목과 id를 함께 보임). */}
              {nodeId} · {names.get(nodeId) ?? nodeId}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!from || !to) return setErrors(['출발과 도착을 고릅니다.']);
    if (!type) return setErrors([reason ?? '이을 수 있는 종류가 없습니다.']);
    const text = label.trim();
    if (type === 'branch' && !text) return setErrors(['판단 갈래에는 라벨(예·아니오 등)을 적습니다(E-5).']);
    const edge: RoadmapEditEdge = { id: nextMyEdgeId(base, edit), type, from, to, ...(text && type !== 'sequence' ? { label: text } : {}) };
    const blocked = tryApply(props, (prev) => ({ ...prev, edges: [...prev.edges, edge] }));
    if (blocked) return setErrors(blocked);
    props.notify(`내 연결선을 그었습니다: ${names.get(from) ?? from} → ${names.get(to) ?? to}. 선을 누르면 방향·꺾임·라벨 자리를 고칠 수 있습니다.`);
    props.onClose();
  };

  return (
    <Dialog title="내 연결선 긋기" onClose={props.onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="출발(from)">{(id) => select(from, setFrom, id, !props.from)}</Field>
        <Field label="도착(to)" hint="목록에서 노드 id의 앞글자를 치면 그 노드로 갑니다.">{(id) => select(to, setTo, id, Boolean(props.from) && !props.to)}</Field>
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium text-fd-muted-foreground">종류(type)</legend>
          {from && to && !types.length && <p className="m-0 text-sm text-red-700 dark:text-red-300">{reason}</p>}
          {!(from && to) && <p className="m-0 text-xs text-fd-muted-foreground">출발과 도착을 고르면 이을 수 있는 종류가 나옵니다(5.1 표).</p>}
          {types.map((t) => (
            <label key={t} className="flex items-center gap-2">
              <input type="radio" name="edge-type" value={t} checked={type === t} onChange={() => setPicked(t)} />
              {EDGE_TYPE_LABEL[t]}
            </label>
          ))}
        </fieldset>
        {type && type !== 'sequence' && (
          <Field label={type === 'branch' ? '라벨(label, 꼭 적음)' : '라벨(label, 되돌아가는 이유)'}>
            {(id) => <input id={id} className={field} value={label} maxLength={ROADMAP_EDIT_LIMITS.label} onChange={(e) => setLabel(e.target.value)} placeholder={type === 'branch' ? '예, 아니오' : '목표 조정'} />}
          </Field>
        )}
        <Errors items={errors} />
        <div className="flex gap-2">
          <button type="submit" className={primary} disabled={!type}>
            연결선 긋기
          </button>
          <button type="button" className={secondary} onClick={props.onClose}>
            취소
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 파일로 내보내기·가져오기(24.5)                                         */
/* ------------------------------------------------------------------ */

function counts(edit: RoadmapEditOverlay) {
  return [
    ['옮긴 노드', Object.keys(edit.positions).length],
    ['숨긴 노드', edit.hidden.nodes.length],
    ['숨긴 엣지', edit.hidden.edges.length],
    ['내 노드', edit.nodes.length],
    ['내 연결선', edit.edges.length],
  ] as const;
}

function Counts({ edit }: { edit: RoadmapEditOverlay }) {
  return (
    <ul className="m-0 flex flex-wrap gap-1.5 p-0">
      {counts(edit).map(([name, n]) => (
        <li key={name} className="list-none rounded-md bg-fd-muted px-2 py-0.5 text-xs">
          {name} {n}
        </li>
      ))}
    </ul>
  );
}

/** 파일을 내려받습니다. 네트워크로 보내지 않고 브라우저 안에서 Blob을 만들어 저장합니다. */
export function downloadText(name: string, text: string): boolean {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

function ExportDialog(props: WorkerToolsProps) {
  const { view, edit } = props;
  const name = roadmapEditFileName(new Date());
  const text = serializeRoadmapEditFile(toRoadmapEditFile(edit, { roadmap: view.id, roadmapVersion: view.version, editor: ROADMAP_EDITOR_VERSION }));
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <Dialog title="파일로 내보내기" onClose={props.onClose}>
      <p className="m-0">
        이 탭의 내 편집을 작업자 편집 파일(<code>{name}</code>)로 내려받습니다. 다른 브라우저의 로드맵 화면에서 &quot;파일 가져오기&quot;로 열면 같은 화면이 되고,
        관리자에게 전하면 편집기 웹앱의 &quot;작업자 편집 가져오기&quot;로 검토할 수 있습니다.
      </p>
      <Counts edit={edit} />
      <p className="m-0 text-xs text-fd-muted-foreground">정본 v{view.version} 기준. 되돌리기 기록은 담지 않습니다.</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primary}
          data-autofocus
          onClick={() => {
            if (downloadText(name, text)) {
              props.notify(`${name}을(를) 내려받았습니다.`);
              props.onClose();
            } else setCopied('이 환경에서는 파일로 저장할 수 없습니다. 복사를 이용하세요.');
          }}
        >
          파일 내려받기
        </button>
        <button
          type="button"
          className={secondary}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied('파일 내용을 복사했습니다.');
            } catch {
              setCopied('복사하지 못했습니다. 브라우저 권한을 확인하세요.');
            }
          }}
        >
          내용 복사
        </button>
      </div>
      {copied && (
        <p role="status" className="m-0 text-xs">
          {copied}
        </p>
      )}
    </Dialog>
  );
}

function DroppedList({ dropped }: { dropped: readonly DroppedEditItem[] }) {
  if (!dropped.length) return null;
  return (
    <div className="space-y-1">
      <p className="m-0 text-sm font-semibold">뺀 항목 {dropped.length}개</p>
      <ul className="m-0 max-h-48 space-y-1 overflow-y-auto rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs" aria-label="뺀 항목">
        {dropped.map((d) => (
          <li key={`${d.kind}:${d.id}`}>
            <b>{droppedKindLabel(d.kind)}</b> <code>{d.id}</code> — {d.reason}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ImportDialog(props: WorkerToolsProps) {
  const { view, base } = props;
  const [errors, setErrors] = useState<string[]>([]);
  const [ready, setReady] = useState<{ name: string; edit: RoadmapEditOverlay; dropped: DroppedEditItem[]; version: number; editor: string } | null>(null);
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  // 창이 열려 있는 동안 칸 밖에 놓은 파일을 브라우저가 열어 화면을 떠나지 않게 합니다.
  useEffect(() => {
    const stop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  const read = async (file: File | undefined) => {
    setErrors([]);
    setReady(null);
    if (!file) return;
    if (file.size > 1024 * 1024) return setErrors(['파일이 1MB를 넘습니다. 작업자 편집 파일이 맞는지 확인하세요.']);
    const parsed = parseRoadmapEditFile(await file.text());
    if (!parsed.ok) return setErrors(['작업자 편집 파일의 형식이 맞지 않아 가져오지 않습니다(24.5).', ...parsed.errors]);
    if (parsed.file.basedOn.roadmap !== view.id) return setErrors([`다른 로드맵("${parsed.file.basedOn.roadmap}")의 파일입니다.`]);
    const { edit, dropped } = rebaseRoadmapEdit(parsed.file, base);
    setReady({ name: file.name, edit, dropped, version: parsed.file.basedOn.roadmapVersion, editor: parsed.file.editor });
  };

  return (
    <Dialog title="파일 가져오기" onClose={props.onClose} wide>
      <p className="m-0">
        작업자 편집 파일(<code>*.dsl-roadmap-edit.json</code>)을 가져오면 이 탭의 내 편집을 그 내용으로 바꿉니다. 바꾼 뒤에도 되돌리기(Ctrl+Z)로 지금 편집으로 돌아옵니다.
      </p>
      <div
        data-testid="edit-drop"
        data-over={over ? '' : undefined}
        onDragEnter={(e) => {
          if (e.dataTransfer.types.includes('Files')) setOver(true);
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const files = e.dataTransfer.files;
          if (files.length > 1) {
            setReady(null);
            setErrors(['파일을 하나만 놓으세요.']);
            return;
          }
          void read(files[0]);
        }}
        className={`mt-3 flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center ${over ? 'border-fd-primary bg-fd-accent' : 'border-fd-muted-foreground/50 bg-fd-muted/40'}`}
      >
        <Upload className="size-6 text-fd-muted-foreground" aria-hidden />
        <p className="m-0">{over ? '여기에 놓으면 파일을 읽습니다.' : '파일을 여기로 끌어 놓거나, 아래 단추로 고르세요.'}</p>
        <button type="button" className={ready ? secondary : primary} data-autofocus aria-describedby={hintId} onClick={() => input.current?.click()}>
          {ready ? '다른 파일 고르기' : '파일 고르기'}
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="작업자 편집 파일"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            // 같은 파일을 고쳐서 다시 골라도 읽도록 비웁니다.
            e.target.value = '';
          }}
        />
        <p id={hintId} className="m-0 text-xs text-fd-muted-foreground">
          파일은 이 브라우저 안에서만 읽습니다.
        </p>
      </div>
      <Errors items={errors} />
      {ready && (
        <div className="space-y-2" role="status">
          <p className="m-0">
            <b>{ready.name}</b>: 정본 v{ready.version} 기준
            {ready.version !== view.version ? `이라 지금 정본 v${view.version}에 다시 얹었습니다` : ''}. 편집기 {ready.editor}
            {ready.editor !== ROADMAP_EDITOR_VERSION ? `(이 화면은 ${ROADMAP_EDITOR_VERSION})` : ''}.
          </p>
          <Counts edit={ready.edit} />
          <DroppedList dropped={ready.dropped} />
          <div className="flex gap-2">
            <button
              type="button"
              className={primary}
              onClick={() => {
                const changed = props.apply(() => ready.edit);
                props.notify(changed ? `파일을 가져왔습니다${ready.dropped.length ? `(뺀 항목 ${ready.dropped.length}개)` : ''}.` : '지금 편집과 같아 바꾼 것이 없습니다.');
                props.onClose();
              }}
            >
              가져와 바꾸기
            </button>
            <button type="button" className={secondary} onClick={props.onClose}>
              취소
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 내 편집 목록                                                          */
/* ------------------------------------------------------------------ */

function Section({ title, empty, children }: { title: string; empty: boolean; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h3 className="m-0 text-sm font-semibold">{title}</h3>
      {empty ? <p className="m-0 text-xs text-fd-muted-foreground">없습니다.</p> : <ul className="m-0 space-y-1 p-0">{children}</ul>}
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <li className="flex list-none flex-wrap items-center gap-1.5 text-xs">{children}</li>;
}

function ItemsDialog(props: WorkerToolsProps) {
  const { view, edit, base } = props;
  const names = useNames(view, edit);
  const issues = checkRoadmapEdit(base, edit);
  const hiddenEdges = new Set(edit.hidden.edges);
  const hiddenNodes = new Set(edit.hidden.nodes);
  const visibleEdges = view.edges.filter((e) => !hiddenEdges.has(e.id) && !hiddenNodes.has(e.source) && !hiddenNodes.has(e.target));
  const [edgeToHide, setEdgeToHide] = useState('');
  const edgeName = (from: string, to: string) => `${names.get(from) ?? from} → ${names.get(to) ?? to}`;
  const byId = new Map<string, ViewNode>(view.nodes.map((n) => [n.id, n]));

  return (
    <Dialog title="내 편집 목록" onClose={props.onClose} wide>
      <Counts edit={edit} />
      <Section title={`문제 ${issues.length}개`} empty={!issues.length}>
        {issues.map((i) => (
          <Row key={`${i.rule}|${i.target}|${i.message}`}>
            <span aria-hidden>▲</span>
            <span>
              [{i.rule}] <code>{i.target}</code> {i.message}
            </span>
          </Row>
        ))}
      </Section>
      <Section title="내 노드" empty={!edit.nodes.length}>
        {edit.nodes.map((n) => (
          <Row key={n.id}>
            <span className="min-w-0 flex-1 truncate">{names.get(n.id)}</span>
            <button type="button" className={small} onClick={() => props.focusNode(n.id)}>
              보기
            </button>
            <button type="button" className={small} onClick={() => props.open({ kind: 'node', id: n.id })}>
              고치기
            </button>
          </Row>
        ))}
      </Section>
      <Section title="내 연결선" empty={!edit.edges.length}>
        {edit.edges.map((e) => (
          <Row key={e.id}>
            <span className="min-w-0 flex-1 truncate">
              {EDGE_TYPE_LABEL[e.type]} {edgeName(e.from, e.to)}
              {e.label ? ` · ${e.label}` : ''}
            </span>
            {props.openShape && (
              <button type="button" className={small} onClick={() => props.openShape?.(e.id)} aria-label={`내 연결선 ${edgeName(e.from, e.to)} 모양 고치기`}>
                모양
              </button>
            )}
            <button
              type="button"
              className={small}
              onClick={() => {
                props.apply((prev) => ({ ...prev, edges: prev.edges.filter((x) => x.id !== e.id) }));
                props.notify('내 연결선을 지웠습니다.');
              }}
              aria-label={`내 연결선 ${edgeName(e.from, e.to)} 지우기`}
            >
              지우기
            </button>
          </Row>
        ))}
      </Section>
      <Section title="숨긴 노드" empty={!edit.hidden.nodes.length}>
        {edit.hidden.nodes.map((id) => (
          <Row key={id}>
            <span className="min-w-0 flex-1 truncate">{names.get(id) ?? id}</span>
            <button
              type="button"
              className={small}
              onClick={() => props.apply((prev) => ({ ...prev, hidden: { ...prev.hidden, nodes: prev.hidden.nodes.filter((x) => x !== id) } }))}
              aria-label={`${byId.get(id)?.title ?? id} 다시 보이기`}
            >
              보이기
            </button>
          </Row>
        ))}
      </Section>
      <Section title="숨긴 엣지" empty={!edit.hidden.edges.length}>
        {edit.hidden.edges.map((id) => {
          const e = view.edges.find((x) => x.id === id);
          return (
            <Row key={id}>
              <span className="min-w-0 flex-1 truncate">{e ? edgeName(e.source, e.target) : id}</span>
              <button
                type="button"
                className={small}
                onClick={() => props.apply((prev) => ({ ...prev, hidden: { ...prev.hidden, edges: prev.hidden.edges.filter((x) => x !== id) } }))}
                aria-label={`엣지 ${e ? edgeName(e.source, e.target) : id} 다시 보이기`}
              >
                보이기
              </button>
            </Row>
          );
        })}
      </Section>
      <section className="space-y-1">
        <h3 className="m-0 text-sm font-semibold">정본 엣지 숨기기</h3>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!edgeToHide) return;
            props.apply((prev) => ({ ...prev, hidden: { ...prev.hidden, edges: [...prev.hidden.edges, edgeToHide] } }));
            props.notify('엣지를 숨겼습니다. 되돌리기(Ctrl+Z)로 다시 보이게 할 수 있습니다.');
            setEdgeToHide('');
          }}
        >
          <Field label="숨길 엣지">
            {(id) => (
              <select id={id} className={field} value={edgeToHide} onChange={(e) => setEdgeToHide(e.target.value)}>
                <option value="">고르세요</option>
                {visibleEdges.map((e) => (
                  <option key={e.id} value={e.id}>
                    {edgeName(e.source, e.target)}
                    {e.label ? ` · ${e.label}` : ''}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <button type="submit" className={secondary} disabled={!edgeToHide}>
            숨기기
          </button>
        </form>
      </section>
      <Section title="옮긴 노드" empty={!Object.keys(edit.positions).length}>
        {Object.keys(edit.positions).map((id) => (
          <Row key={id}>
            <span className="min-w-0 flex-1 truncate">{names.get(id) ?? id}</span>
            <button
              type="button"
              className={small}
              onClick={() =>
                props.apply((prev) => {
                  const positions = { ...prev.positions };
                  delete positions[id];
                  return { ...prev, positions };
                })
              }
              aria-label={`${byId.get(id)?.title ?? id} 제자리로`}
            >
              제자리로
            </button>
          </Row>
        ))}
      </Section>
      <div className="flex flex-wrap gap-2 border-t border-fd-border pt-3">
        <button type="button" className={secondary} onClick={() => props.open({ kind: 'decision' })}>
          판단 더하기…
        </button>
        <button type="button" className={secondary} onClick={() => props.open({ kind: 'edge' })}>
          연결선 긋기…
        </button>
        <button type="button" className={secondary} onClick={() => props.open({ kind: 'export' })}>
          파일로 내보내기…
        </button>
        <button type="button" className={secondary} onClick={() => props.open({ kind: 'import' })}>
          파일 가져오기…
        </button>
      </div>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

export function WorkerTools(props: WorkerToolsProps) {
  const { request, edit } = props;
  switch (request.kind) {
    case 'decision':
      return <NodeDialog {...props} existing={null} type="decision" parent={request.parent ?? null} />;
    case 'deliverable':
      return <NodeDialog {...props} existing={null} type="deliverable" parent={null} />;
    case 'node': {
      const existing = edit.nodes.find((n) => n.id === request.id) ?? null;
      if (!existing) return null;
      return <NodeDialog key={existing.id} {...props} existing={existing} type={existing.type} parent={null} />;
    }
    case 'edge':
      return <EdgeDialog {...props} from={request.from ?? null} to={request.to ?? null} />;
    case 'export':
      return <ExportDialog {...props} />;
    case 'import':
      return <ImportDialog {...props} />;
    case 'items':
      return <ItemsDialog {...props} />;
  }
}

export default WorkerTools;
