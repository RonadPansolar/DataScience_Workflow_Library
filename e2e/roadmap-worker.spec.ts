/**
 * 작업자 모드 시험(로드맵 편집기 정책안 24.9, 구축 5-4). 바꾼 빌드에서만 돌립니다(.github/workflows/equivalence.yml).
 *
 *  1. 같은 키: Delete(정본 노드 숨기기, 내 노드 지우기), F2(내 노드 고치기), Ctrl/⌘+Z·Y·Shift+Z      → 24.9의 1
 *  2. 작업자 편집을 밖으로 보내지 않음(요청은 모두 같은 사이트의 받기 GET·HEAD)                                  → 24.9의 2 (빌드 결과 검사는 scripts/check-site-safety.ts)
 *  3. 내보낸 파일을 다른 브라우저에서 가져오면 같은 화면                                              → 24.9의 4
 *  4. 판이 다른 파일은 사라진 대상만 빠지고 뺀 항목 목록이 보임                                       → 24.9의 5
 *  5. 키보드만으로 내 판단 노드와 내 연결선, axe 위반 없음                                            → 24.9의 7
 *  6. 편집 부품은 편집을 시작할 때 불러옴                                                             → 24.9의 8 (속도는 first-load.spec.ts)
 *  6-1. 화살표 모양 고치기(16.9): 자동 방향, 끌기, 끌지 않는 단추, 되돌리기, 파일. 파일 고르기 단추와 끌어 놓기
 *  7. schema 1 → 2 변환, 판이 바뀌면 초기화 전에 파일로 내보내기를 권함                                → 24.4, 24.5, 11.3
 * 24.9의 3(새로 고쳐도 남고 새 탭은 정본)은 roadmap-session.spec.ts가 기준 빌드와 함께 봅니다.
 * 24.9의 6(관리자 모드로 가져오기)은 편집기 저장소의 시험이 이 시험이 내보낸 모양의 파일로 봅니다.
 */
import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { OTHER_VERSION, VERSION } from './roadmap-data';

const SESSION_KEY = 'dsl:roadmap:crisp-dm:session';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

type Overlay = {
  positions: Record<string, { x: number; y: number; p: string }>;
  hidden: { nodes: string[]; edges: string[] };
  nodes: Record<string, unknown>[];
  edges: { id: string; type: string; from: string; to: string; label?: string }[];
};

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

async function openRoadmap(page: Page, tasks = 24) {
  await page.goto('/roadmap/');
  await expect(page.locator('.react-flow__node-task')).toHaveCount(tasks);
  await page.getByRole('button', { name: '전체 보기' }).click();
  await page.waitForTimeout(400);
}

async function stored(page: Page): Promise<{ schema: number; roadmapVersion: number; present: Overlay } | null> {
  return page.evaluate((key) => JSON.parse(window.sessionStorage.getItem(key) ?? 'null'), SESSION_KEY);
}

/** 탭 저장소에 미리 편집을 넣고 엽니다(처음 한 번만). */
async function seed(page: Page, value: unknown) {
  await page.addInitScript(
    ([key, v]) => {
      if (!window.sessionStorage.getItem(key as string)) window.sessionStorage.setItem(key as string, JSON.stringify(v));
    },
    [SESSION_KEY, value] as const,
  );
}

const EMPTY: Overlay = { positions: {}, hidden: { nodes: [], edges: [] }, nodes: [], edges: [] };

/** 판단 하나와 갈래 둘, 들어오는 진행 하나(24.4의 예와 같은 모양) */
const DECISION_EDIT: Overlay = {
  positions: { 'du-explore-data': { x: 40, y: 300, p: 'phase-du' } },
  hidden: { nodes: ['dp-integrate-data'], edges: ['f-de-bu'] },
  nodes: [{ id: 'my-dec-1', type: 'decision', parent: 'phase-bu', title: '분석 범위가 정해졌나?', description: '목표와 데이터 범위를 확인합니다.' }],
  edges: [
    { id: 'my-1', type: 'sequence', from: 'bu-produce-project-plan', to: 'my-dec-1' },
    { id: 'my-2', type: 'branch', from: 'my-dec-1', to: 'phase-du', label: '예' },
    { id: 'my-3', type: 'branch', from: 'my-dec-1', to: 'bu-assess-situation', label: '아니오' },
  ],
};

