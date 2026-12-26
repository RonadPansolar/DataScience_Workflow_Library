'use client';
import Link from 'next/link';
import { ArrowRight, BookOpen, Bug, Code2, EyeOff, ListChecks, Pencil, Spline, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useProgress } from '@/lib/progress';
import { LEVEL_LABEL, PHASE_INFO } from '@/lib/kb-schema';
import type { RoadmapView, ViewNode, ViewTaskNode } from '@/lib/roadmap-schema';
import type { RoadmapEditEdge } from '@dsl/schema/roadmap-edit-format';

/** 미리보기에서 쓰는 임시 편집 동작 (탭을 닫으면 사라짐, 원본 로드맵은 그대로) */
export interface PanelEditing {
  customEdges: readonly RoadmapEditEdge[];
  titleOf: (id: string) => string;
  /** 정본 노드 숨기기(단계 노드와 내 노드에는 없음) */
  onHide?: () => void;
  onConnect: () => void;
  onRemoveEdge: (id: string) => void;
  /** 내 연결선의 화살표 모양 고치기 */
  onShapeEdge?: (id: string) => void;
  /** 내 노드(my-…) 고치기·지우기(로드맵 편집기 정책안 24.3) */
  onEditMine?: () => void;
  onRemoveMine?: () => void;
}

