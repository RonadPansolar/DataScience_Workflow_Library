'use client';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
// 앞 단계로 되돌아가는 판단 갈래를 상자 위로 그리는 엣지(정책안 5.2)
import { edgeTypes } from '@dsl/roadmap-ui';
import {
  Background,
  BackgroundVariant,
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  useReactFlowStoreApi,
  type BuiltInEdge,
  type EdgeMarker,
  type EdgeMouseHandler,
  type NodeMouseHandler,
  type OnNodeDrag,
  type FitBoundsOptions,
  type ReactFlowInstance,
  type Viewport,
} from '@xyflow/react';
import {
  Download,
  Eye,
  List,
  Map as MapIcon,
  Maximize,
  MoreHorizontal,
  Redo2,
  RotateCcw,
  Search,
  Spline,
  Trash2,
  Undo2,
  Upload,
  Copy,
  FileJson,
  Diamond,
  FileText,
  ListChecks,
  GitCompareArrows,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/cn';
import { isStorageAvailable, reconcile, useProgress, VIEWPORT_KEY } from '@/lib/progress';
import { isSessionStorageAvailable, useRoadmapSession, type RoadmapEdit } from '@/lib/roadmap-session';
import type { RoadmapView, ViewDecisionNode, ViewDeliverableNode, ViewEdge, ViewNode, ViewTaskNode } from '@/lib/roadmap-schema';
import { nodeTypes, PHASE_HEX, RoadmapUiProvider, toFlowEdge, toFlowNode, type RoadmapFlowNode } from '@dsl/roadmap-ui';
import { ROADMAP_EDITOR_VERSION, isMyId } from '@dsl/schema/roadmap-edit-format';
import { allowedEdgeTypes, connectReason, type EdgeGraphNode } from '@dsl/validate/edges';
import { routeMyEdges, type RouteNode } from '@dsl/validate/edge-route';
import { shapeOf, withShape } from '@dsl/validate/edge-shape';
import type { EdgeShape } from '@dsl/schema/edge-shape';
import { MY_NODE_SIZE, layoutRoadmapEdit, nextMyEdgeId, roadmapEditBaseFromView, type OverlayLayout, type RoadmapEditBase } from '@dsl/validate/roadmap-edit';
import type { RoadmapEditIssue } from '@dsl/validate/roadmap-edit-check';
import { PreviewPanel } from './panel';
import { ListView } from './list-view';
import type { WorkerRequest } from './worker-tools';

// 작업자 모드의 편집 부품(판단·연결선 창, 파일 내보내기·가져오기)은 편집을 시작할 때 처음 불러옵니다(정책안 24.9의 8).
const WorkerTools = dynamic(() => import('./worker-tools').then((m) => m.WorkerTools), { ssr: false });
// 화살표 모양 고치기(캔버스 손잡이와 패널)는 내 연결선을 고를 때 처음 불러옵니다.
const EdgeShapeHandles = dynamic(() => import('./edge-shape').then((m) => m.EdgeShapeHandles), { ssr: false });
const EdgeShapePanel = dynamic(() => import('./edge-shape').then((m) => m.EdgeShapePanel), { ssr: false });

/* ------------------------------------------------------------------ */
/* 도우미                                                               */
/* ------------------------------------------------------------------ */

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

/**
 * React Flow 12의 비율 padding(0.04 = 4%)을 13의 픽셀 padding으로 바꿉니다. 13은 단위 없는 숫자를 픽셀로 읽기 때문입니다.
 * 12와 같은 계산(각 면 floor((화면 − 화면 ÷ (1 + 비율)) ÷ 2))이라 화면 맞춤이 그대로입니다.
 */
function ratioPadding(ratio: number, size: { width: number; height: number }): NonNullable<FitBoundsOptions['padding']> {
  const px = (v: number) => `${Math.floor((v - v / (1 + ratio)) * 0.5)}px` as const;
  return { top: px(size.height), bottom: px(size.height), left: px(size.width), right: px(size.width) };
}

/**
 * 정본에 작업자 편집(옮기기·숨기기·내 노드)을 얹은 그릴 자리(정책안 24.4).
 * 내 편집이 없으면 정본 화면 데이터를 그대로 씁니다(동등 시험: 임시 편집이 없을 때의 화면이 전과 같음).
 */
interface Overlay {
  /** 작업자 노드(판단·최종 산출물)를 화면 노드 모양으로 */
  readonly mine: ViewNode[];
  readonly layout: OverlayLayout | null;
}

function overlayOf(view: RoadmapView, edit: RoadmapEdit): Overlay {
  if (edit.nodes.length === 0) return { mine: [], layout: null };
  const hidden = new Set(edit.hidden.nodes);
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const rects = view.nodes
    .filter((n) => !hidden.has(n.id))
    .map((n) => {
      const parent = n.type === 'task' || n.type === 'decision' ? n.parent : undefined;
      const s = edit.positions[n.id];
      const at = s && s.p === (parent ?? '') ? { x: s.x, y: s.y } : { x: n.x, y: n.y };
      return { id: n.id, type: n.type, parent, phase: n.type === 'phase' ? n.phase : undefined, ...at, width: n.width, height: n.height };
    });
  const layout = layoutRoadmapEdit(rects, edit);
  const mine: ViewNode[] = [];
  for (const n of edit.nodes) {
    const at = layout.positions.get(n.id) ?? { x: 0, y: 0 };
    if (n.type === 'decision') {
      const parent = byId.get(n.parent);
      if (!parent || parent.type !== 'phase') continue;
      const node: ViewDecisionNode = { type: 'decision', id: n.id, ...at, ...MY_NODE_SIZE.decision, title: n.title, description: n.description, parent: n.parent, phase: parent.phase, color: parent.color };
      mine.push(node);
    } else {
      const node: ViewDeliverableNode = { type: 'deliverable', id: n.id, ...at, ...MY_NODE_SIZE.deliverable, title: n.title, description: n.description };
      mine.push(node);
    }
  }
  return { mine, layout };
}

function toFlowNodes(
  view: RoadmapView,
  edit: RoadmapEdit,
  overlay: Overlay,
  draggable: boolean,
  highlighted: string | null,
): RoadmapFlowNode[] {
  const hidden = new Set(edit.hidden.nodes);
  const layout = overlay.layout;
  const canon = view.nodes.filter((n) => !hidden.has(n.id)).map((n) => {
    const parent = n.type === 'task' || n.type === 'decision' ? n.parent : undefined;
    const s = edit.positions[n.id];
    let position = s && s.p === (parent ?? '') ? { x: s.x, y: s.y } : undefined;
    // 작업자 판단이 단계 상자 밖으로 나가면 단계 상자를 늘리고 정본 최종 산출물을 그만큼 내립니다.
    if (!position && layout?.deliverableShift && n.type === 'deliverable') position = { x: n.x, y: n.y + layout.deliverableShift };
    const height = layout?.phaseHeight && n.type === 'phase' ? layout.phaseHeight : undefined;
    return toFlowNode(n, { position, draggable, highlighted: highlighted === n.id, ...(height ? { height } : {}) });
  });
  const mine = overlay.mine.map((n) => toFlowNode(n, { draggable, highlighted: highlighted === n.id, mine: true }));
  return [...canon, ...mine];
}

/** 사용자가 그은 임시 연결선 (탭을 닫으면 사라짐) */
const CUSTOM_EDGE_PREFIX = 'my-';

/** 내 연결선을 지금 그려진 자리(옮긴 노드, 내 노드, 늘어난 단계 상자)에 맞춰 화면 데이터로 바꿉니다. 정본과 같은 자동 방향을 씁니다. */
function myViewEdges(view: RoadmapView, edit: RoadmapEdit, overlay: Overlay): ViewEdge[] {
  if (edit.edges.length === 0) return [];
  const nodes = toFlowNodes(view, edit, overlay, false, null).map((n): RouteNode => ({
    id: n.id,
    type: n.data.node.type,
    parent: n.parentId,
    phase: n.data.node.type === 'deliverable' ? undefined : n.data.node.phase,
    x: n.position.x,
    y: n.position.y,
    width: n.width ?? n.data.node.width,
    height: n.height ?? n.data.node.height,
  }));
  const shown = new Set(nodes.map((n) => n.id));
  return routeMyEdges(nodes, edit.edges.filter((e) => shown.has(e.from) && shown.has(e.to)));
}

function toFlowEdges(view: RoadmapView, edit: RoadmapEdit, overlay: Overlay, mineEdges: readonly ViewEdge[], selectedEdge: string | null): BuiltInEdge[] {
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const hidden = new Set(edit.hidden.nodes);
  const hiddenEdges = new Set(edit.hidden.edges);
  const base = view.edges.filter((e) => !hidden.has(e.source) && !hidden.has(e.target) && !hiddenEdges.has(e.id)).map((e) => toFlowEdge(e, byId));
  const all = new Map([...view.nodes, ...overlay.mine].map((n) => [n.id, n]));
  const titleOf = (id: string) => all.get(id)?.title ?? id;
  const custom = mineEdges.map((e): BuiltInEdge => {
    const flow = toFlowEdge(e, all);
    return {
      ...flow,
      // 내 연결선은 늘 가로·세로로만 갑니다(노드를 옆으로 옮겨도 비스듬해지지 않게).
      ...(flow.type === 'straight' ? { type: 'smoothstep', pathOptions: { offset: 20, borderRadius: 12 } } : {}),
      animated: false,
      className: cn('custom', e.type === 'feedback' && 'feedback', selectedEdge === e.id && 'is-selected'),
      ariaLabel: `내 연결선, ${titleOf(e.source)} → ${titleOf(e.target)}${e.label ? `, ${e.label}` : ''}`,
      focusable: true,
      selectable: true,
      markerEnd: { ...(flow.markerEnd as EdgeMarker), color: '#0d9488' },
      zIndex: 3,
    } as BuiltInEdge;
  });
  return [...base, ...custom];
}

/** 미리보기 패널이 읽는 화면 데이터: 정본에 내 노드·연결선을 더하고 숨긴 것을 뺌. 내 편집이 없으면 정본 그대로 */
function mergedViewOf(view: RoadmapView, edit: RoadmapEdit, overlay: Overlay, mineEdges: readonly ViewEdge[]): RoadmapView {
  if (edit.nodes.length === 0 && edit.edges.length === 0 && edit.hidden.edges.length === 0) return view;
  const hiddenEdges = new Set(edit.hidden.edges);
  return { ...view, nodes: [...view.nodes, ...overlay.mine], edges: [...view.edges.filter((e) => !hiddenEdges.has(e.id)), ...mineEdges] };
}

/** 작업자 편집의 기준(정본)과 검사용 그래프 */
function graphOf(base: RoadmapEditBase, edit: RoadmapEdit) {
  const nodes: EdgeGraphNode[] = [...base.nodes];
  for (const n of edit.nodes) nodes.push(n.type === 'decision' ? { id: n.id, type: 'decision', parent: n.parent } : { id: n.id, type: 'deliverable' });
  return { nodes, edges: [...base.edges, ...edit.edges] };
}

/** 포커스가 있는 캔버스 노드의 id(키보드 조작, 17.2) */
function focusedNodeId(): string | null {
  const el = document.activeElement;
  const node = el instanceof HTMLElement ? el.closest<HTMLElement>('.roadmap-flow .react-flow__node') : null;
  return node?.dataset.id ?? null;
}

const noopSubscribe = () => () => {};
const EMPTY_OVERLAY: RoadmapEdit = { positions: {}, hidden: { nodes: [], edges: [] }, nodes: [], edges: [] };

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

export function RoadmapApp({ view, sourceJson, methodCounts }: { view: RoadmapView; sourceJson: string; methodCounts: Record<string, number> }) {
  return (
    <ReactFlowProvider>
      <RoadmapCanvas view={view} sourceJson={sourceJson} methodCounts={methodCounts} />
    </ReactFlowProvider>
  );
}

function RoadmapCanvas({ view, sourceJson, methodCounts }: { view: RoadmapView; sourceJson: string; methodCounts: Record<string, number> }) {
  const router = useRouter();
  const params = useSearchParams();
  const editMode = params.get('edit') === '1';
  const focusParam = params.get('focus');
  const isMobile = useMediaQuery('(max-width: 767px)');
  const progress = useProgress();
  const { completed, clearProgress, importState, exportJson } = progress;
  // 노드 부품(@dsl/roadmap-ui)의 완료 체크. 완료 목록이 바뀔 때만 새 값을 넘깁니다.
  const progressToggle = progress.toggle;
  const completion = useMemo(
    () => ({ completed, isDone: (id: string) => completed.includes(id), toggle: (id: string) => progressToggle(id) }),
    [completed, progressToggle],
  );
  // 임시 편집 (탭을 닫으면 사라지고 원본 로드맵은 바뀌지 않음)
  const session = useRoadmapSession(view.version);
  const { edit: storedEdit, apply, undo, redo, reset, canUndo, canRedo, isModified, stale, dropStale } = session;
  // 비교 보기(정본과 내 편집, 정책안 24.3): 정본만 그리고 고칠 수 없음. 내 편집은 그대로 남음
  const [compare, setCompare] = useState(false);
  const edit = compare ? EMPTY_OVERLAY : storedEdit;
  const editBase = useMemo(() => roadmapEditBaseFromView(view), [view]);
  const { fitView, fitBounds, setViewport, getNodes, getNodesBounds } = useReactFlow<RoadmapFlowNode, BuiltInEdge>();
  const { viewportStore } = useReactFlowStoreApi();
  const padding = useCallback((ratio: number) => ratioPadding(ratio, viewportStore.getState()), [viewportStore]);

  // 되돌아가기(feedback) 선은 단계 상자 위로 지나가므로, 화면 맞춤 범위에 그 높이를 더합니다.
  const feedbackLane = useMemo(
    () => Math.max(0, ...view.edges.filter((e) => e.type === 'feedback').map((e) => e.offset ?? 0)) + 28,
    [view.edges],
  );
  const fitAll = useCallback(
    (duration = 0) => {
      const b = getNodesBounds(getNodes());
      void fitBounds({ x: b.x, y: b.y - feedbackLane, width: b.width, height: b.height + feedbackLane }, { padding: padding(0.04), duration });
    },
    [fitBounds, getNodes, getNodesBounds, feedbackLane, padding],
  );

  const [mode, setMode] = useState<'map' | 'list'>('map');
  const [selected, setSelected] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  // 화살표 모양 고치기(정책안 16.9): 끄는 동안의 모양은 저장하지 않고 여기에만 둡니다. byKeyboard면 패널로 포커스를 옮깁니다.
  const [shapeDraft, setShapeDraft] = useState<{ readonly id: string; readonly shape: EdgeShape } | null>(null);
  const [shapeByKeyboard, setShapeByKeyboard] = useState(false);
  // 저장소를 쓸 수 있는지 (사생활 보호 모드 등). 서버 렌더링 때는 쓸 수 있다고 가정합니다.
  const storageOk = useSyncExternalStore(noopSubscribe, isStorageAvailable, () => true);
  const storageInTab = useSyncExternalStore(noopSubscribe, isSessionStorageAvailable, () => true);
  const fileRef = useRef<HTMLInputElement>(null);
  const initialized = useRef(false);

  // 작업자 편집 창(늦게 불러오는 부품, 정책안 24.9의 8). 처음 열 때 부품을 내려받습니다.
  const [tool, setTool] = useState<WorkerRequest | null>(null);
  const [toolKey, setToolKey] = useState(0);
  const openTool = useCallback((request: WorkerRequest) => {
    setMenuOpen(false);
    setToolKey((k) => k + 1);
    setTool(request);
  }, []);

  const draggable = !isMobile && !compare;
  const overlay = useMemo(() => overlayOf(view, edit), [view, edit]);
  const canonById = useMemo(() => new Map(view.nodes.map((n) => [n.id, n])), [view]);
  const nodeById = useMemo(() => new Map([...view.nodes, ...overlay.mine].map((n) => [n.id, n])), [view, overlay]);
  const shownEdit = useMemo(
    () => (shapeDraft ? { ...edit, edges: edit.edges.map((e) => (e.id === shapeDraft.id ? withShape(e, shapeDraft.shape) : e)) } : edit),
    [edit, shapeDraft],
  );
  const mineEdges = useMemo(() => myViewEdges(view, shownEdit, overlay), [view, shownEdit, overlay]);
  const mergedView = useMemo(() => mergedViewOf(view, edit, overlay, mineEdges), [view, edit, overlay, mineEdges]);
  const edges = useMemo(() => toFlowEdges(view, edit, overlay, mineEdges, selectedEdge), [view, edit, overlay, mineEdges, selectedEdge]);
  /** 고른 내 연결선: 저장된 것과 지금 그려진 것(끄는 동안의 모양까지) */
  const pickedEdge = selectedEdge ? edit.edges.find((e) => e.id === selectedEdge) : undefined;
  const pickedView = selectedEdge ? mineEdges.find((e) => e.id === selectedEdge) : undefined;
  const [nodes, setNodes, onNodesChange] = useNodesState<RoadmapFlowNode>(toFlowNodes(view, edit, overlay, draggable, null));
  // 문제 수(상태 띠). 검사 코드는 내 편집이 있을 때 늦게 불러옵니다(24.9의 8).
  const [checked, setChecked] = useState<{ readonly edit: RoadmapEdit; readonly issues: readonly RoadmapEditIssue[] } | null>(null);
  useEffect(() => {
    if (!isModified) return;
    let cancelled = false;
    void import('@dsl/validate/roadmap-edit-check').then((m) => {
      if (!cancelled) setChecked({ edit: storedEdit, issues: m.checkRoadmapEdit(editBase, storedEdit) });
    });
    return () => {
      cancelled = true;
    };
  }, [isModified, editBase, storedEdit]);
  const issues = checked?.edit === storedEdit ? checked.issues : null;

  // 로드맵 버전이 바뀌었으면 저장 내용 정리 (정책 표)
  useEffect(() => {
    reconcile(
      view.version,
      view.nodes.map((n) => ({ id: n.id, parent: n.type === 'task' || n.type === 'decision' ? n.parent : undefined })),
    );
  }, [view]);

  // 임시 편집(위치·숨김)·강조·드래그 가능 여부를 노드에 반영
  useEffect(() => {
    setNodes(toFlowNodes(view, edit, overlay, draggable, highlighted));
  }, [view, edit, overlay, draggable, highlighted, setNodes]);

  const flash = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  }, []);

  /* ---------------- 임시 편집: 숨기기, 연결선, 되돌리기 ---------------- */

  const hideNode = useCallback(
    (id: string) => {
      apply((prev) => ({ ...prev, hidden: { ...prev.hidden, nodes: prev.hidden.nodes.includes(id) ? prev.hidden.nodes : [...prev.hidden.nodes, id] } }));
      setSelected((s) => (s === id ? null : s));
      flash('숨겼습니다. 되돌리기(Ctrl+Z)로 다시 보이게 할 수 있습니다.');
    },
    [apply, flash],
  );

  const showAll = useCallback(() => {
    apply((prev) => ({ ...prev, hidden: { nodes: [], edges: [] } }));
  }, [apply]);

  /**
   * 내 연결선 잇기(정책안 24.3: 5.1 규칙). 이을 수 있는 종류가 하나이고 라벨이 필요 없으면 바로 잇고,
   * 판단 갈래(라벨이 필요)이거나 종류가 여럿이면 연결선 창을 엽니다(9-1과 같은 규칙). 못 이으면 까닭을 알립니다(19.4).
   */
  const addEdge = useCallback(
    (from: string, to: string) => {
      if (from === to) return;
      const graph = graphOf(editBase, storedEdit);
      const types = allowedEdgeTypes(graph, from, to, editBase.orderOf);
      if (types.length === 0) {
        flash(connectReason(graph, from, to, editBase.orderOf) ?? '이을 수 없습니다.');
        return;
      }
      if (types.length > 1 || types[0] === 'branch') {
        openTool({ kind: 'edge', from, to });
        return;
      }
      const type = types[0]!;
      apply((prev) => ({ ...prev, edges: [...prev.edges, { id: nextMyEdgeId(editBase, prev), type, from, to }] }));
      flash('내 연결선을 그었습니다. 선을 누르면 방향·꺾임·라벨 자리를 고칠 수 있습니다.');
    },
    [apply, editBase, flash, openTool, storedEdit],
  );

  const removeEdge = useCallback(
    (id: string) => {
      apply((prev) => ({ ...prev, edges: prev.edges.filter((e) => e.id !== id) }));
      setSelectedEdge((s) => (s === id ? null : s));
    },
    [apply],
  );

  /** 화살표 모양 고치기를 엽니다(선을 누르거나, 목록·미리보기의 "모양" 단추, 선에 포커스를 두고 Enter). */
  const openShape = useCallback((id: string, byKeyboard = false) => {
    setSelected(null);
    setConnectFrom(null);
    setShapeDraft(null);
    setShapeByKeyboard(byKeyboard);
    setSelectedEdge(id);
  }, []);

  const commitShape = useCallback(
    (id: string, shape: EdgeShape) => {
      setShapeDraft(null);
      apply((prev) => ({ ...prev, edges: prev.edges.map((e) => (e.id === id ? withShape(e, shape) : e)) }));
    },
    [apply],
  );

  /** 내 노드 지우기(닿은 내 연결선도 함께). 정본 노드는 숨기기만 합니다(24.3). */
  const removeMyNode = useCallback(
    (id: string) => {
      apply((prev) => ({ ...prev, nodes: prev.nodes.filter((n) => n.id !== id), edges: prev.edges.filter((e) => e.from !== id && e.to !== id) }));
      setSelected((s) => (s === id ? null : s));
      flash('내 노드를 지웠습니다. 되돌리기(Ctrl+Z)로 되살립니다.');
    },
    [apply, flash],
  );

  const doUndo = useCallback(() => {
    if (undo()) flash('되돌렸습니다.');
  }, [undo, flash]);
  const doRedo = useCallback(() => {
    if (redo()) flash('다시 실행했습니다.');
  }, [redo, flash]);
  const doReset = useCallback(() => {
    if (reset()) {
      setConnectFrom(null);
      setSelectedEdge(null);
      window.requestAnimationFrame(() => fitAll(300));
      flash('기본 로드맵으로 초기화했습니다. 되돌리기로 복구할 수 있습니다.');
    }
  }, [reset, flash, fitAll]);

  /** 판이 바뀌어 초기화될 옛 임시 편집을 파일로 내보냅니다(24.5). 정본 판은 옛 판으로 적습니다. */
  const exportStale = useCallback(async () => {
    if (!stale) return;
    const { roadmapEditFileName, serializeRoadmapEditFile, toRoadmapEditFile } = await import('@dsl/validate/roadmap-edit-check');
    const name = roadmapEditFileName(new Date());
    const text = serializeRoadmapEditFile(toRoadmapEditFile(stale.edit, { roadmap: view.id, roadmapVersion: stale.roadmapVersion, editor: ROADMAP_EDITOR_VERSION }));
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      flash(`${name}을(를) 내려받았습니다. "파일 가져오기"로 새 판에 다시 얹을 수 있습니다.`);
    } catch {
      flash('이 환경에서는 파일로 저장할 수 없습니다.');
    }
    dropStale();
  }, [stale, view.id, flash, dropStale]);

  // 단축키(정책안 24.3: 관리자 모드와 같은 키). Ctrl/⌘+Z 되돌리기, Ctrl/⌘+Shift+Z·Ctrl/⌘+Y 다시 하기, Esc 잇기 취소·고르기 풀기,
  // Delete 고른 내 연결선·내 노드 지우기(정본 노드는 숨기기), Ctrl/⌘+S 파일로 내보내기 창.
  // 한 글자 키(D 판단, R 최종 산출물, E 연결선)와 F2(내 노드 고치기), Enter(미리보기)는 캔버스에 포커스가 있을 때만(WCAG 2.1.4, 17.4).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tool || e.isComposing || e.keyCode === 229) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (target?.closest('dialog')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && (e.code === 'KeyZ' || key === 'z')) {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else doUndo();
      } else if (mod && (e.code === 'KeyY' || key === 'y')) {
        e.preventDefault();
        doRedo();
      } else if (mod && (e.code === 'KeyS' || key === 's')) {
        if (mode !== 'map') return;
        e.preventDefault();
        openTool({ kind: 'export' });
      } else if (e.key === 'Escape') {
        setConnectFrom(null);
        setSelectedEdge(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.repeat && !mod && mode === 'map' && !compare) {
        if (selectedEdge) {
          e.preventDefault();
          removeEdge(selectedEdge);
          return;
        }
        const id = focusedNodeId() ?? selected;
        const node = id ? nodeById.get(id) : undefined;
        if (!id || !node || node.type === 'phase') return;
        e.preventDefault();
        if (isMyId(id)) removeMyNode(id);
        else hideNode(id);
      } else if (!mod && !e.altKey && !e.repeat && mode === 'map' && !compare && target?.closest('.roadmap-flow')) {
        const focused = focusedNodeId();
        const edgeId = target.closest<HTMLElement>('.react-flow__edge.custom')?.dataset.id;
        if (edgeId && (e.code === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          openShape(edgeId, true);
          return;
        }
        const phaseOf = (id: string | null) => {
          const n = id ? nodeById.get(id) : undefined;
          return !n ? null : n.type === 'phase' ? n.id : n.type === 'task' || n.type === 'decision' ? n.parent : null;
        };
        if (e.code === 'Enter' && focused) {
          e.preventDefault();
          setSelectedEdge(null);
          setSelected(focused);
        } else if (e.code === 'F2' && focused && isMyId(focused)) {
          e.preventDefault();
          openTool({ kind: 'node', id: focused });
        } else if (isMobile) {
          return;
        } else if (e.code === 'KeyD' && !e.shiftKey) {
          e.preventDefault();
          openTool({ kind: 'decision', parent: phaseOf(focused ?? selected) });
        } else if (e.code === 'KeyR' && !e.shiftKey) {
          e.preventDefault();
          openTool({ kind: 'deliverable' });
        } else if (e.code === 'KeyE' && !e.shiftKey) {
          e.preventDefault();
          openTool({ kind: 'edge', from: focused ?? selected });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doUndo, doRedo, removeEdge, removeMyNode, hideNode, openTool, openShape, selectedEdge, selected, nodeById, tool, mode, compare, isMobile]);

  const focusNode = useCallback(
    (id: string, open = true) => {
      const n = nodeById.get(id);
      if (!n) return;
      if (mode === 'map') {
        fitView({ nodes: [{ id }], padding: padding(1.2), maxZoom: 1.15, duration: 450 });
      }
      setHighlighted(id);
      if (open) setSelected(id);
      window.setTimeout(() => setHighlighted((h) => (h === id ? null : h)), 2500);
    },
    [fitView, mode, nodeById, padding],
  );

  const onInit = useCallback(
    (instance: ReactFlowInstance<RoadmapFlowNode, BuiltInEdge>) => {
      const first = !initialized.current;
      initialized.current = true;
      if (first && focusParam && nodeById.has(focusParam)) {
        window.requestAnimationFrame(() => {
          instance.fitView({ nodes: [{ id: focusParam }], padding: padding(1.2), maxZoom: 1.15 });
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
        if (firstPhase) void instance.fitView({ nodes: [{ id: firstPhase.id }], padding: padding(0.06), maxZoom: 1.2 });
      } else fitAll();
    },
    [focusParam, nodeById, fitAll, view.nodes, padding],
  );

  const onNodeClick: NodeMouseHandler<RoadmapFlowNode> = useCallback(
    (_, node) => {
      if (connectFrom) {
        if (node.id !== connectFrom) addEdge(connectFrom, node.id);
        setConnectFrom(null);
        return;
      }
      setSelectedEdge(null);
      setSelected(node.id);
    },
    [connectFrom, addEdge],
  );

  const onEdgeClick: EdgeMouseHandler<BuiltInEdge> = useCallback(
    (_, edge) => {
      if (edge.id.startsWith(CUSTOM_EDGE_PREFIX)) openShape(edge.id);
    },
    [openShape],
  );
  const onNodeDoubleClick: NodeMouseHandler<RoadmapFlowNode> = useCallback(
    (_, node) => {
      const n = nodeById.get(node.id);
      if (n?.url) router.push(n.url);
    },
    [nodeById, router],
  );

  const onNodeDragStop: OnNodeDrag<RoadmapFlowNode> = useCallback(
    (_, __, dragged) => {
      apply((prev) => {
        const positions = { ...prev.positions };
        const moved = new Map<string, { x: number; y: number }>();
        for (const n of dragged) {
          const x = Math.round(n.position.x);
          const y = Math.round(n.position.y);
          // 내 노드는 노드의 좌표를 고칩니다(24.4). 정본 노드는 옮긴 자리(positions)에 적습니다.
          if (isMyId(n.id)) {
            moved.set(n.id, { x, y });
            continue;
          }
          const base = canonById.get(n.id);
          // 기본 위치로 돌아왔으면 기록에서 뺍니다.
          if (base && base.x === x && base.y === y) delete positions[n.id];
          else positions[n.id] = { x, y, p: n.parentId ?? '' };
        }
        const nodes = moved.size ? prev.nodes.map((n) => (moved.has(n.id) ? { ...n, ...moved.get(n.id)! } : n)) : prev.nodes;
        return { ...prev, positions, nodes };
      });
    },
    [apply, canonById],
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
  const phaseIdOf = (id: string): string | null => {
    const n = nodeById.get(id);
    return !n ? null : n.type === 'phase' ? n.id : n.type === 'task' || n.type === 'decision' ? n.parent : null;
  };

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
          {mode === 'map' && (
            <div className="flex items-center overflow-hidden rounded-xl border border-fd-border bg-fd-card" role="group" aria-label="로드맵 임시 편집">
              <button
                type="button"
                onClick={doUndo}
                disabled={!canUndo}
                title="되돌리기 (Ctrl+Z)"
                aria-label="되돌리기"
                className="roadmap-tool"
              >
                <Undo2 className="size-4" aria-hidden />
                <span className="hidden lg:inline">되돌리기</span>
              </button>
              <button
                type="button"
                onClick={doRedo}
                disabled={!canRedo}
                title="다시 실행 (Ctrl+Shift+Z)"
                aria-label="다시 실행"
                className="roadmap-tool border-l border-fd-border"
              >
                <Redo2 className="size-4" aria-hidden />
                <span className="hidden lg:inline">다시 실행</span>
              </button>
              <button
                type="button"
                onClick={doReset}
                disabled={!isModified}
                title="초기화: 기본 로드맵으로 (되돌리기로 복구 가능)"
                aria-label="초기화"
                className="roadmap-tool border-l border-fd-border"
              >
                <RotateCcw className="size-4" aria-hidden />
                <span className="hidden lg:inline">초기화</span>
              </button>
            </div>
          )}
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
                <hr className="my-1 border-fd-border" />
                <p className="m-0 px-2.5 pt-1 text-xs font-medium text-fd-muted-foreground">임시 편집(이 탭에서만)</p>
                {!isMobile && (
                  <>
                    <button type="button" className="menu-item" onClick={() => { setMode('map'); openTool({ kind: 'decision', parent: selected ? phaseIdOf(selected) : null }); }}>
                      <Diamond className="size-4" aria-hidden />
                      판단 더하기… <kbd className="ms-auto text-xs text-fd-muted-foreground">D</kbd>
                    </button>
                    <button type="button" className="menu-item" onClick={() => { setMode('map'); openTool({ kind: 'deliverable' }); }}>
                      <FileText className="size-4" aria-hidden />
                      최종 산출물 더하기… <kbd className="ms-auto text-xs text-fd-muted-foreground">R</kbd>
                    </button>
                    <button type="button" className="menu-item" onClick={() => { setMode('map'); openTool({ kind: 'edge', from: selected }); }}>
                      <Spline className="size-4" aria-hidden />
                      연결선 긋기… <kbd className="ms-auto text-xs text-fd-muted-foreground">E</kbd>
                    </button>
                  </>
                )}
                <button type="button" className="menu-item" onClick={() => openTool({ kind: 'items' })}>
                  <ListChecks className="size-4" aria-hidden />
                  내 편집 목록…
                </button>
                <button
                  type="button"
                  className="menu-item"
                  aria-pressed={compare}
                  onClick={() => {
                    setMode('map');
                    setCompare((c) => !c);
                    setMenuOpen(false);
                  }}
                >
                  <GitCompareArrows className="size-4" aria-hidden />
                  {compare ? '내 편집 보기' : '정본과 비교'}
                </button>
                <button type="button" className="menu-item" onClick={() => openTool({ kind: 'export' })}>
                  <Download className="size-4" aria-hidden />
                  파일로 내보내기… <kbd className="ms-auto text-xs text-fd-muted-foreground">Ctrl+S</kbd>
                </button>
                <button type="button" className="menu-item" onClick={() => openTool({ kind: 'import' })}>
                  <Upload className="size-4" aria-hidden />
                  파일 가져오기…
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {!storageOk && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          이 브라우저에서는 진행 상황을 저장할 수 없습니다. 페이지를 닫으면 완료 체크가 사라집니다.
        </p>
      )}

      {mode === 'map' && compare && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-fd-border bg-fd-muted/60 px-3 py-2 text-sm" role="status">
          <GitCompareArrows className="size-4" aria-hidden />
          <span className="font-medium">비교 보기: 정본 v{view.version}을 보고 있습니다.</span>
          <span className="text-fd-muted-foreground">비교 보기에서는 고칠 수 없습니다. 내 편집은 그대로 남아 있습니다.</span>
          <button type="button" className="rounded-md border border-fd-border px-2 py-0.5 text-xs" onClick={() => setCompare(false)}>
            내 편집 보기
          </button>
        </div>
      )}

      {mode === 'map' && !compare && (isModified || connectFrom) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-teal-600/30 bg-teal-600/5 px-3 py-2 text-sm" role="status">
          {connectFrom ? (
            <>
              <Spline className="size-4 text-teal-700 dark:text-teal-400" aria-hidden />
              <span>
                <b>{nodeById.get(connectFrom)?.title}</b>에서 이을 노드를 누르세요.
              </span>
              <button type="button" className="rounded-md border border-fd-border px-2 py-0.5 text-xs" onClick={() => setConnectFrom(null)}>
                취소 (Esc)
              </button>
            </>
          ) : (
            <>
              <span className="font-medium">임시로 고친 로드맵을 보고 있습니다.</span>
              <span className="text-fd-muted-foreground">
                이 탭을 닫으면 기본 로드맵으로 돌아가고, 원본 로드맵은 바뀌지 않습니다.
                {Object.keys(edit.positions).length > 0 && ` 옮김 ${Object.keys(edit.positions).length}`}
                {edit.hidden.nodes.length > 0 && ` · 숨김 ${edit.hidden.nodes.length}`}
                {edit.hidden.edges.length > 0 && ` · 숨긴 엣지 ${edit.hidden.edges.length}`}
                {edit.nodes.length > 0 && ` · 내 노드 ${edit.nodes.length}`}
                {edit.edges.length > 0 && ` · 내 연결선 ${edit.edges.length}`}
              </span>
              <span className="text-xs text-fd-muted-foreground" data-testid="worker-status">
                {storageInTab ? '이 탭에만 저장됨' : '저장할 수 없어 이 화면에만 있음(파일로 내보내기를 권함)'} · 정본 v{view.version} · 문제 {issues ? issues.length : '…'}
              </span>
              <button type="button" className="inline-flex items-center gap-1 rounded-md border border-fd-border px-2 py-0.5 text-xs" onClick={() => openTool({ kind: 'items' })}>
                <ListChecks className="size-3.5" aria-hidden />
                내 편집 목록
              </button>
              {(edit.hidden.nodes.length > 0 || edit.hidden.edges.length > 0) && (
                <button type="button" className="inline-flex items-center gap-1 rounded-md border border-fd-border px-2 py-0.5 text-xs" onClick={showAll}>
                  <Eye className="size-3.5" aria-hidden />
                  숨긴 노드 모두 보이기
                </button>
              )}
            </>
          )}
        </div>
      )}

      {mode === 'map' ? (
        <div className="relative h-[calc(100dvh-13rem)] min-h-[520px] overflow-hidden rounded-2xl border border-fd-border">
          <RoadmapUiProvider completion={completion}>
            <ReactFlow<RoadmapFlowNode, BuiltInEdge>
              className="roadmap-flow"
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onInit={onInit}
              onNodeClick={onNodeClick}
              onNodeDoubleClick={onNodeDoubleClick}
              onNodeDragStop={onNodeDragStop}
              onEdgeClick={onEdgeClick}
              onPaneClick={() => {
                setSelected(null);
                setSelectedEdge(null);
                setConnectFrom(null);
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
            // React Flow 13부터 기본값이 true. 고른 엣지가 위로 올라오지 않던 12와 같게 둡니다.
            elevateEdgesOnSelect={false}
              proOptions={{ hideAttribution: false }}
            >
              <Background variant={BackgroundVariant.Dots} gap={view.grid} size={1} />
              {pickedEdge && pickedView && !isMobile && (
                <EdgeShapeHandles
                  key={pickedEdge.id}
                  edge={pickedView}
                  shape={shapeOf(pickedEdge)}
                  onPreview={(shape) => setShapeDraft(shape ? { id: pickedEdge.id, shape } : null)}
                  onCommit={(shape) => commitShape(pickedEdge.id, shape)}
                />
              )}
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
          </RoadmapUiProvider>
          {pickedEdge && pickedView && !isMobile && (
            <EdgeShapePanel
              key={pickedEdge.id}
              edge={pickedView}
              shape={shapeOf(pickedEdge)}
              title={`${nodeById.get(pickedEdge.from)?.title ?? pickedEdge.from} → ${nodeById.get(pickedEdge.to)?.title ?? pickedEdge.to}`}
              focusOnOpen={shapeByKeyboard}
              onPreview={(shape) => setShapeDraft(shape ? { id: pickedEdge.id, shape } : null)}
              onCommit={(shape) => commitShape(pickedEdge.id, shape)}
              onRemove={() => removeEdge(pickedEdge.id)}
              onClose={() => setSelectedEdge(null)}
            />
          )}
          {pickedEdge && isMobile && (
            <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-fd-border bg-fd-popover px-3 py-2 text-sm shadow-lg">
              <span>내 연결선을 골랐습니다.</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-1 text-xs font-semibold text-white"
                onClick={() => removeEdge(pickedEdge.id)}
              >
                <Trash2 className="size-3.5" aria-hidden />
                선 지우기
              </button>
              <button type="button" className="rounded-md border border-fd-border px-2 py-1 text-xs" onClick={() => setSelectedEdge(null)}>
                닫기
              </button>
            </div>
          )}
          {selectedNode && (
            <PreviewPanel
              methodCounts={methodCounts}
              node={selectedNode}
              view={mergedView}
              onClose={() => setSelected(null)}
              editing={
                compare
                  ? undefined
                  : {
                      customEdges: edit.edges.filter((e) => e.from === selectedNode.id || e.to === selectedNode.id),
                      titleOf: (id) => nodeById.get(id)?.title ?? id,
                      onHide: selectedNode.type === 'phase' || isMyId(selectedNode.id) ? undefined : () => hideNode(selectedNode.id),
                      onConnect: () => {
                        setConnectFrom(selectedNode.id);
                        setSelected(null);
                      },
                      onRemoveEdge: removeEdge,
                      ...(isMobile ? {} : { onShapeEdge: (id: string) => openShape(id, true) }),
                      ...(isMyId(selectedNode.id)
                        ? { onEditMine: () => openTool({ kind: 'node', id: selectedNode.id }), onRemoveMine: () => removeMyNode(selectedNode.id) }
                        : {}),
                    }
              }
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
              methodCounts={methodCounts}
              node={selectedNode}
              view={view}
              onClose={() => setSelected(null)}
              className="fixed inset-x-3 bottom-3 z-40 max-h-[70dvh] md:left-auto md:w-[380px]"
            />
          )}
        </div>
      )}

      {stale && (
        <div role="status" className="fixed bottom-16 left-1/2 z-50 flex w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-amber-500/50 bg-fd-popover px-4 py-3 text-sm shadow-xl">
          <span className="min-w-0 flex-1">
            로드맵이 v{stale.roadmapVersion}에서 v{view.version}(으)로 바뀌어 이 탭의 임시 편집을 정본으로 되돌립니다. 파일로 내보내 두면 &quot;파일 가져오기&quot;로 새 판에 다시 얹을 수 있습니다.
          </span>
          <button type="button" className="rounded-md bg-fd-primary px-2.5 py-1 text-xs font-semibold text-fd-primary-foreground" onClick={() => void exportStale()}>
            파일로 내보내기
          </button>
          <button type="button" className="rounded-md border border-fd-border px-2.5 py-1 text-xs" onClick={dropStale}>
            닫기
          </button>
        </div>
      )}

      {tool && (
        <WorkerTools
          key={toolKey}
          request={tool}
          view={view}
          base={editBase}
          edit={storedEdit}
          apply={apply}
          onClose={() => setTool(null)}
          notify={flash}
          open={openTool}
          {...(isMobile
            ? {}
            : {
                openShape: (id: string) => {
                  setTool(null);
                  setCompare(false);
                  setMode('map');
                  openShape(id, true);
                },
              })}
          focusNode={(id) => {
            setTool(null);
            setCompare(false);
            setMode('map');
            window.requestAnimationFrame(() => focusNode(id));
          }}
        />
      )}

      {notice && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-fd-foreground px-4 py-2 text-sm text-fd-background shadow-lg">
          {notice}
        </div>
      )}

      <p className="text-xs text-fd-muted-foreground">
        {isMobile
          ? '작업을 누르면 미리보기가 열립니다. 옆으로 밀어 다음 단계를 보고, 두 손가락으로 확대합니다. 한눈에 보려면 "목록 보기"를 누르세요.'
          : '노드를 누르면 미리보기, 두 번 누르면 작업 페이지로 이동합니다. 단계 머리말을 끌면 단계 전체가, 작업 카드를 끌면 그 작업만 움직입니다(단계 상자 안에서만). 미리보기에서 노드를 숨기거나 내 연결선을 그을 수 있습니다. 옮기기·숨기기·연결선은 이 탭에서만 쓰는 임시 편집이라 탭을 닫으면 기본 로드맵으로 돌아가고, 완료 체크는 이 브라우저에 남습니다.'}
      </p>
    </div>
  );
}
