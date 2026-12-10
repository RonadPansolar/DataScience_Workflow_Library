/**
 * 로드맵 빌드 결과(.generated/roadmap-view.json)를 읽는 서버 전용 도구.
 * 작업 단계 페이지의 "선행 조건"과 "다음 단계"는 로드맵 엣지에서 만듭니다.
 * (정책: 흐름(엣지)은 로드맵 JSON에만 적는다)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { RoadmapView, ViewNode, ViewTaskNode, ViewPhaseNode } from './roadmap-schema';

const FILE = path.join(process.cwd(), '.generated/roadmap-view.json');
let cache: { mtime: number; data: RoadmapView } | undefined;

export function getRoadmapView(): RoadmapView {
  if (!fs.existsSync(FILE)) throw new Error('roadmap-view.json이 없습니다. "pnpm index"를 먼저 실행하세요.');
  const mtime = fs.statSync(FILE).mtimeMs;
  if (!cache || cache.mtime !== mtime) {
    cache = { mtime, data: JSON.parse(fs.readFileSync(FILE, 'utf8')) as RoadmapView };
  }
  return cache.data;
}

export interface StepLink {
  id: string;
  title: string;
  url?: string;
  phase?: string;
  outputs: string[];
  /** 분기 엣지 라벨 등 */
  via?: string;
  kind: 'task' | 'decision' | 'deliverable';
}

function nodeMap(view: RoadmapView) {
  return new Map<string, ViewNode>(view.nodes.map((n) => [n.id, n]));
}

function tasksOfPhase(view: RoadmapView, phaseId: string): ViewTaskNode[] {
  return view.nodes
    .filter((n): n is ViewTaskNode => n.type === 'task' && n.parent === phaseId)
    .sort((a, b) => a.order - b.order);
}

function toLink(n: ViewNode, via?: string): StepLink {
  if (n.type === 'task') {
    return { id: n.id, title: n.title, url: n.url, phase: n.phase, outputs: n.outputs, via, kind: 'task' };
  }
  if (n.type === 'decision') {
    return { id: n.id, title: n.title, phase: n.phase, outputs: [], via, kind: 'decision' };
  }
  return { id: n.id, title: n.title, outputs: [], via, kind: 'deliverable' };
}

/** 이 작업 직전에 끝나 있어야 하는 작업들 */
export function prevSteps(taskId: string): StepLink[] {
  const view = getRoadmapView();
  const nodes = nodeMap(view);
  const self = nodes.get(taskId);
  if (!self || self.type !== 'task') return [];

  const result: StepLink[] = [];
  const incoming = view.edges.filter((e) => e.target === taskId && e.type !== 'feedback');
  for (const e of incoming) {
    const src = nodes.get(e.source);
    if (!src) continue;
    if (src.type === 'task') result.push(toLink(src));
    // 판단 노드에서 되돌아온 경우는 선행 조건이 아니므로 제외
  }
  if (result.length) return result;

  // 단계의 첫 작업: 이 단계로 들어오는 엣지의 출발점에서 찾기
  const intoPhase = view.edges.filter((e) => e.target === self.parent && e.type !== 'feedback');
  for (const e of intoPhase) {
    const src = nodes.get(e.source);
    if (!src) continue;
    if (src.type === 'phase') {
      const last = tasksOfPhase(view, src.id).at(-1);
      if (last) result.push(toLink(last));
    } else if (src.type === 'decision') {
      for (const before of view.edges.filter((x) => x.target === src.id)) {
        const t = nodes.get(before.source);
        if (t?.type === 'task') result.push(toLink(t, `${src.title} → ${e.label ?? ''}`.trim()));
      }
    }
  }
  return result;
}

/** 이 작업 다음에 할 일들 */
export function nextSteps(taskId: string): StepLink[] {
  const view = getRoadmapView();
  const nodes = nodeMap(view);
  const self = nodes.get(taskId);
  if (!self || self.type !== 'task') return [];

  const result: StepLink[] = [];
  const firstOf = (phaseId: string) => tasksOfPhase(view, phaseId)[0];

  for (const e of view.edges.filter((x) => x.source === taskId && x.type !== 'feedback')) {
    const dst = nodes.get(e.target);
    if (!dst) continue;
    if (dst.type === 'task') result.push(toLink(dst));
    else if (dst.type === 'decision') {
      for (const b of view.edges.filter((x) => x.source === dst.id)) {
        const t = nodes.get(b.target);
        if (!t) continue;
        const via = `${dst.title} ${b.label ?? ''}`.trim();
        if (t.type === 'phase') {
          const first = firstOf(t.id);
          if (first) result.push(toLink(first, via));
        } else result.push(toLink(t, via));
      }
    }
  }
  if (result.length) return result;

  // 단계의 마지막 작업: 단계에서 나가는 엣지
  for (const e of view.edges.filter((x) => x.source === self.parent && x.type !== 'feedback')) {
    const dst = nodes.get(e.target);
    if (!dst) continue;
    if (dst.type === 'phase') {
      const first = firstOf(dst.id);
      if (first) result.push(toLink(first));
    } else result.push(toLink(dst));
  }
  return result;
}

export function phaseNodes(): ViewPhaseNode[] {
  return getRoadmapView().nodes.filter((n): n is ViewPhaseNode => n.type === 'phase');
}
