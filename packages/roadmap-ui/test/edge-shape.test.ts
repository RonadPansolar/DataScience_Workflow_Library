/**
 * 화살표의 자동 방향과 모양 고치기(로드맵 편집기 정책안 5.2, 16.9). 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bendsProblem, readEdgeShape, type EdgeShape, type EdgeSide } from '@dsl/schema/edge-shape';
import { routeMyEdges, type RouteNode } from '@dsl/validate/edge-route';
import { addBend, bendPoints, fullShape, moveEnd, nearestSide, pathLength, percentNear, pointAt, pullStraight, removeBend, setBend, setShift, shapeOf, withShape, type EdgeBox } from '@dsl/validate/edge-shape';
import type { ViewEdge } from '@dsl/schema';
import { edgeGeometry } from '../src/geometry.ts';
import { dragShape, gripSpots } from '../src/edge-editor.tsx';

const phase = (id: string, key: string, x: number): RouteNode => ({ id, type: 'phase', phase: key, x, y: 0, width: 260, height: 640 });
const card = (id: string, parent: string, row: number, type: 'task' | 'decision' = 'task'): RouteNode => ({ id, type, parent, x: 20, y: 60 + row * 120, width: 220, height: 80 });
/** 관리자가 2026-12-25에 그려 본 상황: 비즈니스 이해의 작업 4개 아래에 내 판단 */
const NODES: RouteNode[] = [
  phase('phase-bu', 'bu', 0),
  phase('phase-du', 'du', 320),
  phase('phase-dp', 'dp', 640),
  ...['goals', 'assess', 'mining', 'plan'].map((n, i) => card(`bu-${n}`, 'phase-bu', i)),
  card('my-dec-1', 'phase-bu', 4, 'decision'),
  ...['collect', 'describe', 'explore'].map((n, i) => card(`du-${n}`, 'phase-du', i)),
  card('dec-du', 'phase-du', 3, 'decision'),
];
const byId = new Map(NODES.map((n) => [n.id, n]));
const box = (id: string): EdgeBox => {
  const n = byId.get(id)!;
  const p = n.parent ? byId.get(n.parent)! : { x: 0, y: 0 };
  return { type: n.type, x: n.x + p.x, y: n.y + p.y, width: n.width, height: n.height, slots: 3 };
};
const geometry = (e: ViewEdge) => {
  const parent = byId.get(byId.get(e.source)!.parent ?? e.source)!;
  return edgeGeometry(e, box(e.source), box(e.target), parent);
};
const route = (type: ViewEdge['type'], from: string, to: string, label?: string, shape: EdgeShape = {}) => routeMyEdges(NODES, [{ id: 'my-1', type, from, to, ...(label ? { label } : {}), ...shape }])[0]!;
const sides = (e: ViewEdge) => `${e.sourceHandle} → ${e.targetHandle}`;

test('자동 방향: 바로 아래는 아래 → 위, 위로 되돌아가는 갈래는 왼쪽, 뒤 단계로는 오른쪽 → 왼쪽', () => {
  const plan = route('sequence', 'bu-plan', 'my-dec-1');
  assert.equal(sides(plan), 'bottom-out → top-in');
  const g = geometry(plan);
  assert.equal(g.points.length, 2, '곧은 선');
  assert.equal(g.start.x, g.end.x);

  const no = route('branch', 'my-dec-1', 'bu-assess', '아니오');
  assert.equal(sides(no), 'left-out → left-in');
  // 카드 왼쪽 여백(상자 안 0~20px)으로만 지나가고, 카드 가운데(아래로 가는 진행)를 가로지르지 않습니다.
  for (const p of geometry(no).points) assert.ok(p.x > 0 && p.x < 20, `x ${p.x}`);

  assert.equal(sides(route('branch', 'my-dec-1', 'phase-du', '예')), 'right-out → left-in');
  // 갈래의 라벨이 "예"가 아니어도 뒤 단계로 가면 오른쪽으로 나갑니다.
  assert.equal(sides(route('branch', 'my-dec-1', 'phase-du', '정해짐')), 'right-out → left-in');
});