function LinkList({ icon, title, items }: { icon: React.ReactNode; title: string; items: { id: string; title: string; url: string }[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="mb-1 flex items-center gap-1 text-xs font-medium text-fd-muted-foreground">
        {icon}
        {title}
      </div>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id}>
            <Link href={i.url} className="text-sm underline-offset-2 hover:underline">
              {i.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PreviewPanel({
  node,
  view,
  onClose,
  className,
  editing,
  methodCounts,
}: {
  node: ViewNode;
  view: RoadmapView;
  onClose: () => void;
  className?: string;
  editing?: PanelEditing;
  /** 작업 id → 고를 수 있는 공개 방법의 수 */
  methodCounts: Record<string, number>;
}) {
  const { isDone, toggle, completed } = useProgress();
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const phase = node.type === 'deliverable' ? 'de' : node.phase;
  const info = PHASE_INFO[phase];

  return (
    <aside
      data-phase={phase}
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-background/95 shadow-xl backdrop-blur',
        className,
      )}
      aria-label="선택한 항목 미리보기"
    >
      <div className="flex items-start gap-2 border-b border-fd-border border-t-4 border-t-[var(--phase)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-[var(--phase-ink)]">
            {info.title} · {info.en}
            {node.type === 'task' && ` · ${node.order}번째 작업`}
            {node.type === 'decision' && (editing?.onRemoveMine ? ' · 내 판단' : ' · 판단')}
            {node.type === 'deliverable' && (editing?.onRemoveMine ? ' · 내 산출물' : ' · 최종 산출물')}
          </div>
          <h2 className="mt-0.5 text-lg font-bold leading-snug">{node.title}</h2>
          {node.type === 'task' && <div className="text-xs text-fd-muted-foreground">{node.crispTask}</div>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-foreground"
          aria-label="미리보기 닫기"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-sm">
        <p className="leading-relaxed text-fd-muted-foreground">{node.description}</p>

        {node.type === 'task' && <TaskDetails node={node} methods={methodCounts[node.id] ?? 0} />}

        {node.type === 'decision' && (
          <div>
            <div className="mb-1 text-xs font-medium text-fd-muted-foreground">갈 수 있는 길</div>
            <ul className="space-y-1.5">
              {view.edges
                .filter((e) => e.source === node.id)
                .map((e) => {
                  const t = byId.get(e.target);
                  return (
                    <li key={e.id} className="flex items-center gap-2">
                      <span className="rounded bg-fd-muted px-1.5 py-0.5 text-xs font-semibold">{e.label}</span>
                      <ArrowRight className="size-3.5 text-fd-muted-foreground" aria-hidden />
                      <span>{t ? (t.type === 'phase' ? `${t.title} 단계로` : t.title) : e.target}</span>
                    </li>
                  );
                })}
            </ul>
          </div>
        )}

        {node.type === 'phase' && (
          <div>
            <div className="mb-1 text-xs font-medium text-fd-muted-foreground">
              이 단계의 작업 ({node.taskIds.filter((id) => completed.includes(id)).length}/{node.taskIds.length} 완료)
            </div>
            <ol className="space-y-1">
              {node.taskIds.map((id) => {
                const t = byId.get(id) as ViewTaskNode | undefined;
                if (!t) return null;
                return (
                  <li key={id} className="flex items-center gap-2">
                    <span className={cn('size-2 rounded-full', isDone(id) ? 'bg-[var(--done)]' : 'bg-fd-border')} />
                    <Link href={t.url ?? '#'} className="hover:underline">
                      {t.title}
                    </Link>
                    {t.status === 'draft' && <span className="text-xs text-fd-muted-foreground">작성 중</span>}
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {editing && (
          <div className="rounded-lg border border-dashed border-fd-border p-2.5">
            <div className="mb-2 text-xs font-medium text-fd-muted-foreground">이 탭에서만 고치기 (원본 로드맵은 그대로)</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={editing.onConnect} className="inline-flex h-8 items-center gap-1 rounded-md border border-fd-border px-2 text-xs hover:bg-fd-accent">
                <Spline className="size-3.5" aria-hidden />
                여기서 선 잇기
              </button>
              {editing.onHide && (
                <button type="button" onClick={editing.onHide} className="inline-flex h-8 items-center gap-1 rounded-md border border-fd-border px-2 text-xs hover:bg-fd-accent">
                  <EyeOff className="size-3.5" aria-hidden />
                  숨기기
                </button>
              )}
              {editing.onEditMine && (
                <button type="button" onClick={editing.onEditMine} className="inline-flex h-8 items-center gap-1 rounded-md border border-fd-border px-2 text-xs hover:bg-fd-accent">
                  <Pencil className="size-3.5" aria-hidden />
                  고치기
                </button>
              )}
              {editing.onRemoveMine && (
                <button type="button" onClick={editing.onRemoveMine} className="inline-flex h-8 items-center gap-1 rounded-md border border-fd-border px-2 text-xs text-red-700 hover:bg-red-500/10 dark:text-red-300">
                  <Trash2 className="size-3.5" aria-hidden />
                  지우기
                </button>
              )}
            </div>
            {editing.customEdges.length > 0 && (
              <ul className="mt-2 space-y-1">
                {editing.customEdges.map((e) => (
                  <li key={e.id} className="flex items-center gap-1.5 text-xs">
                    <span className="truncate">
                      내 연결: {editing.titleOf(e.from)} → {editing.titleOf(e.to)}
                      {e.label ? ` (${e.label})` : ''}
                    </span>
                    {editing.onShapeEdge && (
                      <button
                        type="button"
                        onClick={() => editing.onShapeEdge?.(e.id)}
                        className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-teal-700 hover:bg-teal-600/10 dark:text-teal-300"
                        aria-label={`내 연결선 ${editing.titleOf(e.from)}에서 ${editing.titleOf(e.to)} 모양 고치기`}
                      >
                        모양
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => editing.onRemoveEdge(e.id)}
                      className={cn('shrink-0 rounded px-1.5 py-0.5 text-red-600 hover:bg-red-500/10', !editing.onShapeEdge && 'ml-auto')}
                      aria-label={`내 연결선 ${editing.titleOf(e.from)}에서 ${editing.titleOf(e.to)} 지우기`}
                    >
                      지우기
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {(node.type === 'task' || node.type === 'phase') && node.url && (
        <div className="flex gap-2 border-t border-fd-border px-4 py-3">
          {node.type === 'task' && (
            <button
              type="button"
              onClick={() => toggle(node.id)}
              aria-pressed={isDone(node.id)}
              className={cn(
                'h-9 rounded-lg border px-3 text-sm font-medium',
                isDone(node.id)
                  ? 'border-[var(--done)] bg-[var(--done)]/10 text-[var(--done)]'
                  : 'border-fd-border hover:bg-fd-accent',
              )}
            >
              {isDone(node.id) ? '완료함' : '완료로 표시'}
            </button>
          )}
          <Link
            href={node.url}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-fd-primary px-3 text-sm font-semibold text-fd-primary-foreground hover:opacity-90"
          >
            {node.type === 'task' ? '작업 페이지 열기' : '단계 개요 열기'}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      )}
    </aside>
  );
}

function TaskDetails({ node, methods }: { node: ViewTaskNode; methods: number }) {
  return (
    <>
      <div className="flex flex-wrap gap-1.5 text-xs">
        {node.level && <span className="rounded-full bg-fd-muted px-2 py-0.5">{LEVEL_LABEL[node.level]}</span>}
        {node.status === 'draft' && <span className="rounded-full bg-fd-muted px-2 py-0.5">작성 중</span>}
        {node.optional && <span className="rounded-full bg-fd-muted px-2 py-0.5">선택 작업</span>}
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-fd-muted-foreground">산출물</div>
        <ul className="flex flex-wrap gap-1">
          {node.outputs.map((o) => (
            <li key={o} className="rounded-md border border-fd-border px-2 py-0.5 text-xs">
              {o}
            </li>
          ))}
        </ul>
      </div>
      {methods > 0 && node.url && (
        <Link href={`${node.url}#methods`} className="flex items-center gap-1.5 rounded-lg border border-fd-border px-3 py-2 font-medium hover:bg-fd-accent">
          <ListChecks className="size-4" aria-hidden />
          고를 수 있는 방법 {methods}개
          <ArrowRight className="ms-auto size-4" aria-hidden />
        </Link>
      )}
      <LinkList icon={<BookOpen className="size-3.5" />} title="관련 이론" items={node.theories} />
      <LinkList icon={<Code2 className="size-3.5" />} title="관련 코드" items={node.code} />
      {node.errorsTotal > 0 && (
        <div className="flex items-center gap-1.5 text-xs text-fd-muted-foreground">
          <Bug className="size-3.5" aria-hidden />
          에러 복기 {node.errorsTotal}건
          {node.errorsOpen > 0 ? ` (미해결 ${node.errorsOpen}건)` : ' (모두 해결)'}
        </div>
      )}
    </>
  );
}
