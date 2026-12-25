/**
 * 조작 동등: 로드맵의 임시 편집(옮기기, 숨기기, 내 연결선, 되돌리기·다시 실행·초기화)과 완료 체크가
 * 같은 키와 같은 결과로 동작하는지 봅니다(로드맵 편집기 정책안 24.8의 5-2, 24.9의 1·3).
 * 결과는 sessionStorage "dsl:roadmap:crisp-dm:session"과 localStorage "dsl:roadmap:crisp-dm"로 확인하고,
 * E2E_OBSERVE_DIR가 있으면 단계마다 값을 JSON으로 남겨 두 빌드의 결과를 견줄 수 있게 합니다.
 *
 * 구축 5-4부터 탭 저장 형식이 schema 1에서 schema 2(작업자 편집, 정책안 24.4)로 바뀌었으므로, 두 형식을 같은 모양
 * (옮긴 자리, 숨긴 노드, 내 연결선의 출발·도착)으로 읽어 견줍니다. 내 연결선은 5.1 규칙에 맞는 쌍(같은 단계의 건너뛰는 진행)으로 긋습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { EDGE_COUNT, NODE_COUNT } from './roadmap-data';

const SESSION_KEY = 'dsl:roadmap:crisp-dm:session';
const PROGRESS_KEY = 'dsl:roadmap:crisp-dm';
const isMac = process.platform === 'darwin';
const MOD = isMac ? 'Meta' : 'Control';

type Edit = { positions: Record<string, { x: number; y: number; p: string }>; hidden: string[]; edges: { from: string; to: string }[] };

const observed: Record<string, unknown> = {};
function observe(name: string, value: unknown) {
  observed[name] = value;
}
test.afterAll(() => {
  const dir = process.env.E2E_OBSERVE_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'roadmap-session.json'), JSON.stringify(observed, null, 2) + '\n');
});

/** 탭 저장소의 지금 편집을 형식과 상관없는 모양으로 읽습니다(schema 1: hidden 배열, schema 2: hidden.nodes). */
async function present(page: Page): Promise<Edit | null> {
  return page.evaluate((key) => {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const p = JSON.parse(raw).present as { positions: Edit['positions']; hidden: string[] | { nodes: string[] }; edges: { from: string; to: string }[] };
    return {
      positions: p.positions,
      hidden: Array.isArray(p.hidden) ? p.hidden : p.hidden.nodes,
      edges: p.edges.map((e) => ({ from: e.from, to: e.to })),
    };
  }, SESSION_KEY);
}

async function openRoadmap(page: Page) {
  await page.goto('/roadmap/');
  await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
  await page.getByRole('button', { name: '전체 보기' }).click();
  await page.waitForTimeout(500);
}

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

/** 노드 제목 자리를 끌어 옮깁니다(완료 체크 단추를 피함). */
async function drag(page: Page, id: string, dx: number, dy: number) {
  const box = (await node(page, id).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10);
  await page.mouse.up();
}

test('처음 열면 기본 로드맵이고 화면 맞춤이 같습니다', async ({ page }) => {
  await page.goto('/roadmap/');
  await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
  await expect(page.locator('.react-flow__node')).toHaveCount(NODE_COUNT);
  await expect(page.locator('.react-flow__edge')).toHaveCount(EDGE_COUNT);
  await page.waitForTimeout(300);
  observe('first viewport', await page.locator('.react-flow__viewport').getAttribute('style'));
  await page.getByRole('button', { name: '전체 보기' }).click();
  await page.waitForTimeout(500);
  observe('fit viewport', await page.locator('.react-flow__viewport').getAttribute('style'));
  expect(await present(page)).toBeNull();
});

test('노드 옮기기, 되돌리기(Ctrl/⌘+Z), 다시 실행(Ctrl/⌘+Shift+Z, Ctrl+Y)', async ({ page }) => {
  await openRoadmap(page);
  await drag(page, 'du-explore-data', 200, 0);
  const moved = await present(page);
  // 단계 상자 안(폭 260, 카드 220)에서 오른쪽 끝, 격자 20에 맞춤
  expect(moved?.positions['du-explore-data']).toEqual({ x: 40, y: 300, p: 'phase-du' });
  observe('after drag', moved);

  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(`${MOD}+z`);
  expect((await present(page))?.positions).toEqual({});
  await page.keyboard.press(`${MOD}+Shift+z`);
  expect((await present(page))?.positions['du-explore-data']).toEqual({ x: 40, y: 300, p: 'phase-du' });
  await page.keyboard.press(`${MOD}+z`);
  await page.keyboard.press('Control+y');
  expect((await present(page))?.positions['du-explore-data']).toEqual({ x: 40, y: 300, p: 'phase-du' });
  observe('after undo redo', await present(page));
});

