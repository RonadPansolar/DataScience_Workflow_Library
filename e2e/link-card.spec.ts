/** 링크 미리보기 상자: 표·인용 상자처럼 넘치는 것을 자르는 칸 안에서도 온전히 보이는지 봅니다. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** 상자의 네 귀퉁이가 창 안에 있고, 그 자리에 정말 상자가 그려져 있는지 */
const visibleWhole = (card: Locator) =>
  card.evaluate((box) => {
    const at = box.getBoundingClientRect();
    return [
      [at.left + 6, at.top + 6],
      [at.right - 6, at.top + 6],
      [at.left + 6, at.bottom - 6],
      [at.right - 6, at.bottom - 6],
    ].every(([x, y]) => box.contains(document.elementFromPoint(x!, y!)));
  });

async function checkAll(page: Page, links: Locator) {
  const count = await links.count();
  expect(count).toBeGreaterThan(0);
  const card = page.locator('.wikilink-card');
  for (let i = 0; i < count; i++) {
    await page.mouse.move(0, 0);
    await expect(card).toHaveCount(0);
    await links.nth(i).hover();
    await expect(card).toHaveCount(1);
    expect(await visibleWhole(card), await links.nth(i).innerText()).toBe(true);
  }
}

test('표의 마지막 줄에 있는 링크의 미리보기도 잘리지 않고, Esc와 커서로 닫힌다', async ({ page }) => {
  await page.goto('/kb/theory/statistics/test-assumptions/');
  const link = page.locator('table a[data-kb-id="residual-diagnostics"]');
  const card = page.locator('.wikilink-card');
  await link.hover();
  await expect(card).toContainText('빠뜨린 규칙이 있는지');
  expect(await visibleWhole(card)).toBe(true);
  expect((await new AxeBuilder({ page }).include('.wikilink-wrap').analyze()).violations).toEqual([]);
  await card.hover();
  await page.waitForTimeout(400);
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await link.focus();
  await link.click();
  await expect(page).toHaveURL(/residual-diagnostics/);
});

for (const path of ['/kb/theory/statistics/', '/kb/steps/modeling/mo-select-modeling-techniques/', '/kb/guides/guide-inference-four-questions/']) {
  test(`모든 링크의 미리보기가 온전히 보인다: ${path}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(path);
    await checkAll(page, page.locator('a[data-kb-id]:visible'));
  });
}

test('좁은 화면에서도 창 밖으로 나가지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/kb/theory/statistics/test-assumptions/');
  await checkAll(page, page.locator('table a[data-kb-id]:visible'));
});
