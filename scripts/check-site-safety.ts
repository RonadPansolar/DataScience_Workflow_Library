/**
 * 사이트 빌드 결과(out/) 안전 검사 (로드맵 편집기 정책안 24.9의 2, 24.2 "모드 경계", 24.5 "보내지 않음")
 *
 * 1. GitHub 토큰 모양의 글자(ghp_, github_pat_ 등)가 없습니다.
 * 2. 저장소에 쓰는 코드가 없습니다: GitHub API 주소(api.github.com)와 git 쓰기 경로(git-receive-pack)가 없습니다.
 * 3. 작업자 편집과 실험 시퀀스를 밖으로 보내는 코드가 없습니다: 작업자 편집 코드(시퀀스 kind "dsl.sequence"와 저장 키 "dsl:sequences",
 *    작업자 편집 파일 kind "dsl.roadmap-edit"나
 *    탭 저장 키, 파일 이름 끝 .dsl-roadmap-edit.json, 스키마 문장을 담은 묶음)에 네트워크로 보내는 함수(fetch, XMLHttpRequest, sendBeacon, WebSocket, EventSource)가 없습니다.
 *    작업자 편집 파일은 브라우저 안에서 Blob을 만들어 내려받기만 합니다.
 *
 *   pnpm exec tsx scripts/check-site-safety.ts [out]
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? 'out');
if (!fs.existsSync(root)) {
  console.error(`빌드 결과 폴더가 없습니다: ${root}. 먼저 pnpm build를 돌립니다.`);
  process.exit(2);
}

function* files(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(p);
    else if (/\.(js|mjs|html|json|txt|css)$/.test(entry.name)) yield p;
  }
}

const TOKEN = /\b(?:ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|ghu_[A-Za-z0-9]{20,}|ghs_[A-Za-z0-9]{20,}|ghr_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/;
const WRITE = /api\.github\.com|git-receive-pack|uploads\.github\.com/;
const WORKER = /dsl\.sequence|dsl:sequences|dsl\.roadmap-edit|dsl:roadmap:crisp-dm:session|\.dsl-roadmap-edit\.json|my-로 시작합니다/;
const SEND = /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|new\s+EventSource/;

const problems: string[] = [];
let scanned = 0;
let workerBundles = 0;
for (const file of files(root)) {
  const text = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file);
  scanned++;
  const token = TOKEN.exec(text);
  if (token) problems.push(`${rel}: GitHub 토큰 모양의 글자(${token[0].slice(0, 8)}…)가 있습니다`);
  const write = WRITE.exec(text);
  if (write) problems.push(`${rel}: 저장소에 쓰는 주소(${write[0]})가 있습니다`);
  if (file.endsWith('.js') && WORKER.test(text)) {
    workerBundles++;
    const send = SEND.exec(text);
    if (send) problems.push(`${rel}: 작업자 편집 코드가 든 묶음에 밖으로 보내는 함수(${send[0].trim()})가 있습니다`);
  }
}

if (workerBundles === 0) problems.push('작업자 편집 코드가 든 묶음을 찾지 못했습니다. 검사 기준(kind, 탭 저장 키)이 바뀌었는지 확인합니다');
if (problems.length) {
  console.error(`사이트 안전 검사 실패(파일 ${scanned}개):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`사이트 안전 검사 통과: 파일 ${scanned}개, 작업자 편집 묶음 ${workerBundles}개에 토큰·저장소 쓰기·밖으로 보내기 코드가 없습니다.`);
