/**
 * 첫 화면 속도 비교(로드맵 편집기 정책안 24.9의 8 "로드맵 화면을 처음 여는 속도가 지금보다 느려지지 않습니다").
 * e2e/first-load.spec.ts가 기준 빌드와 바꾼 빌드에서 남긴 first-load.json을 견줍니다.
 *
 * - 받는 스크립트(gzip 크기)가 기준의 3%를 넘게 늘지 않습니다.
 * - 작업 노드 24개가 그려질 때까지의 시간(5번의 가운데 값)이 기준의 15% + 50ms를 넘게 늦어지지 않습니다(실행기의 흔들림을 넘는 차이만 봄).
 *
 *   pnpm exec tsx scripts/compare-first-load.ts <기준 first-load.json> <바꾼 first-load.json>
 */
import fs from 'node:fs';

interface FirstLoad {
  scripts: number;
  bytes: number;
  gzip: number;
  readyMs: number;
  runs: number[];
}

const [basePath, headPath] = process.argv.slice(2);
if (!basePath || !headPath) {
  console.error('사용법: tsx scripts/compare-first-load.ts <기준 first-load.json> <바꾼 first-load.json>');
  process.exit(2);
}
const base = JSON.parse(fs.readFileSync(basePath, 'utf8')) as FirstLoad;
const head = JSON.parse(fs.readFileSync(headPath, 'utf8')) as FirstLoad;
const pct = (a: number, b: number) => `${(((b - a) / a) * 100).toFixed(1)}%`;
const lines = [
  '| | 기준 | 바꾼 것 | 차이 |',
  '| --- | --- | --- | --- |',
  `| 스크립트 수 | ${base.scripts} | ${head.scripts} | ${head.scripts - base.scripts} |`,
  `| 스크립트 크기(풀린 크기) | ${base.bytes} | ${head.bytes} | ${pct(base.bytes, head.bytes)} |`,
  `| 스크립트 크기(gzip) | ${base.gzip} | ${head.gzip} | ${pct(base.gzip, head.gzip)} |`,
  `| 작업 노드가 그려질 때까지(ms, 가운데 값) | ${base.readyMs} (${base.runs.join(', ')}) | ${head.readyMs} (${head.runs.join(', ')}) | ${head.readyMs - base.readyMs} |`,
];
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### 로드맵 첫 화면(24.9의 8)\n\n${lines.join('\n')}\n`);

const problems: string[] = [];
if (head.gzip > base.gzip * 1.03) problems.push(`첫 화면 스크립트가 기준보다 ${pct(base.gzip, head.gzip)} 늘었습니다(3%까지).`);
if (head.readyMs > base.readyMs * 1.15 + 50) problems.push(`로드맵이 그려지기까지 기준보다 ${head.readyMs - base.readyMs}ms 늦습니다(15% + 50ms까지).`);
if (problems.length) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
console.log('첫 화면 속도: 기준보다 느려지지 않았습니다.');
