/**
 * 작업자 편집 파일의 공개 스키마 시험(로드맵 편집기 정책안 24.4, 24.5). 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROADMAP_EDITOR_VERSION } from '../src/index.ts';
import { parseRoadmapEditFile } from '../src/roadmap-edit.ts';
import { roadmapEditJsonSchema } from '../src/roadmap-edit-json.ts';

/** 정책안 24.4의 예 */
const EXAMPLE = {
  kind: 'dsl.roadmap-edit',
  schemaVersion: 2,
  editor: '1.0.0',
  basedOn: { roadmap: 'crisp-dm', roadmapVersion: 2 },
  positions: { 'du-explore-data': { x: 20, y: 300, p: 'phase-du' } },
  hidden: { nodes: ['dp-integrate-data'], edges: [] },
  nodes: [{ id: 'my-dec-scope', type: 'decision', parent: 'phase-bu', title: '분석 범위가 정해졌나?', description: '목표와 데이터 범위를 확인합니다.', x: 20, y: 540 }],
  edges: [{ id: 'my-b-scope-no', type: 'branch', from: 'my-dec-scope', to: 'bu-assess-situation', label: '아니오' }],
};

test('정책안 24.4의 예를 받습니다', () => {
  const r = parseRoadmapEditFile(JSON.stringify(EXAMPLE));
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.file, EXAMPLE);
});

test('스키마 오류면 거부하고 이유를 보입니다(24.5)', () => {
  const bad = (patch: Record<string, unknown>) => parseRoadmapEditFile(JSON.stringify({ ...EXAMPLE, ...patch }));
  assert.equal(parseRoadmapEditFile('{').ok, false);
  assert.match(String((parseRoadmapEditFile('{"kind":"x"}') as { errors: string[] }).errors), /작업자 편집 파일/);
  for (const r of [
    bad({ schemaVersion: 1 }),
    bad({ extra: true }),
    bad({ nodes: [{ ...EXAMPLE.nodes[0], id: 'dec-scope' }] }),
    bad({ edges: [{ ...EXAMPLE.edges[0], type: 'jump' }] }),
    bad({ positions: { 'du-explore-data': { x: 1.5, y: 0, p: '' } } }),
    bad({ nodes: [{ ...EXAMPLE.nodes[0], title: '두\n줄' }] }),
  ]) assert.equal(r.ok, false);
});

test('공개 JSON Schema를 만들고 편집기 판은 MAJOR.MINOR.PATCH입니다', () => {
  const schema = roadmapEditJsonSchema();
  assert.equal(schema.$id, 'dsl-roadmap-edit.schema.json');
  assert.equal((schema.properties as Record<string, { const?: unknown }>).kind?.const, 'dsl.roadmap-edit');
  assert.match(ROADMAP_EDITOR_VERSION, /^\d+\.\d+\.\d+$/);
});
