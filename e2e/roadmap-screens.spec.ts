/**
 * 화면 동등: 로드맵 화면과 첫 화면을 찍어 기준 빌드의 그림과 픽셀까지 견줍니다.
 * 기준 빌드: E2E_SNAPSHOT_DIR=… pnpm e2e --update-snapshots, 바꾼 빌드: 같은 폴더로 pnpm e2e
 */
import { expect, test, type Page } from '@playwright/test';
import { EDGE_COUNT } from './roadmap-data';

async function openRoadmap(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => window.localStorage.setItem('theme', t), theme);
  await page.goto('/roadmap/');
  await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
  await expect(page.locator('.react-flow__edge')).toHaveCount(EDGE_COUNT);
  // 글꼴과 첫 화면 맞춤이 끝날 때까지
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

for (const theme of ['light', 'dark'] as const) {
  test(`지도 보기(${theme})`, async ({ page }) => {
    await openRoadmap(page, theme);
    await expect(page).toHaveScreenshot(`roadmap-map-${theme}.png`);
  });

  test(`전체 보기와 노드 미리보기(${theme})`, async ({ page }) => {
    await openRoadmap(page, theme);
    await page.getByRole('button', { name: '전체 보기' }).click();
    await page.waitForTimeout(500);
    await page.locator('.react-flow__node[data-id="du-explore-data"]').click({ position: { x: 110, y: 45 } });
    await expect(page.getByRole('complementary', { name: '선택한 항목 미리보기' })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page).toHaveScreenshot(`roadmap-fit-panel-${theme}.png`);
  });

  test(`목록 보기(${theme})`, async ({ page }) => {
    await openRoadmap(page, theme);
    await page.getByRole('button', { name: '목록 보기' }).click();
    await expect(page.getByRole('button', { name: '지도 보기' })).toBeVisible();
    await expect(page).toHaveScreenshot(`roadmap-list-${theme}.png`, { fullPage: true });
  });
}

test('첫 화면(단계 진행 카드)', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('theme', 'light'));
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('home.png', { fullPage: true });
});
