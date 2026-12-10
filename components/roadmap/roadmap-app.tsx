'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Background,
  BackgroundVariant,
  ControlButton,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type BuiltInEdge,
  type NodeMouseHandler,
  type OnNodeDrag,
  type ReactFlowInstance,
  type Viewport,
} from '@xyflow/react';
import { Download, List, Map as MapIcon, Maximize, MoreHorizontal, RotateCcw, Search, Upload, Copy, FileJson } from 'lucide-react';
import { cn } from '@/lib/cn';
import { isStorageAvailable, reconcile, useProgress, VIEWPORT_KEY, type SavedPosition } from '@/lib/progress';
import type { RoadmapView, ViewNode, ViewTaskNode } from '@/lib/roadmap-schema';
import { nodeTypes, type RoadmapFlowNode } from './nodes';
import { PreviewPanel } from './panel';
import { ListView } from './list-view';

/* ------------------------------------------------------------------ */
/* 도우미                                                               */
/* ------------------------------------------------------------------ */

const PHASE_HEX: Record<string, string> = {
  bu: '#0ea5e9',
  du: '#14b8a6',
  dp: '#f59e0b',
  mo: '#8b5cf6',
  ev: '#f43f5e',
  de: '#10b981',
};

function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function toFlowNodes(
  view: RoadmapView,
  saved: Record<string, SavedPosition>,
  draggable: boolean,
  highlighted: string | null,
): RoadmapFlowNode[] {
  return view.nodes.map((n) => {
    const parent = n.type === 'task' || n.type === 'decision' ? n.parent : undefined;
    const s = saved[n.id];
    const position = s && (s.p === undefined || s.p === (parent ?? '')) ? { x: s.x, y: s.y } : { x: n.x, y: n.y };
    return {
      id: n.id,
      type: n.type,
      position,
      data: { node: n, highlighted: highlighted === n.id },
      parentId: parent,
      extent: parent ? 'parent' : undefined,
      width: n.width,
      height: n.height,
      draggable,
      connectable: false,
      dragHandle: n.type === 'phase' ? '.phase-drag' : undefined,
      zIndex: n.type === 'phase' ? 0 : 1,
      ariaLabel: n.type === 'task' ? `${n.order}. ${n.title}` : n.title,
    } as RoadmapFlowNode;
  });
}

function toFlowEdges(view: RoadmapView): BuiltInEdge[] {
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  return view.edges.map((e): BuiltInEdge => {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    const straight =
      e.type === 'sequence' &&
      ((s?.type === 'phase' && t?.type === 'phase') || (s?.type !== 'phase' && t?.type !== 'phase' && t?.type !== 'deliverable'));
    const common = {
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      label: e.label,
      animated: e.type === 'feedback',
      className: e.type,
      focusable: false,
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: e.type === 'feedback' ? '#94a3b8' : '#64748b' },
      labelBgPadding: [4, 2] as [number, number],
      labelBgBorderRadius: 4,
      zIndex: e.type === 'feedback' ? 0 : 2,
    };
    return straight
      ? { ...common, type: 'straight' }
      : { ...common, type: 'smoothstep', pathOptions: { offset: e.offset ?? 20, borderRadius: 12 } };
  });
}

const noopSubscribe = () => () => {};

