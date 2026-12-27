/**
 * 로드맵 확장 검사 S·M·K·Q(로드맵 편집기 정책안 12.5)의 규칙 표본: 통과하는 표본 하나를 두고, 규칙마다 그것을 어기게 바꿔 봅니다.
 * 실행: pnpm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { roadmapSchema, type RoadmapFile } from '@dsl/schema';
import { methodParamSchema, vocabSchema } from '@dsl/schema/extension';
import { buildRoadmapView } from '../src/index.ts';
import { checkExtension, combinationCount, type ExtensionInput, type ExtensionPage } from '../src/extension.ts';
import { methodFitness } from '../src/fitness.ts';

const REPO = new URL('../../../', import.meta.url);
const VOCAB = JSON.parse(fs.readFileSync(new URL('content/roadmap/vocab.json', REPO), 'utf8'));
const ROADMAP = JSON.parse(fs.readFileSync(new URL('./fixtures/crisp-dm.json', import.meta.url), 'utf8'));
const PAGES = JSON.parse(fs.readFileSync(new URL('./fixtures/pages.json', import.meta.url), 'utf8')) as Record<string, ExtensionPage>;
const DIR = 'content/kb/methods';

// 표본을 어기게 바꾸려고 모양을 느슨하게 둡니다.
type Loose = { roadmap: any; vocab: any; pages: any[]; recipes: { file: string; data: any }[]; base?: any };

const family = (id: string, folder: string) => ({ id, type: 'family', title: id, status: 'published', file: `${DIR}/${folder}/index.mdx`, props: { order: 1 } });
const body = {
  sections: ['한눈에 보기', '언제 쓰고, 언제 쓰지 말아야 하나', '데이터 조건', '주요 파라미터', '결과 해석', '흔한 실수', '코드'].map((title) => ({ title, empty: false })),
  blocks: ['summary', 'params', 'interpret'],
  interpretText: '미탐 비용이 큼이면 재현율을 보고, 범주 불균형이면 정확도만 보지 않습니다.',
  notebookCells: 1,
  collectionView: false,
};
const param = (name: string) => ({ name, type: 'int', default: 1, range: [1, 9], advice: { imbalanced: { reason: '까닭' } } });
const model = (id: string, extra: Record<string, unknown> = {}) => ({
  id, type: 'method', title: id, status: 'published', file: `${DIR}/ml/classification/${id}.mdx`, body,
  props: {
    role: 'model', problem: 'classification', target: ['binary'], features: { native: ['continuous'], with_prep: { nominal: 'fam-encoding' } }, requires: ['no-missing'],
    fit: true, params: ['a', 'b', 'c'].map(param), impl: { python: 'sklearn.x.Y' }, sources: ['https://example.org'], ...extra,
  },
});
const slot = (extra: Record<string, unknown> = {}) => ({ id: 'algorithm', title: '학습 알고리즘', role: 'model', accepts: ['fam-ml'], modes: ['single', 'variants'], max: 3, consumes: ['split'], produces: ['model'], ...extra });
const splitSlot = (extra: Record<string, unknown> = {}) => ({ id: 'validation', title: '검증 설계', role: 'split', accepts: ['fam-split'], modes: ['single'], produces: ['split'], ...extra });

function sample(): Loose {
  const roadmap = structuredClone(ROADMAP);
  roadmap.nodes.find((n: any) => n.id === 'mo-build-model').slots = [slot()];
  roadmap.nodes.find((n: any) => n.id === 'mo-generate-test-design').slots = [splitSlot()];
  const splitter = (id: string) => ({ ...model(id, { role: 'split', problem: undefined, target: undefined, features: undefined, fit: undefined, params: [] }), file: `${DIR}/split/${id}.mdx` });
  const tasks = roadmap.nodes.filter((n: any) => n.type === 'task' && !n.optional);
  return {
    roadmap,
    vocab: structuredClone(VOCAB),
    pages: [
      ...Object.values(PAGES).map((p) => ({ id: p.id, type: p.type, title: p.title, status: p.status, file: p.file, props: p.props })),
      family('fam-ml', 'ml'), family('fam-classification', 'ml/classification'), family('fam-split', 'split'), family('fam-encoding', 'encoding'),
      model('knn'), model('tree'), splitter('holdout'), splitter('k-fold'),
      { ...model('one-hot', { role: 'transform', problem: undefined, target: undefined, features: { native: ['nominal'] }, ensures: ['encoded'] }), file: `${DIR}/encoding/one-hot.mdx` },
    ],
    recipes: [{
      file: 'content/roadmap/recipes/recipe-a.json',
      data: {
        kind: 'dsl.recipe', schemaVersion: 1, id: 'recipe-a', title: '가', basedOn: { roadmap: 'crisp-dm', roadmapVersion: roadmap.version },
        contexts: ['imbalanced'], dataProfile: { target: { kind: 'binary' }, features: { continuous: 2 }, missingRate: 0 },
        steps: tasks.map((t: any, i: number) => ({
          key: `s${i}`, task: t.id,
          choices: t.id === 'mo-build-model' ? { algorithm: { mode: 'variants', options: [{ method: 'knn', params: { a: 3 } }, { method: 'tree' }] } }
            : t.id === 'mo-generate-test-design' ? { validation: { mode: 'single', options: [{ method: 'holdout' }] } } : {},
        })),
        comparison: { seeds: [1, 2] },
      },
    }],
  };
}
const run = (s: Loose) => {
  const roadmap = roadmapSchema.parse(s.roadmap) as RoadmapFile;
  return checkExtension({ ...(s as unknown as ExtensionInput), roadmap });
};
/** 표본을 바꾼 뒤의 오류·경고(알림 빼고) */
const found = (change: (s: Loose) => void) => {
  const s = sample();
  change(s);
  return run(s).findings.filter((f) => f.level !== 'notice').map((f) => `${f.level}:${f.rule}`);
};
const page = (s: Loose, id: string) => s.pages.find((p) => p.id === id);
const taskNode = (s: Loose, id: string) => s.roadmap.nodes.find((n: any) => n.id === id);
const recipe = (s: Loose) => s.recipes[0]!.data;
const step = (s: Loose, task: string) => recipe(s).steps.find((x: any) => x.task === task);
/** 기준을 지금 표본으로 두고 바꿈 */
const fromBase = (change: (s: Loose) => void) => found((s) => { s.base = { ...structuredClone(sample()), roadmap: roadmapSchema.parse(sample().roadmap) }; change(s); });

