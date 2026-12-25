/**
 * 작업자 편집(로드맵 편집기 정책안 24.4~24.6)과 엣지 규칙(5.1) 시험. 정본은 f1d89ff의 화면 데이터(fixtures/roadmap-view.json)입니다.
 * 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RoadmapEditOverlay, RoadmapView } from '@dsl/schema';
import {
  EMPTY_ROADMAP_EDIT,
  allowedEdgeTypes,
  checkRoadmapEdit,
  connectReason,
  isEmptyRoadmapEdit,
  layoutRoadmapEdit,
  newEditErrors,
  nextMyEdgeId,
  nextMyNodeId,
  readRoadmapEdit,
  readRoadmapEditSession,
  rebaseRoadmapEdit,
  roadmapEditBaseFromView,
  roadmapEditFileName,
  toRoadmapEditFile,
} from '../src/index.ts';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const view: RoadmapView = JSON.parse(fs.readFileSync(path.join(FIX, 'roadmap-view.json'), 'utf8'));
const base = roadmapEditBaseFromView(view);
const graph = { nodes: base.nodes, edges: base.edges };

const edit = (over: Partial<RoadmapEditOverlay>): RoadmapEditOverlay => ({ ...EMPTY_ROADMAP_EDIT, ...over });

test('5.1 엣지 규칙: 편집기와 같은 결과(편집기 tests/unit/roadmap-edit.test.ts의 표본)', () => {
  assert.deepEqual(allowedEdgeTypes(graph, 'dec-data-ok', 'du-explore-data', base.orderOf), ['branch']);
  assert.deepEqual(allowedEdgeTypes(graph, 'dec-data-ok', 'phase-mo', base.orderOf), ['branch']);
  assert.deepEqual(allowedEdgeTypes(graph, 'du-describe-data', 'du-verify-data-quality', base.orderOf), ['sequence']);
  assert.deepEqual(allowedEdgeTypes(graph, 'du-verify-data-quality', 'du-describe-data', base.orderOf), ['feedback']);
  assert.deepEqual(allowedEdgeTypes(graph, 'du-describe-data', 'dp-clean-data', base.orderOf), []);
  assert.match(connectReason(graph, 'du-describe-data', 'dp-clean-data', base.orderOf)!, /E-2/);
  assert.match(connectReason(graph, 'dec-data-ok', 'dec-data-ok', base.orderOf)!, /E-3/);
  assert.deepEqual(allowedEdgeTypes(graph, 'dec-data-ok', 'phase-dp', base.orderOf), []);
  assert.deepEqual(allowedEdgeTypes(graph, 'phase-mo', 'phase-du', base.orderOf), ['feedback']);
  assert.deepEqual(allowedEdgeTypes(graph, 'phase-du', 'phase-mo', base.orderOf), []);
  // 같은 단계의 건너뛰는 진행은 됨(지금 임시 편집의 시험 쌍)
  assert.deepEqual(allowedEdgeTypes(graph, 'du-collect-initial-data', 'du-explore-data', base.orderOf), ['sequence']);
});

test('schema 1(지금 임시 편집)을 schema 2로 바꿉니다(24.4)', () => {
  const v1 = {
    schema: 1,
    roadmapVersion: 1,
    past: [{ positions: {}, hidden: [], edges: [] }],
    present: {
      positions: { 'du-explore-data': { x: 40, y: 300, p: 'phase-du' } },
      hidden: ['dp-integrate-data'],
      edges: [{ id: 'my-1', from: 'du-describe-data', to: 'dp-select-data' }],
    },
    future: [],
  };
  const s = readRoadmapEditSession(v1)!;
  assert.equal(s.schema, 2);
  assert.equal(s.roadmapVersion, 1);
  assert.deepEqual(s.present, {
    positions: { 'du-explore-data': { x: 40, y: 300, p: 'phase-du' } },
    hidden: { nodes: ['dp-integrate-data'], edges: [] },
    nodes: [],
    edges: [{ id: 'my-1', type: 'sequence', from: 'du-describe-data', to: 'dp-select-data' }],
  });
  assert.equal(s.past.length, 1);
  assert.ok(isEmptyRoadmapEdit(s.past[0]!));
  // 5.1에 어긋나는 옛 연결선은 지우지 않고 검사 결과로만 남습니다(화면은 경고로 보임).
  assert.deepEqual(checkRoadmapEdit(base, s.present).map((i) => i.rule), ['E-2']);
  assert.equal(readRoadmapEditSession({ schema: 9 }), null);
  assert.equal(readRoadmapEditSession('x'), null);
});

test('schema 2를 읽을 때 모양이 틀린 항목은 버립니다', () => {
  const s = readRoadmapEditSession({
    schema: 2,
    roadmapVersion: 1,
    past: [],
    present: {
      positions: { a: { x: 'x', y: 1 } },
      hidden: { nodes: ['bu-assess-situation', 3], edges: ['s-bu-1'] },
      nodes: [{ id: 'dec-x', type: 'decision', parent: 'phase-bu', title: 't', description: '' }, { id: 'my-dec-1', type: 'decision', parent: 'phase-bu', title: '범위', description: '' }],
      edges: [{ id: 'my-2', type: 'nope', from: 'a', to: 'b' }],
    },
    future: [],
  })!;
  assert.deepEqual(s.present.positions, {});
  assert.deepEqual(s.present.hidden, { nodes: ['bu-assess-situation'], edges: ['s-bu-1'] });
  assert.deepEqual(s.present.nodes.map((n) => n.id), ['my-dec-1']);
  assert.deepEqual(s.present.edges, []);
});

test('내 판단 노드와 갈래: 검사, 새 오류만 막기(19.4)', () => {
  const dec = { id: 'my-dec-1', type: 'decision' as const, parent: 'phase-bu', title: '분석 범위가 정해졌나?', description: '' };
  const one = edit({ nodes: [dec] });
  assert.deepEqual(checkRoadmapEdit(base, one).map((i) => `${i.rule}:${i.level}`), ['N-9:warning']);
  const branches = edit({
    nodes: [dec],
    edges: [
      { id: 'my-1', type: 'sequence', from: 'bu-produce-project-plan', to: 'my-dec-1' },
      { id: 'my-2', type: 'branch', from: 'my-dec-1', to: 'phase-du', label: '예' },
      { id: 'my-3', type: 'branch', from: 'my-dec-1', to: 'bu-assess-situation', label: '아니오' },
    ],
  });
  assert.deepEqual(checkRoadmapEdit(base, branches), []);
  // 라벨 없는 갈래, 단계 사이를 건너는 진행, 이미 있는 엣지는 새 오류
  const bad = edit({
    ...branches,
    edges: [
      ...branches.edges,
      { id: 'my-4', type: 'branch', from: 'my-dec-1', to: 'bu-determine-business-objectives' },
      { id: 'my-5', type: 'sequence', from: 'bu-produce-project-plan', to: 'du-collect-initial-data' },
      { id: 'my-6', type: 'sequence', from: 'bu-determine-business-objectives', to: 'bu-assess-situation' },
    ],
  });
  assert.deepEqual(
    newEditErrors(base, branches, bad).map((i) => `${i.rule}:${i.target}`),
    ['E-5:my-4', 'E-2:my-5', 'E-3:my-6'],
  );
  // 부모가 단계가 아닌 판단
  assert.deepEqual(checkRoadmapEdit(base, edit({ nodes: [{ ...dec, parent: 'bu-assess-situation' }] })).map((i) => i.rule), ['N-6', 'N-9']);
});

test('판이 다를 때 다시 얹기: 사라진 대상과 규칙 위반만 빠지고 뺀 항목 목록이 나옵니다(24.5)', () => {
  const incoming = edit({
    positions: {
      'du-explore-data': { x: 40, y: 300, p: 'phase-du' },
      'du-gone': { x: 0, y: 0, p: 'phase-du' },
      'dp-clean-data': { x: 40, y: 180, p: 'phase-du' },
    },
    hidden: { nodes: ['dp-integrate-data', 'dp-gone'], edges: ['s-bu-1', 's-gone'] },
    nodes: [
      { id: 'my-dec-1', type: 'decision', parent: 'phase-bu', title: '범위', description: '' },
      { id: 'my-dec-2', type: 'decision', parent: 'phase-zz', title: '없는 단계', description: '' },
    ],
    edges: [
      { id: 'my-1', type: 'branch', from: 'my-dec-1', to: 'phase-du', label: '예' },
      { id: 'my-2', type: 'branch', from: 'my-dec-2', to: 'phase-du', label: '예' },
      { id: 'my-3', type: 'sequence', from: 'du-describe-data', to: 'dp-select-data' },
      { id: 'my-4', type: 'branch', from: 'my-dec-1', to: 'phase-du', label: '예' },
    ],
  });
  const { edit: kept, dropped } = rebaseRoadmapEdit(incoming, base);
  assert.deepEqual(Object.keys(kept.positions), ['du-explore-data']);
  assert.deepEqual(kept.hidden, { nodes: ['dp-integrate-data'], edges: ['s-bu-1'] });
  assert.deepEqual(kept.nodes.map((n) => n.id), ['my-dec-1']);
  assert.deepEqual(kept.edges.map((e) => e.id), ['my-1']);
  assert.deepEqual(
    dropped.map((d) => `${d.kind}:${d.id}`),
    ['position:du-gone', 'position:dp-clean-data', 'hidden-node:dp-gone', 'hidden-edge:s-gone', 'node:my-dec-2', 'edge:my-2', 'edge:my-3', 'edge:my-4'],
  );
  assert.match(dropped.find((d) => d.id === 'my-3')!.reason, /E-2/);
  assert.match(dropped.find((d) => d.id === 'my-4')!.reason, /E-3/);
  assert.match(dropped.find((d) => d.id === 'dp-clean-data')!.reason, /부모 단계가 바뀌었습니다/);
  // 다시 얹은 결과는 그대로 다시 얹어도 바뀌지 않음
  assert.deepEqual(rebaseRoadmapEdit(kept, base), { edit: kept, dropped: [] });
});

test('새 id와 파일', () => {
  const e = edit({ nodes: [{ id: 'my-dec-1', type: 'decision', parent: 'phase-bu', title: 'a', description: '' }], edges: [{ id: 'my-1', type: 'branch', from: 'my-dec-1', to: 'phase-du', label: '예' }] });
  assert.equal(nextMyNodeId(base, e, 'decision'), 'my-dec-2');
  assert.equal(nextMyNodeId(base, e, 'deliverable'), 'my-deliv-1');
  assert.equal(nextMyEdgeId(base, e), 'my-2');
  const file = toRoadmapEditFile(e, { roadmap: 'crisp-dm', roadmapVersion: 1, editor: '1.1.0' });
  assert.equal(file.kind, 'dsl.roadmap-edit');
  assert.equal(file.schemaVersion, 2);
  assert.deepEqual(file.basedOn, { roadmap: 'crisp-dm', roadmapVersion: 1 });
  // 한국 시각 날짜: UTC 2026-12-20 16:00은 한국 12-21
  assert.equal(roadmapEditFileName(new Date('2026-12-20T16:00:00Z')), 'roadmap-edit-2026-12-21.dsl-roadmap-edit.json');
});

test('그릴 자리: 단계 상자 밖으로 나가면 모든 단계 상자를 늘리고 최종 산출물을 내립니다', () => {
  const rects = view.nodes.map((n) => ({ id: n.id, type: n.type, parent: n.type === 'task' || n.type === 'decision' ? n.parent : undefined, phase: n.type === 'phase' ? n.phase : undefined, x: n.x, y: n.y, width: n.width, height: n.height }));
  const inBu = layoutRoadmapEdit(rects, edit({ nodes: [{ id: 'my-dec-1', type: 'decision', parent: 'phase-bu', title: 'a', description: '' }] }));
  assert.deepEqual(inBu.positions.get('my-dec-1'), { x: 20, y: 540 });
  assert.equal(inBu.phaseHeight, null);
  const inDp = layoutRoadmapEdit(rects, edit({ nodes: [{ id: 'my-dec-1', type: 'decision', parent: 'phase-dp', title: 'a', description: '' }, { id: 'my-deliv-1', type: 'deliverable', title: 'b', description: '' }] }));
  assert.deepEqual(inDp.positions.get('my-dec-1'), { x: 20, y: 660 });
  assert.equal(inDp.phaseHeight, 760);
  assert.equal(inDp.deliverableShift, 120);
  assert.deepEqual(inDp.positions.get('my-deliv-1'), { x: 1880, y: 820 });
});

test('내 연결선의 모양은 탭 저장·파일·다시 얹기를 거쳐도 남고, 규칙에 맞지 않는 모양은 걸러집니다', () => {
  const shape = { fromSide: 'left', toSide: 'left', fromShift: -20, bends: [-40], labelAt: 25 } as const;
  const edges = [{ id: 'my-2', type: 'sequence', from: 'du-collect-initial-data', to: 'du-explore-data', ...shape }];
  const read = readRoadmapEdit({ positions: {}, hidden: { nodes: [], edges: [] }, nodes: [], edges });
  assert.deepEqual(read.edges, edges);
  const kept = rebaseRoadmapEdit(read, base);
  assert.deepEqual(kept.dropped, []);
  assert.deepEqual(kept.edit.edges, edges);
  const bad = rebaseRoadmapEdit({ ...read, edges: [{ ...read.edges[0]!, bends: [10, 20] }] }, base);
  assert.equal(bad.edit.edges.length, 0);
  assert.match(bad.dropped[0]!.reason, /E-10/);
});