test('숨기기, 내 연결선 잇기와 Delete로 지우기, Esc로 잇기 취소', async ({ page }) => {
  await openRoadmap(page);
  await node(page, 'dp-integrate-data').click({ position: { x: 110, y: 45 } });
  const panel = page.getByRole('complementary', { name: '선택한 항목 미리보기' });
  await panel.getByRole('button', { name: '숨기기' }).click();
  await expect(node(page, 'dp-integrate-data')).toHaveCount(0);
  expect((await present(page))?.hidden).toEqual(['dp-integrate-data']);

  await page.waitForTimeout(400);
  await node(page, 'du-collect-initial-data').click({ position: { x: 110, y: 45 } });
  await panel.getByRole('button', { name: '여기서 선 잇기' }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await node(page, 'du-explore-data').click({ position: { x: 110, y: 45 } });
  expect((await present(page))?.edges).toEqual([]);

  await page.waitForTimeout(400);
  await node(page, 'du-collect-initial-data').click({ position: { x: 110, y: 45 } });
  await panel.getByRole('button', { name: '여기서 선 잇기' }).click();
  await page.waitForTimeout(400);
  await node(page, 'du-explore-data').click({ position: { x: 110, y: 45 } });
  expect((await present(page))?.edges).toEqual([{ from: 'du-collect-initial-data', to: 'du-explore-data' }]);
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(1);
  observe('after hide and connect', await present(page));

  // 선 위의 한 점을 누릅니다(모양은 판마다 다를 수 있어 경로에서 자리를 얻음).
  const at = await page.locator('.react-flow__edge.custom .react-flow__edge-path').evaluate((el) => {
    const line = el as SVGPathElement;
    const p = line.getPointAtLength(line.getTotalLength() / 2).matrixTransform(line.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press('Delete');
  expect((await present(page))?.edges).toEqual([]);
  await expect(page.locator('.react-flow__edge.custom')).toHaveCount(0);
  observe('after delete edge', await present(page));
});

test('초기화는 기본 로드맵으로 돌리고 되돌리기로 복구됩니다', async ({ page }) => {
  await openRoadmap(page);
  await drag(page, 'mo-build-model', 200, 0);
  expect(Object.keys((await present(page))?.positions ?? {})).toEqual(['mo-build-model']);
  await page.getByRole('button', { name: '초기화' }).click();
  expect((await present(page))?.positions).toEqual({});
  await page.keyboard.press(`${MOD}+z`);
  expect(Object.keys((await present(page))?.positions ?? {})).toEqual(['mo-build-model']);
  observe('after reset undo', await present(page));
});

test('같은 탭에서는 새로 고쳐도 남고, 새 탭에서는 기본 로드맵입니다', async ({ page, context, browser }) => {
  await openRoadmap(page);
  await drag(page, 'ev-review-process', 200, 0);
  const before = await present(page);
  await page.reload();
  await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
  expect(await present(page)).toEqual(before);
  const box = (await node(page, 'ev-review-process').boundingBox())!;
  const phase = (await node(page, 'phase-ev').boundingBox())!;
  // 옮긴 자리(상자 오른쪽 끝)에 그려짐
  expect(Math.round(phase.x + phase.width - (box.x + box.width))).toBeLessThanOrEqual(1);
  void context;

  const other = await browser.newContext();
  const fresh = await other.newPage();
  await fresh.goto('/roadmap/');
  await expect(fresh.locator('.react-flow__node-task')).toHaveCount(24);
  expect(await present(fresh)).toBeNull();
  await other.close();
});

test('완료 체크는 localStorage에 남고 단계 진행 수에 보입니다', async ({ page }) => {
  await openRoadmap(page);
  await node(page, 'bu-assess-situation').getByRole('button', { name: /완료로 표시/ }).click();
  const progress = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? 'null'), PROGRESS_KEY);
  expect(progress.completed).toEqual(['bu-assess-situation']);
  await expect(node(page, 'phase-bu')).toContainText('1/4');
  await node(page, 'bu-assess-situation').getByRole('button', { name: /완료 취소/ }).click();
  await expect(node(page, 'phase-bu')).toContainText('0/4');
  observe('progress', { ...progress, updatedAt: undefined });
});