test('통과하는 표본에는 오류·경고가 없고 카탈로그가 방법·방법군·슬롯을 잇습니다', () => {
  const s = sample();
  const { findings, catalog } = run(s);
  assert.deepEqual(findings.filter((f) => f.level !== 'notice'), []);
  assert.deepEqual(findings.map((f) => f.rule).sort(), []);
  assert.deepEqual(catalog.families.find((f) => f.id === 'fam-classification'), { id: 'fam-classification', title: 'fam-classification', status: 'published', order: 1, parent: 'fam-ml', folder: 'ml/classification' });
  assert.deepEqual(catalog.methods.find((m) => m.id === 'knn')?.families, ['fam-classification', 'fam-ml']);
  assert.deepEqual(catalog.slots.map((x) => [x.id, x.published]), [['mo-generate-test-design.validation', ['holdout', 'k-fold']], ['mo-build-model.algorithm', ['knn', 'tree']]]);
});

test('확장이 비어 있으면 아무것도 알리지 않습니다(어휘 파일이 없어도 됨)', () => {
  assert.deepEqual(checkExtension({ roadmap: roadmapSchema.parse(ROADMAP) as RoadmapFile, pages: [], recipes: [] }).findings, []);
});

test('저장소의 어휘 파일이 정책안 9.1의 묶음과 차례를 따릅니다', () => {
  assert.equal(vocabSchema.safeParse(VOCAB).success, true);
  assert.deepEqual(Object.keys(VOCAB), ['var_types', 'target_kinds', 'problems', 'roles', 'data_conditions', 'contexts', 'artifacts']);
  // 처음 정한 맥락 여덟은 지우거나 차례를 바꾸지 않습니다(9.3, K-2). 뒤에 더하는 것은 콘텐츠의 일이라 수를 고정하지 않습니다.
  assert.deepEqual(VOCAB.contexts.slice(0, 8).map((c: { key: string }) => c.key), [
    'fn-costly', 'fp-costly', 'imbalanced', 'explainability-required', 'realtime-inference', 'small-data', 'high-dimensional', 'concept-drift',
  ]);
});

