/**
 * 개발 서버: 색인을 만든 뒤 next dev를 띄우고, content/·notebooks/가 바뀌면 색인을 다시 만듭니다.
 *   pnpm dev
 *
 * 참고: 다른 페이지에 삽입(![[id#block]])된 블록은 그 페이지가 다시 컴파일될 때 바뀝니다.
 * 개발 중 원본 블록을 고쳤는데 인용한 페이지가 그대로라면, 인용한 파일을 한 번 저장하세요.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
// node_modules/.bin 의 실행 파일은 Windows에서 .cmd 파일이라 셸 없이 실행할 수 없습니다.
// 그래서 지금 실행 중인 node(process.execPath)로 각 도구의 JS 진입 파일을 직접 실행합니다(Windows·macOS·Linux 공통).
const tsxCli = path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const nextCli = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

function runIndex() {
  const r = spawnSync(process.execPath, [tsxCli, 'scripts/build-index.ts'], { stdio: 'inherit' });
  return r.status === 0;
}

if (!runIndex()) {
  console.error('\n색인 검사에서 오류가 났습니다. 위 메시지를 고친 뒤 다시 실행하세요.');
  process.exit(1);
}

const next = spawn(process.execPath, [nextCli, 'dev', ...process.argv.slice(2)], { stdio: 'inherit' });
next.on('exit', (code) => process.exit(code ?? 0));

let timer: NodeJS.Timeout | undefined;
const schedule = (file: string | null) => {
  if (file && /(^|[\\/])\.|~$/.test(file)) return; // 숨김·임시 파일 무시
  clearTimeout(timer);
  timer = setTimeout(() => {
    console.log(`\n[dev] ${file ?? '파일'} 변경 → 색인을 다시 만듭니다`);
    runIndex();
  }, 300);
};

for (const dir of ['content', 'notebooks']) {
  const full = path.join(root, dir);
  if (fs.existsSync(full)) fs.watch(full, { recursive: true }, (_e, file) => schedule(file));
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    next.kill(sig);
    process.exit(0);
  });
}