/** 작업자 모드가 더한 화면(창, 상태 띠, 메뉴, 내 노드)의 axe 검사. 화면 전체는 아래 "로드맵 화면 전체에 axe 위반이 없고"가 봅니다. */
async function axeWorker(page: Page, include: string[]) {
  let builder = new AxeBuilder({ page });
  for (const selector of include) builder = builder.include(selector);
  const result = await builder.analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('키보드만으로 내 판단 노드와 내 연결선을 만듭니다(24.9의 7)', async ({ page }) => {
  await openRoadmap(page);
  // 캔버스의 작업 노드에 포커스를 두고, 그 뒤로는 키보드만 씁니다.
  await node(page, 'bu-produce-project-plan').focus();
  await page.keyboard.press('d');
  const decision = page.getByRole('dialog', { name: '내 판단 더하기' });
  await expect(decision).toBeVisible();
  await expect(decision.getByLabel('단계(parent)')).toHaveValue('phase-bu');
  await axeWorker(page, ['dialog[open]']);
  await page.keyboard.type('분석 범위가 정해졌나?');
  await page.keyboard.press('Enter');
  await expect(decision).toBeHidden();
  await expect(node(page, 'my-dec-1')).toBeVisible();
  await expect(node(page, 'my-dec-1')).toContainText('내 판단');

  // 갈래 "예": 내 판단 → 데이터 이해 단계
  await node(page, 'my-dec-1').focus();
  await page.keyboard.press('e');
  const edge = page.getByRole('dialog', { name: '내 연결선 긋기' });
  await expect(edge).toBeVisible();
  await expect(edge.getByLabel('출발(from)')).toHaveValue('my-dec-1');
  await expect(edge.getByLabel('도착(to)')).toBeFocused();
  await page.keyboard.type('phase-du');
  await expect(edge.getByLabel('도착(to)')).toHaveValue('phase-du');
  await expect(edge.getByRole('radio', { name: /판단 갈래/ })).toBeChecked();
  await axeWorker(page, ['dialog[open]']);
  await page.keyboard.press('Tab'); // 종류(판단 갈래)
  await page.keyboard.press('Tab'); // 라벨
  await page.keyboard.type('예');
  await page.keyboard.press('Enter');
  await expect(edge).toBeHidden();

  // 갈래 "아니오": 내 판단 → 2. 상황 평가하기
  await node(page, 'my-dec-1').focus();
  await page.keyboard.press('e');
  await expect(edge).toBeVisible();
  await page.keyboard.type('bu-assess');
  await expect(edge.getByLabel('도착(to)')).toHaveValue('bu-assess-situation');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('아니오');
  await page.keyboard.press('Enter');
  await expect(edge).toBeHidden();

  // 들어오는 진행: 4. 프로젝트 계획 세우기 → 내 판단(이을 수 있는 종류가 하나라 라벨 칸이 없음)
  await node(page, 'bu-produce-project-plan').focus();
  await page.keyboard.press('e');
  await expect(edge).toBeVisible();
  await page.keyboard.type('my-dec-1');
  await expect(edge.getByLabel('도착(to)')).toHaveValue('my-dec-1');
  await expect(edge.getByRole('radio', { name: /진행/ })).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(edge.getByRole('button', { name: '연결선 긋기' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(edge).toBeHidden();

  const s = await stored(page);
  expect(s?.schema).toBe(2);
  expect(s?.present.nodes).toEqual([{ id: 'my-dec-1', type: 'decision', parent: 'phase-bu', title: '분석 범위가 정해졌나?', description: '' }]);
  expect(s?.present.edges).toEqual([
    { id: 'my-1', type: 'branch', from: 'my-dec-1', to: 'phase-du', label: '예' },
    { id: 'my-2', type: 'branch', from: 'my-dec-1', to: 'bu-assess-situation', label: '아니오' },
    { id: 'my-3', type: 'sequence', from: 'bu-produce-project-plan', to: 'my-dec-1' },
  ]);
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(3);
  await expect(page.getByTestId('worker-status')).toContainText(`이 탭에만 저장됨 · 정본 v${VERSION} · 문제 0`);

  // 만들 수 없는 쌍은 그 자리에서 막고 까닭을 보입니다(19.4): 다른 단계의 작업으로 가는 진행
  await node(page, 'bu-produce-project-plan').focus();
  await page.keyboard.press('e');
  await page.keyboard.type('du-collect');
  await expect(edge.getByText(/이을 수 있는 엣지 종류가 없습니다/)).toBeVisible();
  await expect(edge.getByRole('button', { name: '연결선 긋기' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(edge).toBeHidden();

  // 상태 띠·내 편집 목록·메뉴의 axe(키보드로 엶)
  await axeWorker(page, ['[data-testid="worker-status"]', '.react-flow__node[data-id="my-dec-1"]']);
  await page.getByRole('button', { name: '로드맵 설정' }).focus();
  await page.keyboard.press('Enter');
  await axeWorker(page, ['.roadmap-menu']);
  await page.getByRole('button', { name: '내 편집 목록…' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: '내 편집 목록' })).toBeVisible();
  await axeWorker(page, ['dialog[open]']);
});

test('Delete·F2·Esc와 되돌리기가 같은 키로 동작합니다(24.9의 1)', async ({ page }) => {
  await seed(page, { schema: 2, roadmapVersion: VERSION, past: [], present: { ...EMPTY, nodes: DECISION_EDIT.nodes }, future: [] });
  await openRoadmap(page);
  // 정본 노드에서 Delete는 숨기기
  await node(page, 'dp-integrate-data').focus();
  await page.keyboard.press('Delete');
  await expect(node(page, 'dp-integrate-data')).toHaveCount(0);
  expect((await stored(page))?.present.hidden.nodes).toEqual(['dp-integrate-data']);
  // 내 노드에서 F2는 고치기 창
  await node(page, 'my-dec-1').focus();
  await page.keyboard.press('F2');
  const dialog = page.getByRole('dialog', { name: '내 판단 고치기' });
  await expect(dialog.getByLabel('제목(title)')).toBeFocused();
  await page.keyboard.press(`${MOD}+a`);
  await page.keyboard.type('범위를 다시 볼까?');
  await page.keyboard.press('Enter');
  await expect(node(page, 'my-dec-1')).toContainText('범위를 다시 볼까?');
  // 내 노드에서 Delete는 지우기
  await node(page, 'my-dec-1').focus();
  await page.keyboard.press('Delete');
  await expect(node(page, 'my-dec-1')).toHaveCount(0);
  expect((await stored(page))?.present.nodes).toEqual([]);
  // 되돌리기 두 번, 다시 하기(Ctrl+Y, Ctrl/⌘+Shift+Z)
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(`${MOD}+z`);
  await expect(node(page, 'my-dec-1')).toContainText('범위를 다시 볼까?');
  await page.keyboard.press(`${MOD}+z`);
  await expect(node(page, 'my-dec-1')).toContainText('분석 범위가 정해졌나?');
  await page.keyboard.press('Control+y');
  await expect(node(page, 'my-dec-1')).toContainText('범위를 다시 볼까?');
  await page.keyboard.press(`${MOD}+Shift+z`);
  await expect(node(page, 'my-dec-1')).toHaveCount(0);
  // Esc는 잇기를 취소
  await node(page, 'bu-assess-situation').click({ position: { x: 110, y: 45 } });
  await page.getByRole('complementary', { name: '선택한 항목 미리보기' }).getByRole('button', { name: '여기서 선 잇기' }).click();
  await expect(page.getByText(/에서 이을 노드를 누르세요/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/에서 이을 노드를 누르세요/)).toBeHidden();
});

test('파일로 내보내 다른 브라우저에서 가져오면 같은 화면이고, 요청은 모두 같은 사이트의 받기(GET·HEAD)입니다(24.9의 2·4)', async ({ page, browser }) => {
  const requests: string[] = [];
  const watch = (p: Page) =>
    p.on('request', (r) => {
      const url = new URL(r.url());
      // 사이트 자신의 파일 받기(GET)와 링크 미리 받기(HEAD)만 있어야 합니다. 몸통을 보내는 요청(POST 등)이나 다른 곳으로 가는 요청은 없습니다.
      if (!['GET', 'HEAD'].includes(r.method()) || url.hostname !== '127.0.0.1' || r.postData() !== null) requests.push(`${r.method()} ${r.url()}`);
    });
  watch(page);
  await seed(page, { schema: 2, roadmapVersion: VERSION, past: [], present: DECISION_EDIT, future: [] });
  await openRoadmap(page, 23);
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(3);
  // Ctrl/⌘+S는 파일로 내보내기 창
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(`${MOD}+s`);
  const dialog = page.getByRole('dialog', { name: '파일로 내보내기' });
  await expect(dialog).toBeVisible();
  await axeWorker(page, ['dialog[open]']);
  const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: '파일 내려받기' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^roadmap-edit-\d{4}-\d{2}-\d{2}\.dsl-roadmap-edit\.json$/);
  const file = JSON.parse(fs.readFileSync((await download.path())!, 'utf8'));
  expect(file).toMatchObject({ kind: 'dsl.roadmap-edit', schemaVersion: 2, basedOn: { roadmap: 'crisp-dm', roadmapVersion: VERSION } });
  expect({ positions: file.positions, hidden: file.hidden, nodes: file.nodes, edges: file.edges }).toEqual(DECISION_EDIT);
  const boxes = async (p: Page) => Promise.all(['my-dec-1', 'du-explore-data', 'phase-du', 'deliv-final-report'].map((id) => node(p, id).boundingBox()));
  const before = await boxes(page);

  // 다른 브라우저(새 문맥)에서 가져오기
  const other = await browser.newContext();
  const fresh = await other.newPage();
  watch(fresh);
  await openRoadmap(fresh);
  await fresh.getByRole('button', { name: '로드맵 설정' }).click();
  await fresh.getByRole('button', { name: '파일 가져오기…' }).click();
  const importer = fresh.getByRole('dialog', { name: '파일 가져오기' });
  await importer.getByLabel('작업자 편집 파일').setInputFiles((await download.path())!);
  await expect(importer.getByText('내 노드 1')).toBeVisible();
  await expect(importer.getByText(/뺀 항목/)).toHaveCount(0);
  await axeWorker(fresh, ['dialog[open]']);
  await importer.getByRole('button', { name: '가져와 바꾸기' }).click();
  await expect(importer).toBeHidden();
  expect((await stored(fresh))?.present).toEqual(DECISION_EDIT);
  await fresh.getByRole('button', { name: '전체 보기' }).click();
  await fresh.waitForTimeout(400);
  expect(await boxes(fresh)).toEqual(before);
  await expect(fresh.locator('.react-flow__edge.custom')).toHaveCount(3);
  await other.close();
  expect(requests).toEqual([]);
});

test('판이 다른 파일은 사라진 대상만 빠지고 뺀 항목 목록이 보입니다(24.9의 5)', async ({ page }) => {
  await openRoadmap(page);
  const file = {
    kind: 'dsl.roadmap-edit',
    schemaVersion: 2,
    editor: '1.1.0',
    basedOn: { roadmap: 'crisp-dm', roadmapVersion: OTHER_VERSION },
    positions: { 'du-explore-data': { x: 40, y: 300, p: 'phase-du' }, 'du-old-task': { x: 0, y: 60, p: 'phase-du' }, 'dp-clean-data': { x: 40, y: 180, p: 'phase-du' } },
    hidden: { nodes: ['dp-integrate-data', 'dp-old-task'], edges: ['s-old-1'] },
    nodes: DECISION_EDIT.nodes,
    edges: [...DECISION_EDIT.edges, { id: 'my-4', type: 'branch', from: 'my-dec-1', to: 'du-old-task', label: '다시' }],
  };
  await page.getByRole('button', { name: '로드맵 설정' }).click();
  await page.getByRole('button', { name: '파일 가져오기…' }).click();
  const importer = page.getByRole('dialog', { name: '파일 가져오기' });
  await importer.getByLabel('작업자 편집 파일').setInputFiles({ name: 'old.dsl-roadmap-edit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(importer.getByText(`정본 v${OTHER_VERSION} 기준이라 지금 정본 v${VERSION}에 다시 얹었습니다`)).toBeVisible();
  const dropped = importer.getByRole('list', { name: '뺀 항목' }).getByRole('listitem');
  await expect(dropped).toHaveCount(5);
  await expect(importer.getByText('뺀 항목 5개')).toBeVisible();
  await expect(dropped.filter({ hasText: 'du-old-task' }).first()).toContainText('정본에 없는 노드입니다');
  await expect(dropped.filter({ hasText: 'dp-clean-data' })).toContainText('부모 단계가 바뀌었습니다');
  await expect(dropped.filter({ hasText: 'my-4' })).toContainText('E-1');
  await importer.getByRole('button', { name: '가져와 바꾸기' }).click();
  const s = await stored(page);
  expect(Object.keys(s!.present.positions)).toEqual(['du-explore-data']);
  expect(s!.present.hidden).toEqual({ nodes: ['dp-integrate-data'], edges: [] });
  expect(s!.present.edges.map((e) => e.id)).toEqual(['my-1', 'my-2', 'my-3']);

  // 스키마 오류인 파일은 거부합니다(24.5)
  await page.getByRole('button', { name: '로드맵 설정' }).click();
  await page.getByRole('button', { name: '파일 가져오기…' }).click();
  await importer.getByLabel('작업자 편집 파일').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...file, nodes: [{ id: 'dec-x', type: 'decision', parent: 'phase-bu', title: 'x', description: '' }] })) });
  await expect(importer.getByRole('alert')).toContainText('형식이 맞지 않아 가져오지 않습니다');
  await expect(importer.getByRole('button', { name: '가져와 바꾸기' })).toHaveCount(0);
});

test('편집 부품은 편집을 시작할 때 불러옵니다(24.9의 8)', async ({ page }) => {
  const scripts: Promise<string>[] = [];
  page.on('response', (r) => {
    if (r.request().resourceType() === 'script') scripts.push(r.text().catch(() => ''));
  });
  await openRoadmap(page);
  await page.waitForLoadState('networkidle');
  const first = await Promise.all(scripts);
  // 창(가져오기)의 글자는 편집 부품에만 있습니다.
  expect(first.some((text) => text.includes('가져와 바꾸기'))).toBe(false);
  await node(page, 'bu-assess-situation').focus();
  await page.keyboard.press('d');
  await expect(page.getByRole('dialog', { name: '내 판단 더하기' })).toBeVisible();
  const after = await Promise.all(scripts);
  expect(after.length).toBeGreaterThan(first.length);
  expect(after.some((text) => text.includes('가져와 바꾸기'))).toBe(true);
});

test('지금 형식(schema 1)의 임시 편집을 schema 2로 바꾸고, 5.1에 어긋나는 옛 연결선은 경고로만 보입니다(24.4)', async ({ page }) => {
  await seed(page, {
    schema: 1,
    roadmapVersion: VERSION,
    past: [],
    present: { positions: { 'du-explore-data': { x: 40, y: 300, p: 'phase-du' } }, hidden: ['dp-integrate-data'], edges: [{ id: 'my-1', from: 'du-describe-data', to: 'dp-select-data' }] },
    future: [],
  });
  await openRoadmap(page, 23);
  await expect(node(page, 'dp-integrate-data')).toHaveCount(0);
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(1);
  await expect(page.getByTestId('worker-status')).toContainText('문제 1');
  await page.getByRole('button', { name: '내 편집 목록' }).click();
  await expect(page.getByRole('dialog', { name: '내 편집 목록' })).toContainText('[E-2]');
  await page.keyboard.press('Escape');
  // 다음 편집부터 schema 2로 저장(옛 연결선은 sequence로 남음)
  await node(page, 'bu-assess-situation').focus();
  await page.keyboard.press('Delete');
  const s = await stored(page);
  expect(s?.schema).toBe(2);
  expect(s?.present.hidden.nodes).toEqual(['dp-integrate-data', 'bu-assess-situation']);
  expect(s?.present.edges).toEqual([{ id: 'my-1', type: 'sequence', from: 'du-describe-data', to: 'dp-select-data' }]);
});

test('판이 바뀌면 초기화하기 전에 파일로 내보내기를 한 번 권합니다(24.5, 11.3)', async ({ page }) => {
  await seed(page, { schema: 2, roadmapVersion: OTHER_VERSION, past: [], present: DECISION_EDIT, future: [] });
  await page.goto('/roadmap/');
  await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(0);
  const toast = page.getByRole('status').filter({ hasText: `로드맵이 v${OTHER_VERSION}에서 v${VERSION}(으)로 바뀌어` });
  await expect(toast).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), toast.getByRole('button', { name: '파일로 내보내기' }).click()]);
  const file = JSON.parse(fs.readFileSync((await download.path())!, 'utf8'));
  expect(file.basedOn).toEqual({ roadmap: 'crisp-dm', roadmapVersion: OTHER_VERSION });
  await expect(toast).toBeHidden();
  expect((await stored(page))?.roadmapVersion).toBe(VERSION);
  await page.reload();
  await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
  await expect(page.getByText(`로드맵이 v${OTHER_VERSION}에서`)).toHaveCount(0);
});