test('자동 방향: 건너뛰는 진행은 오른쪽으로 돌고, 앞 단계 상자로 가는 갈래는 상자 위로, 작업끼리 되돌아가면 오른쪽', () => {
  const skip = route('sequence', 'du-collect', 'du-explore');
  assert.equal(sides(skip), 'right-out → right-in');
  for (const p of geometry(skip).points) assert.ok(p.x > 320 + 240 && p.x < 320 + 260);
  const over = route('branch', 'dec-du', 'phase-bu', '아니오');
  assert.equal(over.route, 'over');
  assert.ok(Math.min(...geometry(over).points.map((p) => p.y)) < 0);
  assert.equal(sides(route('branch', 'dec-du', 'bu-plan', '아니오')), 'left-out → right-in');
  assert.equal(sides(route('feedback', 'du-explore', 'du-collect', '다시')), 'right-out → right-in');
});

test('면을 적으면 그대로 따르고, 어떤 조합이든 그릴 수 있습니다', () => {
  const all: EdgeSide[] = ['top', 'right', 'bottom', 'left'];
  for (const fromSide of all) {
    for (const toSide of all) {
      const e = route('branch', 'my-dec-1', 'bu-assess', '아니오', { fromSide, toSide });
      assert.equal(sides(e), `${fromSide}-out → ${toSide}-in`);
      const g = geometry(e);
      // 자동으로 그린 선을 모양으로 옮겨 적어도(10px 맞춤) 같은 길이고, 꺾임 수가 면과 맞습니다.
      const full = fullShape({ fromSide, toSide }, g);
      assert.equal(bendsProblem(full), null, `${fromSide} → ${toSide}: ${full.bends}`);
      const again = bendPoints(g.start, fromSide, g.end, toSide, full.bends, g.origin);
      assert.ok(Math.abs(pathLength(again) - pathLength(g.points)) <= 40, `${fromSide} → ${toSide}`);
      for (let i = 1; i < again.length; i++) assert.ok(again[i]!.x === again[i - 1]!.x || again[i]!.y === again[i - 1]!.y, '가로·세로로만');
      // 꺾임을 더했다 줄여도 규칙에 맞습니다.
      const more = addBend(full, g);
      if (full.bends.length + 2 <= 8) assert.equal(more.bends.length, full.bends.length + 2);
      assert.equal(bendsProblem(more), null);
      const less = removeBend(more, g);
      assert.ok(less.bends.length < more.bends.length || more.bends.length === full.bends.length);
      assert.equal(bendsProblem(less), null);
    }
  }
});

test('끌기: 꺾임·끝점·라벨·곧은 선', () => {
  const e = route('branch', 'my-dec-1', 'bu-assess', '아니오');
  const g = geometry(e);
  assert.deepEqual(gripSpots({}, g, true, 28).map((s) => s.name), ['bend-0', 'label', 'from', 'to']);
  // 세로 구간을 상자 밖 왼쪽으로: 화살표가 길어집니다.
  const wide = dragShape({ kind: 'bend', index: 0 }, {}, g, { x: -43, y: 300 });
  assert.deepEqual(wide, { fromSide: 'left', toSide: 'left', bends: [-40] });
  // 노드 안으로는 들어가지 않습니다.
  assert.deepEqual(dragShape({ kind: 'bend', index: 0 }, {}, g, { x: 130, y: 300 }).bends, [10]);
  // 끝점을 같은 면에서 끌면 미끄러지고(꺾임 유지), 다른 면으로 끌면 꺾임을 새로 그립니다.
  const slid = dragShape({ kind: 'to' }, wide, geometry({ ...e, ...routed(wide) }), { x: 15, y: 200 });
  assert.deepEqual(slid, { ...wide, toShift: -20 });
  const top = dragShape({ kind: 'to' }, wide, geometry({ ...e, ...routed(wide) }), { x: 180, y: 175 });
  assert.deepEqual(top, { fromSide: 'left', toSide: 'top', toShift: 50 });
  // 라벨은 선 위에서만 움직입니다.
  const label = dragShape({ kind: 'label' }, {}, g, { x: 60, y: 540 });
  assert.ok(label.labelAt !== undefined && label.labelAt < 15);
  // 곧은 선의 가운데를 옆으로 끌면 ㄷ 모양
  const s = geometry(route('sequence', 'bu-plan', 'my-dec-1'));
  const pulled = pullStraight({}, s, 280);
  assert.deepEqual(pulled.bends, [510, 280, 520]);
  assert.equal(bendsProblem(pulled), null);
});