test('S-1: 슬롯의 모르는 필드와 틀린 모양은 로드맵 검사에서 S-1로 나옵니다', () => {
  const roadmap = structuredClone(ROADMAP);
  roadmap.nodes.find((n: any) => n.id === 'mo-build-model').slots = [slot({ mode: 'single' })];
  assert.deepEqual([...new Set(buildRoadmapView(roadmap, PAGES as never).findings.map((f) => f.rule))], ['S-1']);
});

const RULES: [string, string, (s: Loose) => void][] = [
  ['S-1', 'error:S-1', (s) => { taskNode(s, 'mo-build-model').slots.push(slot()); }],
  ['S-2 역할이 어휘에 없음', 'error:S-2', (s) => { taskNode(s, 'mo-build-model').slots[0].consumes = ['nothing']; }],
  ['S-2 없는 방법군', 'error:S-2', (s) => { taskNode(s, 'mo-build-model').slots[0].accepts.push('fam-none'); }],
  ['S-2 accepts가 빔', 'error:S-2', (s) => { taskNode(s, 'mo-build-model').slots[0].accepts = []; }],
  ['S-3', 'error:S-3', (s) => { taskNode(s, 'mo-build-model').slots[0].accepts.push('fam-encoding'); }],
  ['S-4 min이 max보다 큼', 'error:S-4', (s) => { taskNode(s, 'mo-build-model').slots[0].min = 4; }],
  ['S-4 single인데 max 2', 'error:S-4', (s) => { taskNode(s, 'mo-generate-test-design').slots[0].max = 2; }],
  ['S-5', 'error:S-5', (s) => { taskNode(s, 'mo-generate-test-design').slots[0].modes = ['single', 'set']; }],
  ['S-7', 'warning:S-7', (s) => { page(s, 'k-fold').status = 'draft'; }],
  ['M-1 방법군', 'error:M-1', (s) => { s.pages.push(family('classification', 'ml/other')); }],
  ['M-1 방법', 'error:M-1', (s) => { s.pages.push(model('fam-x')); }],
  ['M-2 어휘', 'error:M-2', (s) => { page(s, 'knn').props.requires = ['clean']; }],
  ['M-2 with_prep', 'error:M-2', (s) => { page(s, 'knn').props.features.with_prep.ordinal = 'fam-none'; }],
  ['M-2 이론', 'error:M-2', (s) => { page(s, 'fam-ml').props.theory = 'no-such-theory'; }],
  ['M-3 폴더', 'error:M-3', (s) => { s.pages = s.pages.filter((p) => p.id !== 'fam-classification'); }],
  ['M-3 맨 위', 'error:M-3', (s) => { page(s, 'tree').file = `${DIR}/tree.mdx`; }],
  ['M-6 절', 'error:M-6', (s) => { page(s, 'knn').body = { ...body, sections: body.sections.slice(1) }; }],
  ['M-6 맥락', 'error:M-6', (s) => { page(s, 'knn').body = { ...body, interpretText: '범주 불균형' }; }],
  ['M-6 파라미터', 'error:M-6', (s) => { page(s, 'knn').props.params.pop(); }],
  ['M-6 requires', 'error:M-6', (s) => { delete page(s, 'knn').props.requires; }],
  ['M-7', 'warning:M-7', (s) => { s.pages.push({ ...model('draft-one', { fit: undefined }), status: 'draft' }); }],
  ['M-8', 'warning:M-8', (s) => { page(s, 'fam-ml').body = { ...body, collectionView: true }; }],
  ['M-9', 'warning:M-9', (s) => { s.pages.push(family('fam-empty', 'empty')); }],
  ['K-1 모양', 'error:K-1', (s) => { s.vocab.roles.push({ key: '모델', label: '가', description: '나' }); }],
  ['K-1 겹침', 'error:K-1', (s) => { s.vocab.roles.push({ ...s.vocab.roles[0] }); }],
  ['K-1 없음', 'error:K-1', (s) => { s.vocab = undefined; }],
  ['K-4', 'warning:K-4', (s) => { s.vocab.contexts.find((v: any) => v.key === 'imbalanced').deprecated = true; }],
  ['K-5', 'error:K-5', (s) => { Object.assign(s.vocab.artifacts[0], { deprecated: true, replaced_by: 'none' }); }],
  ['Q-1', 'error:Q-1', (s) => { recipe(s).kind = 'dsl.sequence'; }],
  ['Q-1 파일 이름', 'error:Q-1', (s) => { recipe(s).id = 'recipe-b'; }],
  ['Q-2 없는 방법', 'error:Q-2', (s) => { step(s, 'mo-build-model').choices.algorithm.options[0].method = 'nope'; }],
  ['Q-2 공개 전', 'error:Q-2', (s) => { page(s, 'tree').status = 'review'; }],
  ['Q-2 다른 방법군', 'error:Q-2', (s) => { step(s, 'mo-build-model').choices.algorithm.options[0] = { method: 'holdout' }; }],
  ['Q-3 방식', 'error:Q-3', (s) => { step(s, 'mo-build-model').choices.algorithm.mode = 'set'; }],
  ['Q-3 비움', 'error:Q-3', (s) => { step(s, 'mo-build-model').choices = {}; }],
  ['Q-4 목표', 'error:Q-4', (s) => { recipe(s).dataProfile.target.kind = 'continuous'; }],
  ['Q-4 유형', 'error:Q-4', (s) => { recipe(s).dataProfile.features.ordinal = 1; }],
  ['Q-5', 'warning:Q-5', (s) => { recipe(s).comparison.seeds = Array.from({ length: 13 }, (_, i) => i); }],
  ['Q-6', 'error:Q-6', (s) => { recipe(s).comparison.seeds = Array.from({ length: 51 }, (_, i) => i); }],
  ['Q-7 산출물', 'error:Q-7', (s) => {
    const steps = recipe(s).steps;
    const [a, b] = ['mo-generate-test-design', 'mo-build-model'].map((t) => steps.findIndex((x: any) => x.task === t));
    [steps[a!], steps[b!]] = [steps[b!], steps[a!]];
  }],
  ['Q-7 되돌아가기', 'error:Q-7', (s) => { recipe(s).steps.push({ key: 'z1', task: 'mo-assess-model', choices: {} }); }],
  ['Q-8', 'warning:Q-8', (s) => { recipe(s).steps = recipe(s).steps.filter((x: any) => x.task !== 'de-review-project'); }],
  ['Q-9', 'error:Q-9', (s) => { recipe(s).basedOn.roadmapVersion += 1; }],
  ['Q-10', 'warning:Q-10', (s) => { Object.assign(page(s, 'tree'), { status: 'deprecated', replacedBy: 'knn' }); }],
];
for (const [name, want, change] of RULES) {
  test(`${name}: ${want}`, () => {
    const got = found(change);
    assert.ok(got.includes(want), `나온 것: ${got.join(', ') || '없음'}`);
  });
}

