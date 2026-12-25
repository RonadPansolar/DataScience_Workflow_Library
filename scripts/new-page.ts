/**
 * 템플릿으로 새 페이지를 만듭니다. (정책: 작성·검수 워크플로 1단계)
 *
 *   pnpm new <유형> <id> [하위 폴더]
 *
 *   pnpm new theory feature-scaling preprocessing   → content/kb/theory/preprocessing/feature-scaling.mdx
 *   pnpm new code sklearn-train-test-split          → content/kb/code/sklearn/sklearn-train-test-split.mdx
 *   pnpm new error pandas-settingwithcopy-chained   → content/kb/errors/pandas/…
 *   pnpm new term term-overfitting                  → content/kb/glossary/term-overfitting.mdx
 *   pnpm new family fam-classification machine-learning/supervised/classification
 *                                                   → content/kb/methods/…/classification/index.mdx (방법군)
 *   pnpm new method knn-classifier machine-learning/supervised/classification
 *                                                   → content/kb/methods/…/classification/knn-classifier.mdx
 *
 * 새 페이지는 status: draft로 시작합니다. 내용을 채운 뒤 pnpm index로 검사하세요.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ID_PATTERN, PHASES, PHASE_INFO, THEORY_DOMAINS, TYPE_FOLDER, type Phase } from '../lib/kb-schema';

type Kind = keyof typeof TYPE_FOLDER | 'family';
const KINDS: Kind[] = [...(Object.keys(TYPE_FOLDER) as Kind[]), 'family'];

const [kindArg, id, subArg] = process.argv.slice(2);

function fail(msg: string): never {
  console.error(`✖ ${msg}`);
  console.error('  사용법: pnpm new <step|theory|code|error|term|guide|method|family> <id> [하위 폴더]');
  process.exit(1);
}

if (!kindArg || !id) fail('유형과 id를 적어 주세요.');
if (!KINDS.includes(kindArg as Kind)) fail(`알 수 없는 유형 "${kindArg}"`);
const kind = kindArg as Kind;
if (!ID_PATTERN.test(id)) fail(`id "${id}"는 영문 소문자, 숫자, 하이픈만 쓸 수 있습니다.`);

const kbRoot = path.join(process.cwd(), 'content', 'kb');

// 전체에서 id가 유일한지 확인 (.md도 페이지, . 이나 _ 로 시작하는 폴더는 제외 — 명세 1.1)
function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) return d.name.startsWith('.') || d.name.startsWith('_') ? [] : walk(full);
    return /\.mdx?$/.test(d.name) ? [full] : [];
  });
}
const clash = walk(kbRoot).find((f) => path.basename(f).replace(/\.mdx?$/, '') === id);
if (clash) fail(`id "${id}"는 이미 있습니다: ${path.relative(process.cwd(), clash)}`);

// 하위 폴더 결정
let sub = subArg ?? '';
let phase: Phase | undefined;
if (kind === 'step') {
  const code = id.split('-')[0] as Phase;
  if (!PHASES.includes(code)) fail(`작업 단계 id는 ${PHASES.join('|')}- 로 시작해야 합니다.`);
  phase = code;
  sub = PHASE_INFO[code].folder;
} else if (kind === 'theory') {
  sub = sub || 'statistics';
  if (!(THEORY_DOMAINS as readonly string[]).includes(sub)) fail(`이론 하위 폴더는 ${THEORY_DOMAINS.join(', ')} 중 하나입니다.`);
} else if (kind === 'code' || kind === 'error') {
  sub = sub || id.split('-')[0];
} else if (kind === 'term' && !id.startsWith('term-')) {
  fail('용어 id는 term- 으로 시작합니다.');
} else if (kind === 'guide' && !id.startsWith('guide-')) {
  fail('튜토리얼 id는 guide- 로 시작합니다.');
} else if (kind === 'method' || kind === 'family') {
  if (!/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(sub)) fail('방법군 폴더를 적어 주세요 (예: machine-learning/supervised/classification).');
  if (kind === 'family' && !id.startsWith('fam-')) fail('방법군 id는 fam- 으로 시작합니다.');
}

const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; // 이 컴퓨터 시간대 기준
let body = fs
  .readFileSync(path.join(process.cwd(), 'templates', `${kind}.mdx`), 'utf8')
  .replaceAll('{{id}}', id)
  .replaceAll('{{date}}', today);

if (phase) body = body.replace(/^phase: .*$/m, `phase: ${phase}`);
if (kind === 'theory') body = body.replace(/^domain: .*$/m, `domain: ${sub}`);
if (kind === 'code' || kind === 'error') body = body.replace(/^library: .*$/m, `library: ${sub}`);

const dir = path.join(kbRoot, TYPE_FOLDER[kind === 'family' ? 'method' : kind], sub);
// 방법군은 폴더의 index 페이지입니다.
const file = path.join(dir, kind === 'family' ? 'index.mdx' : `${id}.mdx`);
if (fs.existsSync(file)) fail(`이미 있는 파일입니다: ${path.relative(process.cwd(), file)}`);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, body);

console.log(`✔ 만들었습니다: ${path.relative(process.cwd(), file)}`);
const rel = path.relative(process.cwd(), dir).replace(/\\/g, '/');
if (sub && !fs.existsSync(path.join(dir, 'meta.json'))) {
  console.log(`  새 폴더입니다. 화면의 폴더 제목을 정하려면 ${rel}/meta.json 을 만드세요.`);
} else {
  console.log(`  메뉴 순서를 정하려면 ${rel}/meta.json 의 pages에 "${id}"를 원하는 자리에 넣습니다 (없으면 "..." 자리에 이름순).`);
}
console.log(`  이미지는 ${rel}/_assets/${id}/${id}--<설명>.webp 에 두고 본문에 ![[${id}--<설명>.webp|대체 텍스트]]로 씁니다.`);
console.log('  내용을 채운 뒤 pnpm index 로 검사하세요.');