function readViewport(): Viewport | null {
  try {
    const raw = window.sessionStorage.getItem(VIEWPORT_KEY);
    return raw ? (JSON.parse(raw) as Viewport) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 작은 확인 상자 (브라우저 confirm 대신)                                */
/* ------------------------------------------------------------------ */

function ConfirmAction({ label, question, onConfirm, icon }: { label: string; question: string; onConfirm: () => void; icon: React.ReactNode }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="menu-item">
        {icon}
        {label}
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-lg bg-fd-muted/60 p-2 text-sm">
      <p className="m-0">{question}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white"
          onClick={() => {
            onConfirm();
            setAsking(false);
          }}
        >
          초기화
        </button>
        <button type="button" className="rounded-md border border-fd-border px-2.5 py-1 text-xs" onClick={() => setAsking(false)}>
          취소
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 로드맵                                                               */
/* ------------------------------------------------------------------ */

export function RoadmapApp({ view, sourceJson }: { view: RoadmapView; sourceJson: string }) {
  return (
    <ReactFlowProvider>
      <RoadmapCanvas view={view} sourceJson={sourceJson} />
    </ReactFlowProvider>
  );
}

function RoadmapCanvas({ view, sourceJson }: { view: RoadmapView; sourceJson: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const editMode = params.get('edit') === '1';
  const focusParam = params.get('focus');
  const { resolvedTheme } = useTheme();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const progress = useProgress();
  const { state, completed, setPositions, clearPositions, clearProgress, importState, exportJson } = progress;
  const { fitView, fitBounds, setViewport, getNodes, getNodesBounds } = useReactFlow<RoadmapFlowNode, BuiltInEdge>();

  // 되돌아가기(feedback) 선은 단계 상자 위로 지나가므로, 화면 맞춤 범위에 그 높이를 더합니다.
  const feedbackLane = useMemo(
    () => Math.max(0, ...view.edges.filter((e) => e.type === 'feedback').map((e) => e.offset ?? 0)) + 28,
    [view.edges],
  );
  const fitAll = useCallback(
    (duration = 0) => {
      const b = getNodesBounds(getNodes());
      void fitBounds({ x: b.x, y: b.y - feedbackLane, width: b.width, height: b.height + feedbackLane }, { padding: 0.04, duration });
    },
    [fitBounds, getNodes, getNodesBounds, feedbackLane],
  );

  const [mode, setMode] = useState<'map' | 'list'>('map');
  const [selected, setSelected] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // 저장소를 쓸 수 있는지 (사생활 보호 모드 등). 서버 렌더링 때는 쓸 수 있다고 가정합니다.
  const storageOk = useSyncExternalStore(noopSubscribe, isStorageAvailable, () => true);
  const fileRef = useRef<HTMLInputElement>(null);
  const initialized = useRef(false);

  const draggable = !isMobile;
  const nodeById = useMemo(() => new Map(view.nodes.map((n) => [n.id, n])), [view]);
  const edges = useMemo(() => toFlowEdges(view), [view]);
  const [nodes, setNodes, onNodesChange] = useNodesState<RoadmapFlowNode>(toFlowNodes(view, {}, draggable, null));

  // 로드맵 버전이 바뀌었으면 저장 내용 정리 (정책 표)
  useEffect(() => {
    reconcile(
      view.version,
      view.nodes.map((n) => ({ id: n.id, parent: n.type === 'task' || n.type === 'decision' ? n.parent : undefined })),
    );
  }, [view]);

  // 저장된 위치·강조·드래그 가능 여부를 노드에 반영
  useEffect(() => {
    setNodes(toFlowNodes(view, state.positions, draggable, highlighted));
  }, [view, state.positions, draggable, highlighted, setNodes]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  }, []);

  const focusNode = useCallback(
    (id: string, open = true) => {
      const n = nodeById.get(id);
      if (!n) return;
      if (mode === 'map') {
        fitView({ nodes: [{ id }], padding: 1.2, maxZoom: 1.15, duration: 450 });
      }
      setHighlighted(id);
      if (open) setSelected(id);
      window.setTimeout(() => setHighlighted((h) => (h === id ? null : h)), 2500);
    },
    [fitView, mode, nodeById],
  );

  const onInit = useCallback(
    (instance: ReactFlowInstance<RoadmapFlowNode, BuiltInEdge>) => {
      const first = !initialized.current;
      initialized.current = true;
      if (first && focusParam && nodeById.has(focusParam)) {
        window.requestAnimationFrame(() => {
          instance.fitView({ nodes: [{ id: focusParam }], padding: 1.2, maxZoom: 1.15 });
          setSelected(focusParam);
          setHighlighted(focusParam);
          window.setTimeout(() => setHighlighted(null), 2500);
        });
        return;
      }
      const vp = readViewport();
      if (vp) void instance.setViewport(vp);
      else if (window.matchMedia('(max-width: 767px)').matches) {
        // 좁은 화면: 전체를 한 번에 맞추면 글자가 너무 작아지므로 첫 단계부터 읽을 수 있는 크기로 보여 줍니다.
        const firstPhase = view.nodes.find((n) => n.type === 'phase');
        if (firstPhase) void instance.fitView({ nodes: [{ id: firstPhase.id }], padding: 0.06, maxZoom: 1.2 });
      } else fitAll();
    },
    [focusParam, nodeById, fitAll, view.nodes],
  );

  const onNodeClick: NodeMouseHandler<RoadmapFlowNode> = useCallback((_, node) => setSelected(node.id), []);
  const onNodeDoubleClick: NodeMouseHandler<RoadmapFlowNode> = useCallback(
    (_, node) => {
      const n = nodeById.get(node.id);
      if (n?.url) router.push(n.url);
    },
    [nodeById, router],
  );

  const onNodeDragStop: OnNodeDrag<RoadmapFlowNode> = useCallback(
    (_, __, dragged) => {
      const entries: Record<string, SavedPosition> = {};
      for (const n of dragged) {
        entries[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y), p: n.parentId ?? '' };
      }
      setPositions(entries, view.version);
    },
    [setPositions, view.version],
  );

  const onMoveEnd = useCallback((_: unknown, vp: Viewport) => {
    try {
      window.sessionStorage.setItem(VIEWPORT_KEY, JSON.stringify(vp));
    } catch {
      /* 저장할 수 없어도 동작에는 문제 없음 */
    }
  }, []);

  // 검색
  const tasks = useMemo(() => view.nodes.filter((n): n is ViewTaskNode => n.type === 'task'), [view]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    // 제목·별칭·산출물에서 먼저 찾고, 설명과 관련 이론·코드 제목에서 찾은 것은 뒤에 붙입니다.
    const direct = tasks.filter((t) => [t.title, t.crispTask, ...t.aliases, ...t.outputs].some((s) => s.toLowerCase().includes(q)));
    const related = tasks.filter(
      (t) =>
        !direct.includes(t) &&
        [t.description, ...t.theories.map((l) => l.title), ...t.code.map((l) => l.title)].some((s) => s.toLowerCase().includes(q)),
    );
    return [...direct, ...related].slice(0, 8);
  }, [query, tasks]);

  const total = view.taskCount;
  const done = completed.filter((id) => nodeById.get(id)?.type === 'task').length;
  const selectedNode: ViewNode | undefined = selected ? nodeById.get(selected) : undefined;

  // 편집 모드: 현재 배치를 crisp-dm.json 형식으로
  const exportLayout = useCallback(async () => {
    const src = JSON.parse(sourceJson) as { nodes: { id: string; x?: number; y?: number }[] };
    const current = new Map(getNodes().map((n) => [n.id, n.position]));
    for (const n of src.nodes) {
      const p = current.get(n.id);
      if (p) {
        n.x = Math.round(p.x / view.grid) * view.grid;
        n.y = Math.round(p.y / view.grid) * view.grid;
      }
    }
    const text = JSON.stringify(src, null, 2) + '\n';
    try {
      await navigator.clipboard.writeText(text);
      flash('현재 배치를 crisp-dm.json 형식으로 복사했습니다. version을 1 올리고 붙여 넣으세요.');
    } catch {
      flash('복사하지 못했습니다. 브라우저 권한을 확인하세요.');
    }
  }, [flash, getNodes, sourceJson, view.grid]);

  const copyProgress = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(exportJson());
      flash('진행 상황을 복사했습니다.');
    } catch {
      flash('복사하지 못했습니다.');
    }
  }, [exportJson, flash]);

  const downloadProgress = useCallback(() => {
    try {
      const blob = new Blob([exportJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'roadmap-progress.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      flash('이 환경에서는 파일로 저장할 수 없습니다. 복사를 이용하세요.');
    }
  }, [exportJson, flash]);

  return (
    <div className="flex flex-col gap-3">
      {/* 도구 막대 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-[220px] flex-1 items-center gap-3 rounded-xl border border-fd-border bg-fd-card px-3 py-2">
          <div className="text-sm">
            <span className="font-semibold">완료 {done}</span>
            <span className="text-fd-muted-foreground">/{total}</span>
          </div>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-fd-muted" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label="전체 진행률">
            <div className="h-full rounded-full bg-[var(--done)] transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
          </div>
          <span className="text-xs tabular-nums text-fd-muted-foreground">{Math.round((done / total) * 100)}%</span>
        </div>

        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fd-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results[0]) {
                focusNode(results[0].id);
                setQuery('');
              }
            }}
            placeholder="작업 찾기 (예: 결측, 품질)"
            aria-label="로드맵에서 작업 찾기"
            className="h-10 w-full rounded-xl border border-fd-border bg-fd-card pl-9 pr-3 text-base outline-none focus:ring-2 focus:ring-fd-primary sm:text-sm"
          />
          {results.length > 0 && (
            <ul className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-xl border border-fd-border bg-fd-popover shadow-lg" role="listbox">
              {results.map((r) => (
                <li key={r.id} data-phase={r.phase}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-fd-accent"
                    onClick={() => {
                      focusNode(r.id);
                      setQuery('');
                    }}
                  >
                    <span className="size-2 shrink-0 rounded-full bg-[var(--phase)]" />
                    <span className="font-medium">{r.title}</span>
                    <span className="truncate text-xs text-fd-muted-foreground">{r.crispTask}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode(mode === 'map' ? 'list' : 'map')}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-fd-border bg-fd-card px-3 text-sm font-medium hover:bg-fd-accent"
          >
            {mode === 'map' ? <List className="size-4" aria-hidden /> : <MapIcon className="size-4" aria-hidden />}
            {mode === 'map' ? '목록 보기' : '지도 보기'}
          </button>
          {editMode && (
            <button
              type="button"
              onClick={exportLayout}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-fd-primary px-3 text-sm font-semibold text-fd-primary-foreground"
            >
              <FileJson className="size-4" aria-hidden />
              JSON 내보내기
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-label="로드맵 설정"
              className="inline-flex size-10 items-center justify-center rounded-xl border border-fd-border bg-fd-card hover:bg-fd-accent"
            >
              <MoreHorizontal className="size-4" />
            </button>
            {menuOpen && (
              <div className="roadmap-menu absolute right-0 top-12 z-40 w-64 space-y-1 rounded-xl border border-fd-border bg-fd-popover p-2 shadow-xl">
                <ConfirmAction
                  label="내 배치 초기화"
                  question="옮긴 위치만 기본 배치로 되돌립니다. 진행 기록은 그대로입니다."
                  icon={<RotateCcw className="size-4" aria-hidden />}
                  onConfirm={() => {
                    clearPositions();
                    window.requestAnimationFrame(() => fitAll(300));
                    flash('배치를 기본값으로 되돌렸습니다.');
                  }}
                />
                <ConfirmAction
                  label="진행 초기화"
                  question="완료 체크를 모두 지웁니다. 배치는 그대로입니다."
                  icon={<RotateCcw className="size-4" aria-hidden />}
                  onConfirm={() => {
                    clearProgress();
                    flash('완료 체크를 모두 지웠습니다.');
                  }}
                />
                <hr className="my-1 border-fd-border" />
                <button type="button" className="menu-item" onClick={copyProgress}>
                  <Copy className="size-4" aria-hidden />
                  진행 상황 복사
                </button>
                <button type="button" className="menu-item" onClick={downloadProgress}>
                  <Download className="size-4" aria-hidden />
                  진행 상황 파일로 저장
                </button>
                <button type="button" className="menu-item" onClick={() => fileRef.current?.click()}>
                  <Upload className="size-4" aria-hidden />
                  진행 상황 가져오기
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const error = importState(await file.text());
                    flash(error ?? '진행 상황을 불러왔습니다.');
                    e.target.value = '';
                    setMenuOpen(false);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {!storageOk && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          이 브라우저에서는 진행 상황을 저장할 수 없습니다. 페이지를 닫으면 체크와 배치가 사라집니다.
        </p>
      )}

      {mode === 'map' ? (
        <div className="relative h-[calc(100dvh-13rem)] min-h-[520px] overflow-hidden rounded-2xl border border-fd-border">
          <ReactFlow<RoadmapFlowNode, BuiltInEdge>
            className="roadmap-flow"
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onInit={onInit}
            onNodeClick={onNodeClick}
            onNodeDoubleClick={onNodeDoubleClick}
            onNodeDragStop={onNodeDragStop}
            onPaneClick={() => {
              setSelected(null);
              setMenuOpen(false);
            }}
            onMoveEnd={onMoveEnd}
            nodesDraggable={draggable}
            nodesConnectable={false}
            elementsSelectable
            snapToGrid
            snapGrid={[view.grid, view.grid]}
            minZoom={0.2}
            maxZoom={1.75}
            zoomOnDoubleClick={false}
            colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
            proOptions={{ hideAttribution: false }}
          >
            <Background variant={BackgroundVariant.Dots} gap={view.grid} size={1} />
            <Controls showInteractive={false} showFitView={false} position="bottom-left" aria-label="확대·축소">
              <ControlButton onClick={() => fitAll(300)} title="전체 보기" aria-label="전체 보기">
                <Maximize className="!fill-none" strokeWidth={2.5} aria-hidden />
              </ControlButton>
            </Controls>
            {!isMobile && (
              <MiniMap
                pannable
                zoomable
                position="bottom-center"
                style={{ width: 150, height: 84 }}
                nodeColor={(n) => {
                  const v = (n.data as { node?: ViewNode }).node;
                  if (!v) return '#94a3b8';
                  const ph = v.type === 'deliverable' ? 'de' : v.phase;
                  return v.type === 'phase' ? `${PHASE_HEX[ph]}33` : PHASE_HEX[ph];
                }}
                nodeStrokeWidth={2}
                ariaLabel="로드맵 미니맵"
              />
            )}
          </ReactFlow>
          {selectedNode && (
            <PreviewPanel
              node={selectedNode}
              view={view}
              onClose={() => setSelected(null)}
              className={cn(
                'absolute z-20',
                isMobile ? 'inset-x-2 bottom-2 max-h-[60%]' : 'right-3 top-3 max-h-[calc(100%-1.5rem)] w-[340px]',
              )}
            />
          )}
          {editMode && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg bg-fd-primary px-2.5 py-1 text-xs font-semibold text-fd-primary-foreground">
              편집 모드 · 노드를 옮긴 뒤 JSON 내보내기
            </div>
          )}
        </div>
      ) : (
        <div className="relative">
          <ListView view={view} onSelect={(id) => setSelected(id)} />
          {selectedNode && (
            <PreviewPanel
              node={selectedNode}
              view={view}
              onClose={() => setSelected(null)}
              className="fixed inset-x-3 bottom-3 z-40 max-h-[70dvh] md:left-auto md:w-[380px]"
            />
          )}
        </div>
      )}

      {notice && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-fd-foreground px-4 py-2 text-sm text-fd-background shadow-lg">
          {notice}
        </div>
      )}

      <p className="text-xs text-fd-muted-foreground">
        {isMobile
          ? '작업을 누르면 미리보기가 열립니다. 옆으로 밀어 다음 단계를 보고, 두 손가락으로 확대합니다. 한눈에 보려면 "목록 보기"를 누르세요.'
          : '노드를 누르면 미리보기, 두 번 누르면 작업 페이지로 이동합니다. 단계 머리말을 끌면 단계 전체가, 작업 카드를 끌면 그 작업만 움직입니다(단계 상자 안에서만). 옮긴 위치와 완료 체크는 이 브라우저에만 저장됩니다.'}
      </p>
    </div>
  );
}