test('기준과 견주는 규칙: K-2, K-3, S-6, M-1(id 바꾸기), M-5는 기준을 넘길 때만 나옵니다', () => {
  assert.deepEqual(fromBase(() => {}), []);
  const removeContext = (s: Loose) => { s.vocab.contexts = s.vocab.contexts.filter((v: any) => v.key !== 'small-data'); };
  assert.deepEqual(fromBase(removeContext), ['error:K-2']);
  assert.deepEqual(found(removeContext), []);
  const deprecate = (s: Loose) => { s.vocab.contexts.find((v: any) => v.key === 'small-data').deprecated = true; page(s, 'knn').props.contexts = { 'small-data': 'prefer' }; };
  assert.deepEqual(fromBase(deprecate), ['error:K-3']);
  assert.deepEqual(found(deprecate), ['warning:K-4']);
  assert.ok(fromBase((s) => { taskNode(s, 'mo-build-model').slots = []; }).includes('error:S-6'));
  assert.ok(fromBase((s) => { Object.assign(page(s, 'k-fold'), { id: 'cross-validation' }); }).includes('error:M-1'));
  assert.deepEqual(fromBase((s) => { Object.assign(page(s, 'k-fold'), { id: 'cross-validation', formerIds: ['k-fold'] }); }), []);
  assert.ok(fromBase((s) => { s.pages = s.pages.filter((p) => p.id !== 'tree'); }).includes('error:M-5'));
});

test('알림: M-10, Q-11(옛 id로 읽음), Q-12(값을 배우는 변환)', () => {
  const s = sample();
  delete page(s, 'knn').props.impl;
  page(s, 'tree').formerIds = ['old-tree'];
  step(s, 'mo-build-model').choices.algorithm.options[1].method = 'old-tree';
  recipe(s).dataProfile.features.nominal = 1;
  taskNode(s, 'dp-clean-data').slots = [slot({ id: 'encoding', role: 'transform', accepts: ['fam-encoding'], consumes: [], produces: [] })];
  step(s, 'dp-clean-data').choices = { encoding: { mode: 'single', options: [{ method: 'one-hot' }] } };
  const { findings } = run(s);
  assert.deepEqual(findings.filter((f) => f.level === 'error'), []);
  assert.deepEqual([...new Set(findings.filter((f) => f.level === 'notice').map((f) => f.rule))].sort(), ['M-10', 'Q-11', 'Q-12']);
});

