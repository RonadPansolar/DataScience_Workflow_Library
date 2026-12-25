/**
 * 로드맵 확장의 넘어가는 기준(로드맵 편집기 정책안 24.8의 6-1): 견본 방법 3개로 pnpm index 통과
 *
 *   pnpm index:sample [--keep <폴더>]
 *
 * 저장소의 content/·notebooks/를 임시 폴더에 복사하고 packages/validate/test/fixtures/extension의 표본(방법 3개, 방법군 5개,
 * 슬롯 1개, 레시피 1개)을 얹은 뒤, 같은 검사 스크립트를 그 폴더에서 돌립니다. 저장소의 파일은 바꾸지 않습니다.
 * --keep을 주면 그 폴더에 만들고 남깁니다(표본을 넣은 사이트를 빌드해 볼 때).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const FIXTURE = path.join(ROOT, 'packages/validate/test/fixtures/extension');
const keep = process.argv.includes('--keep') ? process.argv[process.argv.indexOf('--keep') + 1] : undefined;
const dir = keep ? path.resolve(ROOT, keep) : fs.mkdtempSync(path.join(os.tmpdir(), 'dsl-extension-'));

for (const name of ['content', 'notebooks']) {
  fs.cpSync(path.join(ROOT, name), path.join(dir, name), { recursive: true });
  fs.cpSync(path.join(FIXTURE, name), path.join(dir, name), { recursive: true });
}
const roadmapFile = path.join(dir, 'content/roadmap/crisp-dm.json');
const roadmap = JSON.parse(fs.readFileSync(roadmapFile, 'utf8')) as { version: number; nodes: { id: string; slots?: unknown }[] };
const slots = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'slots.json'), 'utf8')) as Record<string, unknown[]>;
roadmap.version += 1;
for (const node of roadmap.nodes) if (slots[node.id]) node.slots = slots[node.id];
fs.writeFileSync(roadmapFile, JSON.stringify(roadmap, null, 2));
const recipeFile = path.join(dir, 'content/roadmap/recipes/recipe-churn-baseline.json');
const recipe = JSON.parse(fs.readFileSync(recipeFile, 'utf8')) as { basedOn: { roadmapVersion: number } };
recipe.basedOn.roadmapVersion = roadmap.version;
fs.writeFileSync(recipeFile, JSON.stringify(recipe, null, 2));

const tsx = path.join(ROOT, 'node_modules/tsx/dist/cli.mjs');
const run = spawnSync(process.execPath, [tsx, path.join(ROOT, 'scripts/build-index.ts'), '--base', ROOT], {
  cwd: dir,
  stdio: 'inherit',
  // 표본의 경고가 Pull Request 파일 주석으로 붙지 않게 합니다.
  env: { ...process.env, GITHUB_ACTIONS: '' },
});
let ok = run.status === 0;
if (ok) {
  const catalog = JSON.parse(fs.readFileSync(path.join(dir, '.generated/catalog.json'), 'utf8')) as { methods: unknown[]; slots: { published: string[]; drafts: string[] }[] };
  ok = catalog.methods.length === 3 && catalog.slots[0]?.published.length === 2 && catalog.slots[0]?.drafts.length === 1;
}
if (!keep) fs.rmSync(dir, { recursive: true, force: true });
console.log(ok ? '견본 방법 3개로 검사 통과' : '견본 방법 3개의 검사 실패');
process.exit(ok ? 0 : 1);