/** 모양을 화면 엣지에 얹기 */
function routed(shape: EdgeShape): Pick<ViewEdge, 'sourceHandle' | 'targetHandle' | 'shape'> {
  return { sourceHandle: `${shape.fromSide}-out`, targetHandle: `${shape.toSide}-in`, shape };
}

test('붙는 자리는 면 밖으로 나가지 않고, 가장 가까운 면을 고릅니다', () => {
  const b = box('bu-assess');
  assert.deepEqual(nearestSide(b, { x: 5, y: 220 }), { side: 'left', shift: 0 });
  assert.deepEqual(nearestSide(b, { x: 400, y: 1000 }).side, 'right');
  assert.deepEqual(nearestSide(b, { x: 239, y: 175 }), { side: 'top', shift: 100 });
  assert.equal(setShift({ fromSide: 'left' }, 'from', 4).fromShift, undefined);
  const g = geometry(route('branch', 'my-dec-1', 'bu-assess', '아니오', { fromSide: 'left', toSide: 'left', toShift: 400 }));
  assert.equal(g.end.y, b.y + b.height - 10);
  assert.deepEqual(moveEnd({}, geometry(route('branch', 'my-dec-1', 'bu-assess', '아니오')), 'from', 'top'), { fromSide: 'top', toSide: 'left' });
});

test('라벨 자리(%)와 선 위의 점이 서로 맞습니다', () => {
  const g = geometry(route('branch', 'my-dec-1', 'bu-assess', '아니오'));
  for (const at of [0, 13, 50, 88, 100]) assert.ok(Math.abs(percentNear(g.points, pointAt(g.points, at)) - at) <= 1, `${at}%`);
  const moved = geometry({ ...route('branch', 'my-dec-1', 'bu-assess', '아니오', { labelAt: 80 }) });
  assert.notDeepEqual(moved.label, g.label);
});

test('노드를 옮겨 꺾임이 노드 안에 들어가면 바로 바깥에서 꺾습니다', () => {
  const g = geometry(route('branch', 'my-dec-1', 'bu-assess', '아니오'));
  const points = bendPoints(g.start, 'left', g.end, 'left', [200], g.origin);
  assert.equal(points[1]!.x, g.start.x - 10);
  assert.deepEqual(setBend(fullShape({}, g), g, 0, 200).bends, [10]);
});

test('모양 읽기: 틀린 값은 버리고, 모양 바꾸기는 다른 필드를 건드리지 않습니다', () => {
  assert.deepEqual(readEdgeShape({ fromSide: 'left', toSide: 'left', bends: [-40], labelAt: 30, fromShift: 0 }), { fromSide: 'left', toSide: 'left', bends: [-40], labelAt: 30 });
  assert.deepEqual(readEdgeShape({ fromSide: 'up', toSide: 'left', bends: [-41], labelAt: 130, toShift: 15 }), { toSide: 'left' });
  assert.deepEqual(readEdgeShape({ fromSide: 'left', toSide: 'top', bends: [10] }), { fromSide: 'left', toSide: 'top' });
  const edge = { id: 'my-1', type: 'branch' as const, from: 'a', to: 'b', label: '예', bends: [10], fromSide: 'left' as const, toSide: 'left' as const };
  assert.deepEqual(withShape(edge, { labelAt: 20 }), { id: 'my-1', type: 'branch', from: 'a', to: 'b', label: '예', labelAt: 20 });
  assert.deepEqual(shapeOf(edge), { fromSide: 'left', toSide: 'left', bends: [10] });
});
