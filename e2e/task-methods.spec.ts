/**
 * 작업 상세 보기(구축 6-3, 로드맵 편집기 정책안 8.7): 작업 페이지의 "이 작업에서 고를 방법", 방법군의 목록, 로드맵 미리보기의 링크.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const TASK = '/kb/steps/modeling/mo-build-model/';
const axe = async (page: Page, selector: string) => (await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);

test('내 데이터를 고르면 방법마다 맞는지와 까닭이 보이고, 다른 작업에서도 남는다', async ({ page }) => {
  await page.goto(TASK);
  const section = page.locator('#methods');
  const method = section.locator('[data-method="logistic-regression"]');
  await expect(method).toBeVisible();
  await expect(method.locator('[data-fit]')).toHaveCount(0);

  await section.getByLabel('맞힐 값').selectOption('binary');
  await expect(method.locator('[data-fit]')).toHaveText('준비 필요');
  await section.getByLabel('연속형').check();
  await section.getByLabel('명목형').check();
  await section.getByLabel('빈 값(결측) 있음').check();
  await expect(method).toContainText('"인코딩" 먼저');
  await expect(method).toContainText('결측 없음');
  await section.getByText('중요한 조건').first().click();
  await section.getByLabel('설명 의무').check();
  await expect(method).toContainText('설명 의무: 권함');
  expect(await axe(page, '#methods')).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  expect(await axe(page, '#methods')).toEqual([]);

  await section.getByLabel('맞힐 값').selectOption('continuous');
  await expect(method.locator('[data-fit]')).toHaveText('부적합');
  await expect(method).toContainText('이면 쓰지 않음');
  await page.reload();
  await expect(method.locator('[data-fit]')).toHaveText('부적합');
  await section.getByRole('button', { name: '지우기' }).click();
  await expect(method.locator('[data-fit]')).toHaveCount(0);
});

test('슬롯이 없는 작업에는 칸이 없고, 방법군과 방법이 서로 이어진다', async ({ page }) => {
  await page.goto('/kb/steps/data-understanding/du-explore-data/');
  await expect(page.locator('#methods')).toHaveCount(0);
  await page.goto('/kb/methods/');
  await expect(page.getByRole('heading', { name: '방법 지도' })).toBeVisible();
  await expect(page.locator('main, article').first()).not.toContainText('방법이 하나도 없는');
  await page.getByRole('link', { name: /로지스틱 회귀/ }).last().click();
  await expect(page.getByRole('heading', { name: '이 방법을 고를 수 있는 작업' })).toBeVisible();
  await page.goto('/kb/methods/machine-learning/');
  await expect(page.getByRole('heading', { name: '이 방법군의 방법' })).toBeVisible();
});

test('로드맵에서 작업을 누르면 고를 수 있는 방법으로 바로 간다', async ({ page }) => {
  await page.goto('/roadmap/?focus=mo-build-model');
  const panel = page.getByRole('complementary', { name: '선택한 항목 미리보기' });
  const link = panel.getByRole('link', { name: /고를 수 있는 방법 \d+개/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/mo-build-model\/?#methods$/);
  await expect(page.locator('#methods')).toBeInViewport();
});