test('되돌아가기: 로드맵의 feedback(모델링 → 데이터 준비)을 따르면 통과하고, 단계 안에서 처음 하는 작업의 차례는 바꿔도 됩니다', () => {
  assert.deepEqual(found((s) => {
    const steps = recipe(s).steps;
    const at = steps.findIndex((x: any) => x.task === 'mo-assess-model');
    steps.splice(at + 1, 0, { key: 'again', task: 'dp-clean-data', choices: {} });
  }), []);
  assert.deepEqual(found((s) => {
    const steps = recipe(s).steps;
    const at = steps.findIndex((x: any) => x.task === 'du-describe-data');
    [steps[at], steps[at + 1]] = [steps[at + 1], steps[at]];
  }), []);
});

test('뺀 필수 작업은 까닭을 적으면 통과합니다', () => {
  assert.deepEqual(found((s) => {
    recipe(s).steps = recipe(s).steps.filter((x: any) => x.task !== 'de-review-project');
    recipe(s).omitted = [{ task: 'de-review-project', reason: '연습용이라 회고를 하지 않음' }];
  }), []);
});

test('조합 수: variants의 곱 × 시드, set은 늘리지 않음, selected는 고른 조합 수', () => {
  const option = { method: 'm' };
  const steps = [{ key: 's1', task: 't', choices: { a: { mode: 'variants', options: [option, option] }, b: { mode: 'set', options: [option, option, option] }, c: { mode: 'variants', options: [option, option, option] } } }];
  assert.equal(combinationCount({ steps, comparison: { strategy: 'full', seeds: [1] } } as never), 6);
  assert.equal(combinationCount({ steps, comparison: { strategy: 'selected', combinations: [{ 's1.a': 0 }], seeds: [1, 2] } } as never), 2);
});

test('적합성(8.7): 적합, 준비 필요, 부적합과 까닭', () => {
  const knn = { target: ['binary'], features: { native: ['continuous'], with_prep: { nominal: 'fam-encoding' } }, requires: ['no-missing', 'scaled'] };
  const profile = { target: { kind: 'binary' }, features: { continuous: 3, nominal: 2 }, missingRate: 0 };
  assert.deepEqual(methodFitness(knn, profile), { badge: 'prep', unsupported: [], prep: { nominal: 'fam-encoding' }, missing: ['scaled'] });
  assert.equal(methodFitness(knn, profile, { satisfied: new Set(['no-missing', 'scaled']), families: new Set(['fam-encoding']) }).badge, 'fit');
  assert.equal(methodFitness(knn, { ...profile, target: { kind: 'count' } }).target, 'count');
  // 변환은 일부 변수에만 쓰므로 받지 않는 유형이 섞여 있어도 됩니다.
  const oneHot = { role: 'transform', features: { native: ['nominal'] } };
  assert.equal(methodFitness(oneHot, profile).badge, 'fit');
  assert.equal(methodFitness(oneHot, { ...profile, features: { continuous: 3 } }).badge, 'unfit');
  assert.deepEqual(methodFitness(knn, { ...profile, features: { ordinal: 1, nominal: 0 } }).unsupported, ['ordinal']);
});

test('파라미터: 기본값이 범위·선택지·형식과 맞아야 합니다', () => {
  const ok = (p: unknown) => methodParamSchema.safeParse(p).success;
  assert.ok(ok({ name: 'k', type: 'int', default: 5, range: [1, null] }));
  assert.ok(ok({ name: 'max_depth', type: 'int', default: null, range: [1, null] }));
  assert.ok(!ok({ name: 'k', type: 'int', default: 0, range: [1, 50] }));
  assert.ok(!ok({ name: 'k', type: 'int', default: 1.5 }));
  assert.ok(!ok({ name: 'w', type: 'enum', default: 'x', options: ['a'] }));
  assert.ok(!ok({ name: 'w', type: 'enum' }));
  assert.ok(!ok({ name: 'w', type: 'bool', range: [0, 1] }));
});
