/**
 * 실험 시퀀스(구축 6-3, 로드맵 편집기 정책안 10.5, 24.3, 24.5): 레시피 복제 → 고치기 → 새로 고쳐도 남음 → 내보내기 → 가져오기,
 * 까닭 상자, 목록과 메뉴, 되돌리기, 접근성, 휴대폰 폭, 저장이 막힌 때.
 */
import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const RECIPE = 'recipe-churn-baseline';
const axe = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
const dark = async (page: Page) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => document.documentElement.classList.add('dark'));
};
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('dsl:sequences') ?? '{"items":[]}').items as { id: string; title: string }[]);

async function fromRecipe(page: Page) {
  await page.goto('/sequences/');
  await page.locator(`[data-recipe="${RECIPE}"]`).getByRole('button', { name: /이 레시피로 시작/ }).click();
  const composer = page.getByTestId('sequence-composer');
  await expect(composer).toBeVisible();
  return composer;
}
async function rename(page: Page, title: string) {
  await page.locator('[data-fold="basics"] > summary').click();
  await page.getByLabel('제목', { exact: true }).fill(title);
}
const algorithm = (page: Page) => page.locator('[data-task="mo-build-model"] [data-slot$=".algorithm"]');

test('레시피를 복제해 고치고, 새로 고쳐도 남고, 파일로 내보내 가져온다', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (!['GET', 'HEAD'].includes(request.method())) sent.push(`${request.method()} ${request.url()}`);
  });
  await fromRecipe(page);
  await expect(page).toHaveURL(/\/sequences\/?\?open=seq-/);
  await expect(page.getByTestId('sequence-state')).toHaveCount(0);
  await expect(page.getByText('빠진 것 없음')).toBeVisible();
  await rename(page, '내 이탈 실험');
  await page.getByLabel('시드').fill('42, 7, 13');
  await expect(page.getByTestId('sequence-count')).toContainText('시드 3개');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('내 이탈 실험');
  await expect(page.getByLabel('시드')).toHaveValue('42, 7, 13');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '파일로 내보내기' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('내-이탈-실험.dsl-sequence.json');
  const saved = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  expect(saved).toMatchObject({ kind: 'dsl.sequence', title: '내 이탈 실험', basedOn: { recipe: RECIPE }, comparison: { seeds: [42, 7, 13] } });

  await page.getByRole('link', { name: '목록' }).click();
  const list = page.getByTestId('sequence-list');
  await list.getByRole('button', { name: /더 보기/ }).click();
  await page.getByTestId('menu-panel').getByRole('button', { name: /지우기/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: '지우기', exact: true }).click();
  expect(await stored(page)).toEqual([]);

  const give = (name: string, text: string) => page.getByRole('dialog').locator('input[type="file"]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await list.getByRole('button', { name: '파일 가져오기' }).click();
  await give('x.json', '{"kind":"other"}');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('실험 시퀀스 파일');
  await give(file.suggestedFilename(), JSON.stringify(saved));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('내 이탈 실험');
  expect((await stored(page)).map((item) => item.id)).toEqual([saved.id]);

  // 같은 시퀀스를 다시 가져오면 바꿀지 따로 더할지 묻습니다.
  await page.getByRole('link', { name: '목록' }).click();
  await list.getByRole('button', { name: '파일 가져오기' }).click();
  await give(file.suggestedFilename(), JSON.stringify({ ...saved, title: '다른 판' }));
  await page.getByRole('button', { name: '따로 더하기' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('다른 판');
  expect((await stored(page)).map((item) => item.title).sort()).toEqual(['내 이탈 실험', '다른 판']);
  expect(sent).toEqual([]);
});

test('방법을 끄면 까닭을 알려 주고, 되돌리면 돌아온다', async ({ page }) => {
  await fromRecipe(page);
  const box = algorithm(page).getByRole('checkbox', { name: /로지스틱 회귀/ });
  await expect(box).toBeChecked();
  await box.click();
  const state = page.getByTestId('sequence-state');
  await expect(state).toHaveText(/고칠 것 1/);
  await state.hover();
  await expect(page.getByRole('tooltip')).toContainText('아직 고르지 않았습니다');
  await expect(page.getByRole('tooltip')).toContainText('켜세요');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await expect(page.getByTestId('sequence-summary')).toContainText('이 시퀀스의 문제');
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect(box).toBeChecked();
  await page.keyboard.press('Control+Shift+z');
  await expect(box).not.toBeChecked();
  await page.keyboard.press('Control+z');
  await expect(box).toBeChecked();

  // 한 칸을 치는 동안은 되돌리기 한 번입니다.
  await rename(page, '');
  await page.getByLabel('제목', { exact: true }).pressSequentially('새 이름');
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('새 이름');
  await expect(page.getByRole('button', { name: '되돌리기' })).toBeDisabled();
});

test('파라미터를 달리해 하나 더 견주면 조합이 늘고, 골라서 견줄 수 있다', async ({ page }) => {
  await fromRecipe(page);
  const count = page.getByTestId('sequence-count');
  await expect(count).toContainText('1번 실행');
  await algorithm(page).locator('details > summary').first().click();
  await algorithm(page).getByRole('button', { name: '다른 값으로 하나 더 견주기' }).click();
  await expect(algorithm(page).locator('[data-option]')).toHaveCount(2);
  await expect(count).toContainText('2번 실행');
  await page.getByRole('button', { name: '골라서 견주기' }).click();
  await page.getByRole('group', { name: '고른 조합' }).getByRole('checkbox').last().uncheck();
  await expect(count).toContainText('1번 실행');
});

test('작업의 순서·메모를 고치고, 빼고, 다시 넣는다', async ({ page }) => {
  await fromRecipe(page);
  const task = page.locator('[data-task="mo-build-model"]');
  const menu = async (name: RegExp) => {
    await task.getByRole('button', { name: /순서·메모/ }).click();
    await page.getByTestId('menu-panel').getByRole('button', { name }).click();
  };
  await menu(/메모…/);
  await page.getByRole('dialog').getByRole('textbox').fill('첫 실험');
  await page.getByRole('dialog').getByRole('button', { name: '저장' }).click();
  await expect(task).toContainText('메모: 첫 실험');
  await menu(/빼기/);
  await page.getByRole('dialog').getByRole('textbox').fill('시험');
  await page.getByRole('dialog').getByRole('button', { name: '빼기' }).click();
  await expect(task).toHaveCount(0);
  await page.locator('[data-fold="missing"] > summary').click();
  await page.getByRole('button', { name: /넣기.*모델 만들기/ }).click();
  await expect(task).toHaveCount(1);
});

test('빈 시퀀스를 만들고, 없는 주소와 작업 페이지에서 오는 길이 있다', async ({ page }) => {
  await page.goto('/kb/steps/modeling/mo-build-model/');
  await page.locator('#methods').getByRole('link', { name: '실험 시퀀스' }).click();
  await expect(page.getByTestId('sequence-list')).toBeVisible();
  await page.getByRole('button', { name: '빈 시퀀스 만들기' }).click();
  await page.getByRole('dialog').getByLabel('제목').fill('빈 실험');
  await page.getByRole('dialog').getByRole('button', { name: '만들기' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('빈 실험');
  await expect(page.getByTestId('sequence-state')).toContainText('고칠 것');
  await page.goto('/sequences/?open=seq-none');
  await expect(page.getByTestId('sequence-list').getByRole('alert')).toContainText('그 시퀀스가 없습니다');
});

test('접근성 위반이 없고, 휴대폰 폭에서도 가로로 넘치지 않는다', async ({ page }) => {
  await fromRecipe(page);
  await page.locator('details').evaluateAll((all) => all.forEach((item) => item.setAttribute('open', '')));
  expect(await axe(page)).toEqual([]);
  await dark(page);
  expect(await axe(page)).toEqual([]);
  await page.setViewportSize({ width: 375, height: 760 });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: '목록' }).click();
  await expect(page.getByTestId('sequence-list')).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
  expect(await axe(page)).toEqual([]);
  await page.getByTestId('sequence-list').getByRole('button', { name: /더 보기/ }).click();
  await expect(page.getByTestId('menu-panel').getByRole('button', { name: /지우기/ })).toBeInViewport({ ratio: 1 });
});

test('저장이 막힌 브라우저에서는 알리고 메모리로 이어 간다', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('막힘', 'SecurityError');
      },
    });
  });
  await fromRecipe(page);
  await expect(page.getByText('이 브라우저에 저장할 수 없어')).toBeVisible();
  await expect(page.getByText('빠진 것 없음')).toBeVisible();
});
