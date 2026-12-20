/**
 * 검사 문장·화면 데이터 동등 시험 (구축 5-1의 넘어가는 기준, 로드맵 편집기 정책안 24.8)
 *
 * 공용 부품으로 옮긴 검사(@dsl/validate)가 옮기기 전 검사 스크립트(커밋 f1d89ff의 scripts/build-index.ts)와
 * 같은 판정·같은 문장·같은 화면 데이터를 내는지 봅니다. 표본은 f1d89ff의 로드맵과 지식 베이스 색인으로 고정했고,
 * 기대 결과(fixtures/expected.json)는 f1d89ff의 검사 스크립트에 같은 조작을 적용해 받은 것입니다.
 * 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRoadmapView, type RoadmapPage } from '../src/index.ts';
import { applyOps, type Case } from './apply-ops.ts';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const read = (name: string) => fs.readFileSync(path.join(FIX, name), 'utf8');
const ROADMAP_FILE = 'content/roadmap/crisp-dm.json';

const roadmap = JSON.parse(read('crisp-dm.json'));
const pages: Record<string, RoadmapPage & { props: Record<string, unknown> }> = JSON.parse(read('pages.json'));
const cases: Case[] = JSON.parse(read('cases.json'));
type Reported = { file: string; line?: number; message: string };
const expected: Record<string, { errors: Reported[]; warnings: Reported[] }> = JSON.parse(read('expected.json'));

test('f1d89ff의 로드맵과 색인으로 만든 화면 데이터가 .generated/roadmap-view.json과 바이트까지 같습니다', () => {
  const { view, findings } = buildRoadmapView(roadmap, pages);
  assert.deepEqual(findings, []);
  assert.equal(JSON.stringify(view, null, 2), read('roadmap-view.json'));
});

test('표본마다 기대 결과가 있습니다', () => {
  assert.deepEqual(Object.keys(expected).sort(), cases.map((c) => c.name).sort());
});

for (const c of cases) {
  test(`검사 문장이 f1d89ff와 같습니다: ${c.name}`, () => {
    const mutated = applyOps(roadmap, pages, c.ops);
    const { findings } = buildRoadmapView(mutated.roadmap, mutated.pages);
    const as = (level: 'error' | 'warning') =>
      findings.filter((f) => f.level === level).map((f) => ({ file: f.file ?? ROADMAP_FILE, message: f.message }));
    assert.deepEqual(as('error'), expected[c.name].errors);
    assert.deepEqual(as('warning'), expected[c.name].warnings);
  });
}

test('규칙 번호가 정책안 12.6의 대응표를 따릅니다', () => {
  const rules = new Map<string, string>();
  for (const c of cases) {
    const mutated = applyOps(roadmap, pages, c.ops);
    for (const f of buildRoadmapView(mutated.roadmap, mutated.pages).findings) rules.set(f.message, f.rule);
  }
  const ruleOf = (pattern: RegExp) => [...rules].filter(([message]) => pattern.test(message)).map(([, rule]) => rule);
  const all = (pattern: RegExp, rule: string) => {
    const found = ruleOf(pattern);
    assert.ok(found.length > 0, `${pattern}에 맞는 문장이 표본에 없습니다`);
    assert.deepEqual([...new Set(found)], [rule], `${pattern}`);
  };
  all(/^nodes\.\d+\.x — |^edges\.\d+\.type — /, 'N-1');
  all(/ID ".*"가 두 번 있습니다/, 'N-2');
  all(/의 (from|to) ".*" 노드가 없습니다/, 'E-1');
  all(/phase 노드가 (두 개입니다|없습니다)/, 'N-3');
  all(/작업 단계 페이지가 없습니다|로드맵에 이 작업 단계 노드가 없습니다/, 'N-5');
  all(/가 phase 노드가 아닙니다/, 'N-6');
  all(/단계에 있지만 페이지의 phase는/, 'N-7');
  all(/order .*가 겹칩니다/, 'N-8');
  all(/밖으로 나갑니다/, 'G-1');
  all(/"와 ".*"가 겹칩니다/, 'G-2');
  all(/순환이 생깁니다/, 'E-6');
  all(/branch 엣지가 2개 이상/, 'N-9');
  all(/진행 흐름으로 닿지 않습니다/, 'E-7');
});
