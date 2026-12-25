/**
 * 로드맵 화면·조작 동등 시험 (구축 5-1·5-2의 넘어가는 기준, 로드맵 편집기 정책안 24.8)
 *
 * 빌드한 정적 사이트(out/)를 띄우고 로드맵 화면을 찍거나 임시 편집을 해 봅니다.
 * 공용 부품을 옮기거나 React Flow를 올린 Pull Request에서, 기준 커밋의 빌드와 바꾼 빌드에 같은 시험을 돌려
 * 화면 그림이 픽셀까지 같고 조작 결과(sessionStorage·localStorage)가 같은지 봅니다(.github/workflows/equivalence.yml).
 *
 * SITE_DIR          띄울 정적 사이트 폴더(기본 out). BASE_PATH 없이 빌드한 것
 * E2E_SNAPSHOT_DIR  화면 그림을 두는 폴더. 기준 빌드에서 --update-snapshots로 만들고 바꾼 빌드에서 견줌
 * E2E_OBSERVE_DIR   조작 결과를 JSON으로 남길 폴더(두 빌드의 결과를 견줄 때)
 * PW_CHROME_CHANNEL 설치된 Chrome을 쓸 때 chrome
 */
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const siteDir = path.resolve(process.cwd(), process.env.SITE_DIR ?? 'out');
const snapshotDir = process.env.E2E_SNAPSHOT_DIR ? path.resolve(process.cwd(), process.env.E2E_SNAPSHOT_DIR) : '{testDir}/__screens__';
const channel = process.env.PW_CHROME_CHANNEL;
const PORT = 4321;

export default defineConfig({
  testDir: '.',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  snapshotPathTemplate: `${snapshotDir}/{arg}{ext}`,
  use: {
    ...devices['Desktop Chrome'],
    ...(channel ? { channel } : {}),
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  // threshold: 기본값 0.2는 옅은 색 차이를 같은 픽셀로 봅니다(카드의 흐림이 바뀌어도 거의 잡지 못함). 0은 같은 빌드를 두 번 찍어도
  // 그림자 자리가 색 값 1~2만큼 흔들려 실패하므로, 그 흔들림만 넘기는 0.02를 씁니다.
  expect: { toHaveScreenshot: { maxDiffPixels: 0, threshold: 0.02, animations: 'disabled', caret: 'hide' } },
  webServer: {
    command: `pnpm exec serve "${siteDir}" -l ${PORT} --no-clipboard --no-port-switching`,
    url: `http://127.0.0.1:${PORT}/roadmap/`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
