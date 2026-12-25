/**
 * 첫 화면 속도(로드맵 편집기 정책안 24.9의 8): 로드맵 화면을 처음 열 때 받는 스크립트의 크기와, 작업 노드 24개가 그려질 때까지의
 * 시간(브라우저 안 performance.now, 5번의 가운데 값)을 잽니다. 기준 빌드와 바꾼 빌드에서 각각 돌려 E2E_OBSERVE_DIR/first-load.json에 남기고,
 * 동등 시험 작업이 두 값을 견줍니다(scripts/compare-first-load.ts). 편집 부품(작업자 모드의 창, 검사)은 편집을 시작할 때 불러오므로
 * 여기에 들어가지 않습니다(roadmap-worker.spec.ts가 따로 확인).
 */
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

test('로드맵 화면을 처음 열 때 받는 스크립트와 그려지기까지의 시간', async ({ browser }) => {
  const times: number[] = [];
  let scripts = 0;
  let bytes = 0;
  let gzip = 0;
  for (let run = 0; run < 5; run++) {
    // 매번 새 브라우저 문맥(캐시 없음)
    const context = await browser.newContext();
    const page = await context.newPage();
    const bodies: Promise<Buffer>[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'script') bodies.push(response.body().catch(() => Buffer.alloc(0)));
    });
    await page.goto('/roadmap/');
    const handle = await page.waitForFunction(() => (document.querySelectorAll('.react-flow__node-task').length === 24 ? performance.now() : false));
    times.push(Math.round((await handle.jsonValue()) as number));
    await expect(page.locator('.react-flow__node-task')).toHaveCount(24);
    await page.waitForLoadState('networkidle');
    if (run === 0) {
      const list = await Promise.all(bodies);
      scripts = list.length;
      bytes = list.reduce((a, b) => a + b.length, 0);
      gzip = list.reduce((a, b) => a + gzipSync(b, { level: 9 }).length, 0);
    }
    await context.close();
  }
  const sorted = [...times].sort((a, b) => a - b);
  const result = { scripts, bytes, gzip, readyMs: sorted[Math.floor(sorted.length / 2)], runs: times };
  console.log(JSON.stringify(result));
  const dir = process.env.E2E_OBSERVE_DIR;
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'first-load.json'), JSON.stringify(result, null, 2) + '\n');
  }
});
