/**
 * 레시피·시퀀스를 고치는 계산(@dsl/validate/sequence, 로드맵 편집기 정책안 10절)의 시험. 고친 결과가 저장소 검사(Q)를 지나는지 함께 봅니다.
 * 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { roadmapSchema } from '@dsl/schema';
import { recipeSchema, type Recipe, type RoadmapSlot } from '@dsl/schema/extension';
import { sequenceJsonSchema } from '@dsl/schema/sequence-json';
import { buildRoadmapView, type RoadmapPage } from '../src/index.ts';
import { checkExtension, type ExtensionPage } from '../src/extension.ts';
import { fitnessReasons, methodFitness } from '../src/fitness.ts';
import {
  addBack, adviceFor, allCombos, backTasks, combinationCount, duplicateOption, executionPlan, fitnessStates, methodsFor, missingTasks, moveProblem, moveStep, paramFromText, parseSeeds, refreshSequence, removeStep, restoreTask, sequenceId, sequenceTasks, setMode, setParam,
  setStrategy, startSteps, toggleCombo, toggleMethod, unfilledSlots, type MethodInfo,
} from '../src/sequence.ts';
import { explainFinding, type ExplainContext } from '../src/sequence-problems.ts';

const read = (file: string) => JSON.parse(fs.readFileSync(new URL(file, import.meta.url), 'utf8'));
const PAGES = read('./fixtures/pages.json') as Record<string, ExtensionPage & RoadmapPage>;
const VOCAB = read('../../../content/roadmap/vocab.json');
const SLOT: RoadmapSlot = { id: 'algorithm', title: '학습 알고리즘', role: 'model', accepts: ['fam-ml'], modes: ['single', 'variants'], min: 1, max: 5, consumes: ['dataset'], produces: ['model'] };
const PREP: RoadmapSlot = { id: 'format', title: '변수 준비', role: 'transform', accepts: ['fam-prep'], modes: ['set'], min: 0, max: 3, consumes: ['dataset'], produces: ['dataset'] };
const raw = read('./fixtures/crisp-dm.json');
for (const node of raw.nodes) {
  if (node.id === 'mo-build-model') node.slots = [SLOT];
  if (node.id === 'dp-construct-data') node.slots = [PREP];
}
const FILE = roadmapSchema.parse(raw);
const TASKS = sequenceTasks(FILE, buildRoadmapView(raw, PAGES).view!);
const info = (id: string, family: string, data: Record<string, unknown>): [string, MethodInfo] => [id, { id, title: id, status: 'published', data, families: [family] }];
const METHODS = new Map([
  info('one', 'fam-ml', { role: 'model', problem: 'classification', target: ['binary'], features: { native: ['continuous'], with_prep: { nominal: 'fam-prep' } }, requires: ['no-missing'], fit: true }),
  info('two', 'fam-ml', { role: 'model', problem: 'classification', target: ['binary'], features: { native: ['continuous', 'nominal'] }, requires: [], fit: true }),
  info('fill', 'fam-prep', { role: 'transform', features: { native: ['continuous', 'nominal'] }, requires: [], ensures: ['no-missing'], fit: true }),
]);
const family = (id: string, folder: string): ExtensionPage => ({ id, type: 'family', title: id, status: 'published', file: `content/kb/methods/${folder}/index.mdx`, props: { order: 1 } });
const EXTRA: ExtensionPage[] = [
  family('fam-ml', 'ml'),
  family('fam-prep', 'prep'),
  ...[...METHODS.values()].map((m): ExtensionPage => ({ id: m.id, type: 'method', title: m.title, status: 'draft', file: `content/kb/methods/${m.families[0] === 'fam-ml' ? 'ml' : 'prep'}/${m.id}.mdx`, props: m.data })),
];

const recipe = (): Recipe =>
  recipeSchema.parse({
    kind: 'dsl.recipe', schemaVersion: 1, id: 'recipe-test', title: '시험', basedOn: { roadmap: FILE.id, roadmapVersion: FILE.version },
    dataProfile: { target: { kind: 'binary' }, features: { continuous: 3, nominal: 1 }, missingRate: 0.1 },
    steps: TASKS.filter((t) => !t.optional).map((t, i) => ({ key: `s${i + 1}`, task: t.id })),
    comparison: { seeds: [42] },
  });
/** 저장소 검사의 Q 오류. 시험의 방법은 공개 전이라 Q-2의 그 문장만 뺍니다. */
const errors = (data: Recipe) =>
  checkExtension({ roadmap: FILE, vocab: VOCAB, pages: [...Object.values(PAGES), ...EXTRA], recipes: [{ file: 'content/roadmap/recipes/recipe-test.json', data }] })
    .findings.filter((f) => f.level === 'error' && f.rule.startsWith('Q') && !f.message.includes('공개 상태가 아닙니다'))
    .map((f) => f.rule);