/**
 * 로드맵 화면 전체의 axe 위반 0(5-4의 L5-1을 고친 뒤). 캔버스에서는 단계 상자 위에 카드가 겹쳐 있어 axe가 글자 대비를
 * "판정 못함"으로 넘기는 곳이 많으므로, 노드 글자의 대비는 겹친 바탕과 투명도까지 셈해 따로 봅니다.
 */
async function lowContrast(page: Page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    type Rgb = [number, number, number];
    const parse = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return { rgb: [r, g, b] as Rgb, a: a / 255 };
    };
    const mix = (top: Rgb, a: number, back: Rgb) => top.map((v, i) => v * a + back[i] * (1 - a)) as Rgb;
    const over = (color: string, back: Rgb) => {
      const { rgb, a } = parse(color);
      return mix(rgb, a, back);
    };
    const luminance = (c: Rgb) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const body = parse(getComputedStyle(document.body).backgroundColor).rgb;
    const low: string[] = [];
    for (const el of document.querySelectorAll('.react-flow__node *')) {
      const text = [...el.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? n.textContent!.trim() : '')).join('');
      if (!text) continue;
      const node = el.closest('.react-flow__node')!;
      // 작업·판단 카드 뒤에는 그 단계의 상자가 있습니다.
      const phase = node.querySelector('[data-phase]')?.getAttribute('data-phase');
      const box = node.matches('.react-flow__node-task, .react-flow__node-decision') && document.querySelector(`.react-flow__node-phase [data-phase="${phase}"]`);
      const back = box ? over(getComputedStyle(box).backgroundColor, body) : body;
      const chain: Element[] = [];
      for (let e: Element | null = el; e && e !== node.parentElement; e = e.parentElement) chain.unshift(e);
      const paint = (i: number, behind: Rgb, withText: boolean): Rgb => {
        if (i === chain.length) return withText ? over(getComputedStyle(el).color, behind) : behind;
        const style = getComputedStyle(chain[i]);
        return mix(paint(i + 1, over(style.backgroundColor, behind), withText), Number(style.opacity), behind);
      };
      const [a, b] = [luminance(paint(0, back, true)), luminance(paint(0, back, false))];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) low.push(`${node.getAttribute('data-id')} "${text}" ${ratio.toFixed(2)}`);
    }
    return low;
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`로드맵 화면 전체에 axe 위반이 없고 노드 글자의 대비가 4.5:1 이상입니다(${theme}: 정본, 내 편집, 목록 보기)`, async ({ page }) => {
    const violations = async () =>
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
    await page.addInitScript((t) => window.localStorage.setItem('theme', t), theme);
    await openRoadmap(page);
    expect(await violations()).toEqual([]);
    expect(await lowContrast(page)).toEqual([]);
    await page.getByRole('button', { name: '목록 보기' }).click();
    await expect(page.getByRole('button', { name: '지도 보기' })).toBeVisible();
    expect(await violations()).toEqual([]);

    await seed(page, { schema: 2, roadmapVersion: VERSION, past: [], present: DECISION_EDIT, future: [] });
    await openRoadmap(page, 23);
    await expect(page.getByTestId('worker-status')).toContainText('문제 0');
    expect(await violations()).toEqual([]);
    expect(await lowContrast(page)).toEqual([]);
  });
}

