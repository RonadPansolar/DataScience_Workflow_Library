/**
 * 두 빌드의 .generated/를 견줍니다(구축 5-1·5-2의 넘어가는 기준 "화면 데이터가 전과 같음").
 * 만든 시각(generatedAt)만 빼고 JSON 파일마다 내용이 같아야 합니다. roadmap-view.json은 바이트까지 같아야 합니다.
 *
 *   pnpm exec tsx scripts/compare-generated.ts <기준 .generated> <바꾼 .generated>
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [baseDir, headDir] = process.argv.slice(2);
if (!baseDir || !headDir) {
  console.error('사용법: tsx scripts/compare-generated.ts <기준 폴더> <바꾼 폴더>');
  process.exit(2);
}
const list = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'check-report.json').sort();
const baseFiles = list(baseDir);
const headFiles = list(headDir);
let failed = false;
const gone = baseFiles.filter((f) => !headFiles.includes(f));
if (gone.length) {
  console.error(`기준에 있던 파일이 없어졌습니다: ${gone.join(', ')}`);
  failed = true;
}
// 새로 만드는 파일은 전의 화면과 자료를 바꾸지 않으므로 알리기만 합니다.
for (const file of headFiles.filter((f) => !baseFiles.includes(f))) console.log(`${file}: 새 파일`);
for (const file of baseFiles.filter((f) => headFiles.includes(f))) {
  const a = fs.readFileSync(path.join(baseDir, file), 'utf8');
  const b = fs.readFileSync(path.join(headDir, file), 'utf8');
  if (file === 'roadmap-view.json') {
    if (a !== b) {
      console.error(`${file}: 바이트가 다릅니다`);
      failed = true;
    } else console.log(`${file}: 같음(바이트)`);
    continue;
  }
  const strip = (text: string) => {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) delete value.generatedAt;
    return value;
  };
  if (!isDeepStrictEqual(strip(a), strip(b))) {
    console.error(`${file}: 내용이 다릅니다(generatedAt 제외)`);
    failed = true;
  } else console.log(`${file}: 같음(generatedAt 제외)`);
}
process.exit(failed ? 1 : 0);