const keyOf = (r: Recipe, task: string) => r.steps.find((s) => s.task === task)!.key;

test('작업은 단계와 차례 순서대로이고 슬롯을 갖습니다', () => {
  assert.equal(TASKS.length, 24);
  assert.deepEqual(TASKS.map((t) => t.phaseIndex), [...TASKS.map((t) => t.phaseIndex)].sort());
  assert.deepEqual(TASKS.filter((t) => t.slots.length).map((t) => t.id), ['dp-construct-data', 'mo-build-model']);
});

test('방법을 고르고 견주면 조합이 늘고, 넘긴 레시피는 바뀌지 않습니다', () => {
  const start = recipe();
  const key = keyOf(start, 'mo-build-model');
  assert.deepEqual(unfilledSlots(start, TASKS), [`${key}.algorithm`]);
  assert.deepEqual(errors(start), ['Q-3']);
  const one = toggleMethod(start, key, SLOT, 'one');
  const both = toggleMethod(one, key, SLOT, 'two');
  assert.deepEqual(start, recipe());
  assert.equal(both.id, 'recipe-test');
  assert.equal(both.steps.find((s) => s.key === key)!.choices.algorithm!.mode, 'variants');
  assert.equal(combinationCount(both), 2);
  assert.deepEqual(errors(both), []);
  const three = setParam(duplicateOption(both, key, 'algorithm', 0), key, 'algorithm', 1, 'k', 3);
  assert.equal(allCombos(three).length, 3);
  const some = toggleCombo(setStrategy(three, 'selected'), { [`${key}.algorithm`]: 0 });
  assert.equal(combinationCount(some), 2);
  // 방법을 빼도 고른 조합은 남은 같은 방법을 가리킵니다.
  assert.deepEqual(toggleMethod(some, key, SLOT, 'two').comparison.combinations, [{ [`${key}.algorithm`]: 1 }]);
  assert.equal(setMode(some, key, 'algorithm', 'single').comparison.strategy, 'full');
});

test('같은 단계 안에서만 옮기고, 앞 단계로는 로드맵에 길이 있을 때만 돌아갑니다(Q-7)', () => {
  const start = toggleMethod(recipe(), keyOf(recipe(), 'mo-build-model'), SLOT, 'one');
  const first = keyOf(start, 'dp-select-data');
  assert.equal(moveProblem(FILE, TASKS, start, first, 1), null);
  assert.deepEqual(errors(moveStep(start, first, 1)), []);
  assert.match(moveProblem(FILE, TASKS, start, first, -1)!, /되돌아가 다시 하기/);
  const assess = keyOf(start, 'mo-assess-model');
  const back = backTasks(FILE, TASKS, start, assess).map((t) => t.id);
  assert.ok(back.includes('dp-clean-data') && !back.includes('bu-assess-situation'));
  for (const task of back) assert.deepEqual(errors(addBack(start, assess, task)), [], task);
  assert.deepEqual(errors(addBack(start, assess, 'bu-assess-situation')), ['Q-7']);
});

test('필수 작업을 빼면 까닭을 남기고, 다시 넣으면 제자리로 갑니다(Q-8)', () => {
  const start = recipe();
  const less = removeStep(start, TASKS, keyOf(start, 'dp-clean-data'), '이미 정제함');
  assert.equal(missingTasks(less, TASKS).find((m) => m.task.id === 'dp-clean-data')!.reason, '이미 정제함');
  const again = restoreTask(less, TASKS, 'dp-clean-data');
  assert.deepEqual(again.steps.map((s) => s.task), start.steps.map((s) => s.task));
  assert.equal(again.omitted, undefined);
});

test('앞 작업이 채운 조건을 보고, 값을 배우는 준비는 모델 쪽으로 옮깁니다(8.7, 10.4)', () => {
  const start = recipe();
  const model = keyOf(start, 'mo-build-model');
  const prep = keyOf(start, 'dp-construct-data');
  const plain = toggleMethod(start, model, SLOT, 'one');
  const fitAt = (r: Recipe) => methodFitness(METHODS.get('one')!.data, r.dataProfile, fitnessStates(r, TASKS, METHODS).get(`${model}.algorithm`));
  assert.equal(fitAt(plain).badge, 'prep');
  const label = (_group: string, key: string) => key;
  assert.deepEqual(fitnessReasons(fitAt(plain), label, (id) => id), ['nominal 변수는 "fam-prep" 먼저', '먼저 채울 조건: no-missing']);
  const ready = toggleMethod(plain, prep, PREP, 'fill');
  assert.equal(fitAt(ready).badge, 'fit');
  const plan = executionPlan(ready, TASKS, METHODS);
  assert.deepEqual(plan.pipeline.map((p) => [p.slot, p.moved]), [['format', true], ['algorithm', false]]);
  assert.deepEqual(plan.before, []);
  assert.deepEqual(methodsFor(SLOT, METHODS).map((m) => m.id), ['one', 'two']);
});