/* ------------------------------------------------------------------ */
/* 화살표 모양 고치기(정책안 5.2, 16.9)                                   */
/* ------------------------------------------------------------------ */

/** 선의 경로 위 한 점(화면 좌표). at은 0~1 */
async function onEdge(page: Page, id: string, at: number) {
  return page.locator(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`).evaluate((el, t) => {
    const line = el as SVGPathElement;
    const p = line.getPointAtLength(line.getTotalLength() * t).matrixTransform(line.getScreenCTM()!);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }, at);
}
async function dragHandle(page: Page, name: string, dx: number, dy: number, release = true) {
  const box = (await page.locator(`[data-edge-handle="${name}"]`).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
  if (release) await page.mouse.up();
}
const shapeOfEdge = async (page: Page, id: string) => {
  const e = (await stored(page))!.present.edges.find((x) => x.id === id) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(e).filter(([k]) => !['id', 'type', 'from', 'to', 'label'].includes(k)));
};

test('내 연결선은 자리에 맞는 방향으로 그려집니다(아래 카드로는 곧게, 되돌아가면 왼쪽 여백으로)', async ({ page }) => {
  await seed(page, { schema: 2, roadmapVersion: VERSION, past: [], present: { ...DECISION_EDIT, positions: {}, hidden: { nodes: [], edges: [] } }, future: [] });
  await openRoadmap(page);
  // 프로젝트 계획 세우기 → 내 판단: 위아래로 곧은 선
  const [a, b] = [await onEdge(page, 'my-1', 0), await onEdge(page, 'my-1', 1)];
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
  expect(b.y).toBeGreaterThan(a.y);
  // 내 판단 → 상황 평가하기: 카드 왼쪽으로만 돌아 가운데 진행 화살표와 겹치지 않음
  const card = (await node(page, 'bu-assess-situation').boundingBox())!;
  for (const t of [0, 0.25, 0.5, 0.75, 1]) expect((await onEdge(page, 'my-3', t)).x).toBeLessThanOrEqual(Math.ceil(card.x));
});

test('화살표를 끌어 꺾이는 자리·붙는 면·라벨 자리를 고치고, 되돌리기 한 번에 하나씩 돌아갑니다', async ({ page }) => {
  await seed(page, { schema: 2, roadmapVersion: VERSION, past: [], present: { ...DECISION_EDIT, positions: {}, hidden: { nodes: [], edges: [] } }, future: [] });
  await openRoadmap(page);
  const p = await onEdge(page, 'my-3', 0.25);
  await page.mouse.click(p.x, p.y);
  const panel = page.getByTestId('edge-shape-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('아니오');
  await axeWorker(page, ['[data-testid="edge-shape-panel"]']);
  expect(await shapeOfEdge(page, 'my-3')).toEqual({});

  await dragHandle(page, 'bend-0', -30, 0);
  const bent = await shapeOfEdge(page, 'my-3');
  expect(bent).toMatchObject({ fromSide: 'left', toSide: 'left' });
  expect((bent.bends as number[])[0]).toBeLessThan(0);
  await dragHandle(page, 'label', 0, 40);
  const labelled = await shapeOfEdge(page, 'my-3');
  expect(labelled.labelAt).toEqual(expect.any(Number));
  expect({ ...labelled, labelAt: undefined }).toEqual({ ...bent, labelAt: undefined });
  // 도착점을 카드 위쪽으로 끌면 위로 들어갑니다.
  const card = (await node(page, 'bu-assess-situation').boundingBox())!;
  await dragHandle(page, 'to', card.width * 0.7, -card.height / 2 - 4);
  expect(await shapeOfEdge(page, 'my-3')).toMatchObject({ toSide: 'top' });

  // 끄는 도중 Esc는 취소
  const before = await shapeOfEdge(page, 'my-3');
  await dragHandle(page, 'from', 0, -10, false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await shapeOfEdge(page, 'my-3')).toEqual(before);
  await expect(panel).toBeVisible();

  await page.keyboard.press(`${MOD}+z`);
  expect(await shapeOfEdge(page, 'my-3')).toEqual(labelled);
  await page.keyboard.press(`${MOD}+z`);
  expect(await shapeOfEdge(page, 'my-3')).toEqual(bent);
  await page.keyboard.press(`${MOD}+z`);
  expect(await shapeOfEdge(page, 'my-3')).toEqual({});
  await page.keyboard.press(`${MOD}+Shift+z`);
  // 새로 고쳐도 남습니다.
  await page.reload();
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(3);
  expect(await shapeOfEdge(page, 'my-3')).toEqual(bent);
});

test('끌지 않고 키보드와 단추만으로 화살표 모양을 고치고, 파일로 옮겨도 같은 모양입니다', async ({ page, browser }) => {
  await seed(page, { schema: 2, roadmapVersion: VERSION, past: [], present: { ...DECISION_EDIT, positions: {}, hidden: { nodes: [], edges: [] } }, future: [] });
  await openRoadmap(page);
  await page.locator('.react-flow__edge[data-id="my-3"]').focus();
  await page.keyboard.press('Enter');
  const panel = page.getByTestId('edge-shape-panel');
  await expect(panel.getByRole('heading', { name: '내 연결선 모양' })).toBeFocused();
  await panel.getByRole('group', { name: '출발 방향' }).getByRole('button', { name: '오른쪽' }).press('Enter');
  await expect(panel.getByRole('group', { name: '출발 방향' }).getByRole('button', { name: '오른쪽' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('group', { name: '도착 방향' }).getByRole('button', { name: '오른쪽' }).press('Enter');
  expect(await shapeOfEdge(page, 'my-3')).toEqual({ fromSide: 'right', toSide: 'right' });
  await panel.getByRole('button', { name: '1번째 세로선 오른쪽으로 10px' }).press('Enter');
  await panel.getByRole('button', { name: '1번째 세로선 오른쪽으로 10px' }).press('Enter');
  await panel.getByRole('button', { name: '도착점 위로 10px' }).press('Enter');
  await panel.getByRole('slider').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  const shape = await shapeOfEdge(page, 'my-3');
  expect(shape).toEqual({ fromSide: 'right', toSide: 'right', toShift: -10, bends: [expect.any(Number)], labelAt: 1 });
  await panel.getByRole('button', { name: '꺾임 더하기' }).press('Enter');
  expect((await shapeOfEdge(page, 'my-3')).bends).toHaveLength(3);
  await panel.getByRole('button', { name: '꺾임 줄이기' }).press('Enter');
  expect((await shapeOfEdge(page, 'my-3')).bends).toHaveLength(1);
  const final = (await stored(page))!.present;
  const path = await page.locator('.react-flow__edge[data-id="my-3"] .react-flow__edge-path').getAttribute('d');

  await page.keyboard.press(`${MOD}+s`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '파일 내려받기' }).click()]);
  const file = (await download.path())!;
  const other = await browser.newContext();
  const fresh = await other.newPage();
  await openRoadmap(fresh);
  await fresh.getByRole('button', { name: '로드맵 설정' }).click();
  await fresh.getByRole('button', { name: '파일 가져오기…' }).click();
  const importer = fresh.getByRole('dialog', { name: '파일 가져오기' });
  // "파일 고르기"는 단추이고, 누르면 파일 창이 열립니다.
  const [chooser] = await Promise.all([fresh.waitForEvent('filechooser'), importer.getByRole('button', { name: '파일 고르기' }).click()]);
  await chooser.setFiles(file);
  await importer.getByRole('button', { name: '가져와 바꾸기' }).click();
  expect((await stored(fresh))?.present).toEqual(final);
  await expect(fresh.locator('.react-flow__edge[data-id="my-3"] .react-flow__edge-path')).toHaveAttribute('d', path!);
  await other.close();

  // "자동 모양으로"는 모양을 모두 지웁니다.
  await panel.getByRole('button', { name: '자동 모양으로' }).click();
  expect(await shapeOfEdge(page, 'my-3')).toEqual({});
});

test('파일을 끌어 놓아 가져옵니다. 칸 밖에 놓아도 화면을 떠나지 않습니다', async ({ page }) => {
  await openRoadmap(page);
  await page.getByRole('button', { name: '로드맵 설정' }).click();
  await page.getByRole('button', { name: '파일 가져오기…' }).click();
  const importer = page.getByRole('dialog', { name: '파일 가져오기' });
  const drop = importer.getByTestId('edit-drop');
  await expect(importer.getByRole('button', { name: '파일 고르기' })).toBeFocused();
  await axeWorker(page, ['dialog[open]']);
  const text = JSON.stringify({ kind: 'dsl.roadmap-edit', schemaVersion: 2, editor: '1.1.0', basedOn: { roadmap: 'crisp-dm', roadmapVersion: VERSION }, ...DECISION_EDIT });
  const transfer = (names: string[]) =>
    page.evaluateHandle(
      ([body, files]) => {
        const data = new DataTransfer();
        for (const name of files as string[]) data.items.add(new File([body as string], name, { type: 'application/json' }));
        return data;
      },
      [text, names] as const,
    );
  const one = await transfer(['roadmap-edit-2026-12-25.dsl-roadmap-edit.json']);
  const broken = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['그림'], 'picture.png', { type: 'image/png' }));
    return data;
  });
  // 칸 밖(창 제목)에 놓기: 브라우저가 파일을 열지 않게 막음
  const prevented = await importer.getByRole('heading', { name: '파일 가져오기' }).evaluate((el, data) => !el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })), one);
  expect(prevented).toBe(true);
  await drop.dispatchEvent('dragenter', { dataTransfer: one });
  await expect(drop).toContainText('여기에 놓으면 파일을 읽습니다');
  await drop.dispatchEvent('drop', { dataTransfer: await transfer(['a.json', 'b.json']) });
  await expect(importer.getByRole('alert')).toContainText('파일을 하나만');
  await drop.dispatchEvent('drop', { dataTransfer: broken });
  await expect(importer.getByRole('alert')).toContainText('작업자 편집 파일의 형식이 맞지 않아');
  await drop.dispatchEvent('drop', { dataTransfer: one });
  await expect(importer.getByText('내 연결선 3')).toBeVisible();
  await importer.getByRole('button', { name: '가져와 바꾸기' }).click();
  expect((await stored(page))?.present).toEqual(DECISION_EDIT);
});