test('파라미터와 시드는 형식과 범위를 봅니다', () => {
  const param = { name: 'k', type: 'int', default: 5, range: [1, 50], advice: { imbalanced: { value: 15, reason: '까닭' } } } as Parameters<typeof paramFromText>[0];
  assert.deepEqual(paramFromText(param, '15'), { value: 15 });
  assert.deepEqual(paramFromText(param, ' '), { value: undefined });
  for (const wrong of ['1.5', '99', 'x']) assert.ok('problem' in paramFromText(param, wrong), wrong);
  assert.equal(adviceFor([param], ['imbalanced'], {}).length, 1);
  assert.equal(adviceFor([param], ['imbalanced'], { k: 15 }).length, 0);
  assert.deepEqual(parseSeeds('42, 7 42'), { seeds: [42, 7] });
  assert.ok('problem' in parseSeeds('1.5'));
});

test('시퀀스 파일의 공개 스키마는 kind를 dsl.sequence로 정합니다', () => {
  const schema = sequenceJsonSchema() as { $id: string; properties: { kind: { const: string } } };
  assert.equal(schema.$id, 'dsl-sequence.schema.json');
  assert.equal(schema.properties.kind.const, 'dsl.sequence');
});

test('시퀀스 id는 seq-와 ULID이고, 새 시퀀스는 필수 작업만 담습니다(10.5)', () => {
  const id = sequenceId(Date.UTC(2026, 11, 27), Uint8Array.from({ length: 16 }, (_, i) => i * 17));
  assert.match(id, /^seq-[0-9A-HJKMNP-TV-Z]{26}$/);
  assert.equal(sequenceId(0, new Uint8Array(16)), `seq-${'0'.repeat(26)}`);
  assert.ok(sequenceId(1000, new Uint8Array(16)) < sequenceId(2000, new Uint8Array(16)));
  const steps = startSteps(TASKS);
  assert.deepEqual(steps.map((step) => step.task), TASKS.filter((task) => !task.optional).map((task) => task.id));
  assert.equal(new Set(steps.map((step) => step.key)).size, steps.length);
});

test('지금 라이브러리에 맞추면 이름이 바뀐 방법과 기준 판을 바꾸고, 바꿀 것이 없으면 그대로입니다(10.5)', () => {
  const start = recipe();
  const model = keyOf(start, 'mo-build-model');
  const old = toggleMethod(start, model, SLOT, 'one');
  const version = old.basedOn.roadmapVersion;
  const same = refreshSequence(old, version, new Map());
  assert.equal(same.body, old);
  const next = refreshSequence(old, version + 1, new Map([['one', 'two']]));
  assert.equal(next.body.basedOn.roadmapVersion, version + 1);
  assert.deepEqual(next.renamed, [{ from: 'one', to: 'two' }]);
  assert.equal(next.body.steps.find((step) => step.key === model)!.choices.algorithm!.options[0]!.method, 'two');
});

test('검사 문장을 까닭과 할 일로 바꿉니다(12.7, 13.5)', () => {
  const start = recipe();
  const key = keyOf(start, 'mo-build-model');
  const task = TASKS.find((item) => item.id === 'mo-build-model')!;
  const context: ExplainContext = { tasks: TASKS, methods: METHODS, phaseTitle: () => '모델링', noMethod: '기다리세요.', unpublished: '바꾸세요.' };
  const empty = { rule: 'Q-3', message: `단계 ${key}(mo-build-model)의 슬롯 "mo-build-model.algorithm"에서 1개 이상 골라야 합니다` };
  assert.deepEqual(explainFinding(empty, start, context), { what: '"학습 알고리즘"에 쓸 방법을 아직 고르지 않았습니다.', todo: `"모델링" 단계의 "${task.title}"에서 "학습 알고리즘" 아래의 방법을 1개 이상 켜세요.` });
  assert.equal(explainFinding(empty, start, { ...context, methods: new Map() }).todo, '기다리세요.');
  assert.match(explainFinding({ rule: 'Q-6', message: '조합이 너무 많습니다' }, start, context).todo!, /견줄 조합/);
});
