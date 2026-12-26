/**
 * 지식 베이스·로드맵 빌드 스크립트
 *
 *   pnpm index        (pnpm dev / pnpm build 앞에서 자동 실행)
 *
 * 하는 일 (정책: 지식 베이스 "인용·관계·백링크", "작성·검수 워크플로",
 *               로드맵 "지식 베이스 연결", "검증과 변경 관리")
 *   1. content/kb 의 모든 페이지 속성을 스키마로 검증
 *   2. 관계·링크·삽입 인용 대상이 실제로 있는지 검사
 *   3. 역참조와 백링크를 계산해 .generated/kb-index.json 작성
 *   4. 노트북의 라벨 셀을 꺼내 .generated/notebook-cells.json 작성
 *   5. 로드맵을 검증하고 좌표를 계산해 .generated/roadmap-view.json 작성
 *      로드맵 확장(어휘·방법·슬롯·레시피, 로드맵 편집기 정책안 12.5)을 검증하고 .generated/catalog.json 작성
 *   6. 이미지·마크다운 링크·메뉴(meta.json)를 검사 (콘텐츠 입력 명세 1.1)
 * 오류가 하나라도 있으면 종료 코드 1로 끝나서 빌드가 멈춥니다.
 *
 * 옵션
 *   --report <파일>  검사 결과를 JSON으로 저장 (GitHub Actions·관리자용 서비스가 읽음)
 *   --base <폴더>    견줄 기준(보통 main)의 저장소 폴더. 어휘 값·공개된 방법 id·레시피가 쓰는 슬롯을 지웠는지 봅니다
 *   GitHub Actions 안에서는 오류·경고를 파일 줄 위치 주석(::error file=…)으로도 출력합니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { kindForPath, schemaForPath, type KbType } from '../lib/kb-schema';
import {
  parseMdx,
  findWikiRefs,
  findBlocks,
  findHeadingSlugs,
  findImages,
  findInlineEmbeds,
  findImageEmbeds,
  findMarkdownLinks,
  findBrokenImageText,
  findCaretBlockMarkers,
  findMethodBody,
  normalizeAnchor,
  isAllowedImage,
  isImageName,
  type ImageEmbed,
  type MarkdownLink,
} from '../lib/mdx-parse';
import { readNotebookCells, type NotebookCell } from '../lib/notebook';
import type { RoadmapView } from '../lib/roadmap-schema';
import { buildRoadmapView } from '@dsl/validate';
import { checkExtension, type ExtensionBase, type ExtensionPage } from '@dsl/validate/extension';
import { roadmapSchema } from '@dsl/schema';
import { roadmapEditJsonSchema } from '@dsl/schema/roadmap-edit-json';
import { sequenceJsonSchema } from '@dsl/schema/sequence-json';
import type { IndexPage, KbIndex } from '../lib/kb-index';
import { visit } from 'unist-util-visit';
import { imageSize } from 'image-size';

const ROOT = process.cwd();
const KB_DIR = path.join(ROOT, 'content/kb');
const OUT_DIR = path.join(ROOT, '.generated');
const ROADMAP_FILE = path.join(ROOT, 'content/roadmap/crisp-dm.json');
const VOCAB_FILE = 'content/roadmap/vocab.json';
const RECIPES_DIR = 'content/roadmap/recipes';
const TAGS_FILE = path.join(ROOT, 'content/tags.json');
const PUBLIC_DIR = path.join(ROOT, 'public');

/** 이미지 용량·크기 기준 (사용자 결정 2026-12-10: 400KB 권장, 1MB 경고, 2MB 실패, 가로 1600px 경고) */
export const IMAGE_LIMITS = {
  recommendBytes: 400 * 1024,
  warnBytes: 1024 * 1024,
  failBytes: 2 * 1024 * 1024,
  warnWidth: 1600,
} as const;

const argv = process.argv.slice(2);
const option = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
const reportPath = option('--report');
const basePath = option('--base');

/* ------------------------------------------------------------------ */
/* 결과 보고                                                            */
/* ------------------------------------------------------------------ */

/** 검사 결과 한 건. where는 "파일" 또는 "파일:줄" */
interface Finding {
  file: string;
  line?: number;
  message: string;
}
const errors: Finding[] = [];
const warnings: Finding[] = [];
function finding(where: string, message: string): Finding {
  const m = where.match(/^(.*):(\d+|\?)$/);
  if (!m) return { file: where, message };
  return { file: m[1], line: m[2] === '?' ? undefined : Number(m[2]), message };
}
const err = (where: string, msg: string) => errors.push(finding(where, msg));
const warn = (where: string, msg: string) => warnings.push(finding(where, msg));
const fmt = (f: Finding) => `${f.file}${f.line ? `:${f.line}` : ''}: ${f.message}`;
const rel = (p: string) => path.relative(ROOT, p).replace(/\\/g, '/');

/* ------------------------------------------------------------------ */
/* 1. 페이지 읽기와 스키마 검증                                         */
/* ------------------------------------------------------------------ */

/** 유형별 관계 필드와 대상 유형 (정책: 유형별 추가 속성의 "관계 속성") */
const RELATION_FIELDS: Record<KbType, Record<string, KbType>> = {
  step: { theories: 'theory', code: 'code' },
  theory: { prerequisites: 'theory' },
  code: { theories: 'theory' },
  error: { steps: 'step', code: 'code' },
  term: { theory: 'theory' },
  guide: { steps: 'step' },
  method: { theories: 'theory' },
  family: { theory: 'theory' },
  hub: {},
};

const COMMON_KEYS = new Set([
  'id',
  'type',
  'title',
  'description',
  'status',
  'level',
  'tags',
  'aliases',
  'cover',
  'created',
  'former_ids',
  'replaced_by',
  'icon',
  'full',
  'staticParams',
]);

/** 이름이 . 이나 _ 로 시작하는 폴더(.obsidian, .trash, _templates, _assets 등)는 페이지로 읽지 않습니다. (명세 1.1) */
const isIgnoredDir = (name: string) => name.startsWith('.') || name.startsWith('_');

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return isIgnoredDir(entry.name) ? [] : walk(full);
    return /\.mdx?$/.test(entry.name) ? [full] : [];
  });
}

/** 이미지 검사용: . 으로 시작하는 폴더만 빼고 모든 파일 */
function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith('.') ? [] : walkFiles(full);
    return entry.isFile() ? [full] : [];
  });
}

function urlOf(relToKb: string) {
  const slugs = relToKb.replace(/\.mdx?$/, '').split('/');
  if (slugs[slugs.length - 1] === 'index') slugs.pop();
  return slugs.length ? `/kb/${slugs.join('/')}` : '/kb';
}

interface Parsed {
  page: IndexPage;
  headingSlugs: string[];
  refs: ReturnType<typeof findWikiRefs>;
  notebookRefs: { src: string; line?: number }[];
  inlineEmbeds: number[];
  images: ReturnType<typeof findImages>;
  imageEmbeds: ImageEmbed[];
  mdLinks: MarkdownLink[];
  /** 방법·방법군 페이지만: 로드맵 확장 검사가 보는 것 */
  extension?: Pick<ExtensionPage, 'formerIds' | 'replacedBy' | 'body'>;
}

const tagsData = JSON.parse(fs.readFileSync(TAGS_FILE, 'utf8')) as {
  tags: { name: string; group: string }[];
};
const tagNames = new Set(tagsData.tags.map((t) => t.name));
{
  const seen = new Set<string>();
  for (const t of tagsData.tags) {
    if (/\s/.test(t.name)) err(rel(TAGS_FILE), `태그 "${t.name}"에 공백이 있습니다. 여러 낱말은 하이픈으로 잇습니다 (예: ${t.name.trim().replace(/\s+/g, '-')})`);
    if (seen.has(t.name)) err(rel(TAGS_FILE), `태그 "${t.name}"가 두 번 등록되어 있습니다`);
    seen.add(t.name);
  }
}

const parsed: Parsed[] = [];
const files = walk(KB_DIR).sort();

for (const file of files) {
  const where = rel(file);
  const relToKb = path.relative(KB_DIR, file).replace(/\\/g, '/');
  const source = fs.readFileSync(file, 'utf8');
  const fm = matter(source);

  let kind: KbType;
  try {
    kind = kindForPath(where);
  } catch (e) {
    err(where, (e as Error).message);
    continue;
  }

  const result = schemaForPath(where).safeParse(fm.data);
  if (!result.success) {
    for (const issue of result.error.issues) {
      err(where, `속성 "${issue.path.join('.') || '(전체)'}" — ${issue.message}`);
    }
    continue;
  }
  const data = result.data as Record<string, unknown>;

  const tree = parseMdx(source);
  const refs = findWikiRefs(tree);
  const blocks = findBlocks(tree);
  const headingSlugs = findHeadingSlugs(tree);

  // 이미지 문법처럼 보이지만 이미지로 읽히지 않은 글자 (경고)
  for (const b of findBrokenImageText(tree)) {
    warn(`${where}:${b.line ?? '?'}`, `"${b.text}"가 이미지로 읽히지 않았습니다. 경로에 공백이 있으면 ![[이름|대체 텍스트]] 형식을 쓰거나 이름을 바꿉니다`);
  }
  // Obsidian 블록 표시 ^id (보류된 기능이라 글자로 보임)
  for (const c of findCaretBlockMarkers(tree)) {
    warn(`${where}:${c.line ?? '?'}`, `문단 끝의 블록 표시 "^${c.id}"는 지원하지 않아 사이트에 글자로 보입니다. 인용할 내용은 <Block id="${c.id}">로 감쌉니다`);
  }

  // <NotebookCell src="..."> 사용 위치
  const notebookRefs: Parsed['notebookRefs'] = [];
  visit(tree, (node) => {
    if (
      (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
      (node as { name?: string }).name === 'NotebookCell'
    ) {
      const attr = ((node as { attributes?: { name?: string; value?: unknown }[] }).attributes ?? []).find(
        (a) => a.name === 'src',
      );
      if (typeof attr?.value === 'string') notebookRefs.push({ src: attr.value, line: node.position?.start.line });
    }
  });

  // 블록 ID 중복
  const blockMap: Record<string, number> = {};
  for (const b of blocks) {
    if (blockMap[b.id] !== undefined) err(where, `블록 ID "${b.id}"가 한 페이지에 두 번 있습니다`);
    blockMap[b.id] = b.lines;
    if (b.lines > 20) warn(where, `인용 블록 "${b.id}"가 ${b.lines}줄입니다 (20줄 이내 권장)`);
  }

  // 태그
  for (const tag of (data.tags as string[]) ?? []) {
    if (/\s/.test(tag)) err(where, `태그 "${tag}"에 공백이 있습니다. 태그는 띄어 쓰지 않고 하이픈으로 잇습니다`);
    else if (tag.startsWith('#')) err(where, `태그 "${tag}"에서 #을 뺍니다 (속성에는 # 없이 씁니다)`);
    else if (!tagNames.has(tag)) err(where, `태그 "${tag}"가 content/tags.json에 없습니다`);
  }

  const relations: Record<string, string[]> = {};
  const props: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (COMMON_KEYS.has(key)) continue;
    if (key in RELATION_FIELDS[kind]) {
      relations[key] = Array.isArray(value) ? (value as string[]) : value ? [value as string] : [];
    } else {
      props[key] = value;
    }
  }

  const slugKey = relToKb.replace(/\.mdx?$/, '').replace(/\//g, '-');
  const pageId = (data.id as string | undefined) ?? `hub-${slugKey.replace(/-?index$/, '') || 'root'}`;

  parsed.push({
    page: {
      id: pageId,
      type: kind,
      title: data.title as string,
      description: data.description as string,
      status: data.status as IndexPage['status'],
      level: data.level as IndexPage['level'],
      tags: (data.tags as string[]) ?? [],
      aliases: (data.aliases as string[]) ?? [],
      url: urlOf(relToKb),
      file: where,
      created: data.created as string | undefined,
      replaced_by: data.replaced_by as string | undefined,
      props,
      relations,
      reverse: {},
      links: [],
      embeds: [],
      backlinks: [],
      blocks: blockMap,
    },
    headingSlugs,
    refs,
    notebookRefs,
    inlineEmbeds: findInlineEmbeds(tree),
    images: findImages(tree),
    imageEmbeds: findImageEmbeds(tree),
    mdLinks: findMarkdownLinks(tree),
    ...(kind === 'method' || kind === 'family'
      ? { extension: { formerIds: data.former_ids as string[], replacedBy: data.replaced_by as string | undefined, body: findMethodBody(tree) } }
      : {}),
  });
}

/* ------------------------------------------------------------------ */
/* 2. ID·관계·링크 검사, 역참조 계산                                    */
/* ------------------------------------------------------------------ */

const pages: Record<string, IndexPage> = {};
const slugsById: Record<string, string[]> = {};
for (const p of parsed) {
  if (pages[p.page.id]) {
    const other = pages[p.page.id].file;
    const sameButExt = other.replace(/\.mdx?$/, '') === p.page.file.replace(/\.mdx?$/, '');
    err(
      p.page.file,
      sameButExt
        ? `확장자만 다른 같은 이름의 파일 ${other}가 있습니다. .md와 .mdx 중 하나만 둡니다`
        : `ID "${p.page.id}"가 ${other}와 겹칩니다 (ID는 전체에서 유일해야 합니다)`,
    );
    continue;
  }
  pages[p.page.id] = p.page;
  slugsById[p.page.id] = p.headingSlugs;
}

// 폐기 예정 문서는 대체 문서를 알려야 함
for (const page of Object.values(pages)) {
  if (page.status === 'deprecated' && !page.replaced_by) {
    err(page.file, 'status가 deprecated이면 replaced_by(대체 문서 ID)가 있어야 합니다');
  }
  if (page.replaced_by && !pages[page.replaced_by]) {
    err(page.file, `replaced_by "${page.replaced_by}"에 해당하는 페이지가 없습니다`);
  }
}

// 관계 → 역참조
for (const page of Object.values(pages)) {
  for (const [field, targets] of Object.entries(page.relations)) {
    const expected = RELATION_FIELDS[page.type][field];
    for (const target of targets) {
      const t = pages[target];
      if (!t) {
        err(page.file, `관계 "${field}"의 대상 "${target}"이(가) 없습니다`);
        continue;
      }
      if (t.type !== expected) {
        err(page.file, `관계 "${field}"는 ${expected} 페이지를 가리켜야 하는데 "${target}"은(는) ${t.type}입니다`);
        continue;
      }
      const key = `${page.type}.${field}`;
      (t.reverse[key] ??= []).push(page.id);
    }
  }
}

// 본문 링크와 삽입 인용
for (const p of parsed) {
  const page = pages[p.page.id];
  if (!page || page !== p.page) continue;
  const linkSet = new Set<string>();
  for (const ref of p.refs) {
    const where = `${page.file}:${ref.line ?? '?'}`;
    const target = pages[ref.id];
    if (!target) {
      err(where, `${ref.embed ? '삽입 인용' : '링크'} 대상 "${ref.id}"이(가) 없습니다`);
      continue;
    }
    if (ref.embed) {
      if (!ref.anchor) {
        err(where, `삽입 인용은 블록을 지정해야 합니다: ![[${ref.id}#블록ID]] (페이지 전체 삽입 금지)`);
        continue;
      }
      const block = ref.anchor.replace(/^\^/, '');
      if (target.blocks[block] === undefined) {
        err(where, `"${ref.id}"에 블록 "${block}"이(가) 없습니다 (<Block id="${block}"> 필요)`);
        continue;
      }
      page.embeds.push({ id: ref.id, block });
    } else if (ref.anchor) {
      checkAnchor(ref.id, ref.anchor, where);
    }
    if (ref.id !== page.id) linkSet.add(ref.id);
  }
  page.links = [...linkSet];
  for (const target of linkSet) pages[target].backlinks.push(page.id);
}

/** [[id#앵커]], [글자](./id.md#앵커)의 앵커가 대상 페이지에 있는가 (블록 id, ^블록 id, 제목 글자, 제목 슬러그) */
function checkAnchor(id: string, anchor: string, where: string) {
  const target = pages[id];
  if (!target) return;
  const a = normalizeAnchor(anchor, target.blocks);
  const ok = a.kind === 'block' ? target.blocks[a.value] !== undefined : slugsById[id]?.includes(a.value);
  if (!ok) {
    err(
      where,
      a.kind === 'block'
        ? `"${id}"에 블록 "${a.value}"이(가) 없습니다 (<Block id="${a.value}"> 필요)`
        : `"${id}"에 앵커 "#${anchor}"(블록 또는 제목)가 없습니다`,
    );
  }
}

// 삽입 인용은 문단에 단독으로 (정책: 삽입 인용 규칙)
for (const p of parsed) {
  for (const line of p.inlineEmbeds) {
    err(`${p.page.file}:${line}`, '삽입 인용 ![[...]]은 한 줄에 단독으로 씁니다');
  }
}

/* ------------------------------------------------------------------ */
/* 2-1. 이미지 (콘텐츠 입력 명세 1.1 "이미지")                          */
/* ------------------------------------------------------------------ */

const IMAGE_NAME_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:--[a-z0-9]+(?:-[a-z0-9]+)*)?\.(?:webp|png|jpg|jpeg|gif|svg)$/;
const kb = (p: string) => rel(p);

/** content/kb 안의 이미지 파일: 이름 → 경로 목록 (루트 기준) */
const imagesByName = new Map<string, string[]>();
/** 이미지 파일 → 그 이미지를 쓰는 페이지 */
const imageUsers = new Map<string, Set<string>>();
const kbFiles = walkFiles(KB_DIR);

for (const file of kbFiles) {
  const where = kb(file);
  const name = path.basename(file);
  const segments = path.relative(KB_DIR, file).replace(/\\/g, '/').split('/');
  const inAssets = segments.includes('_assets');
  const looksImage = isImageName(name);
  if (!looksImage && !inAssets) continue;
  if (!looksImage) {
    if (name !== '.DS_Store') err(where, `_assets 폴더에는 이미지만 둡니다 (허용 확장자: .webp .png .jpg .jpeg .gif .svg)`);
    continue;
  }
  (imagesByName.get(name) ?? imagesByName.set(name, []).get(name)!).push(where);
  imageUsers.set(where, new Set());

  if (!inAssets) {
    err(where, '이미지는 이미지를 쓰는 페이지 폴더 아래 _assets/<페이지 id>/ 에 둡니다');
  }
  if (!isAllowedImage(name)) {
    err(where, `허용되지 않은 이미지 확장자입니다 (허용: .webp .png .jpg .jpeg .gif .svg)`);
    continue;
  }
  if (!IMAGE_NAME_RULE.test(name)) {
    err(where, `이미지 이름 "${name}"이 규칙에 맞지 않습니다. 영문 소문자·숫자·하이픈과 확장자만 씁니다 (예: <페이지 id>--<설명>.webp)`);
  }
  // 위치 _assets/<페이지 id>/<페이지 id>--<설명>.<확장자> (권장 형식)
  const ai = segments.lastIndexOf('_assets');
  const folderId = segments[ai + 1];
  if (inAssets && segments.length - ai === 3 && IMAGE_NAME_RULE.test(name) && !name.startsWith(`${folderId}--`)) {
    warn(where, `이미지 이름은 "${folderId}--<설명>" 형식을 권장합니다 (보관함 전체에서 이름이 겹치지 않게)`);
  }
  if (inAssets && segments.length - ai !== 3) {
    warn(where, '이미지는 _assets/<페이지 id>/ 바로 아래에 둡니다');
  }

  // 용량과 크기
  const bytes = fs.statSync(file).size;
  const kbText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`);
  if (bytes > IMAGE_LIMITS.failBytes) {
    err(where, `이미지 용량 ${kbText(bytes)}가 한도 2MB를 넘습니다 (권장 400KB 이하, WebP로 바꾸거나 크기를 줄입니다)`);
  } else if (bytes > IMAGE_LIMITS.warnBytes) {
    warn(where, `이미지 용량 ${kbText(bytes)}가 1MB를 넘습니다 (권장 400KB 이하)`);
  }
  try {
    const dim = imageSize(fs.readFileSync(file));
    if (dim.width && dim.width > IMAGE_LIMITS.warnWidth) {
      warn(where, `이미지 가로 ${dim.width}px가 1600px를 넘습니다 (본문 폭에 맞춰 줄어 보이므로 1600px 이하 권장)`);
    }
  } catch (e) {
    err(where, `이미지를 읽을 수 없습니다: ${(e as Error).message}`);
  }
}

for (const [name, list] of imagesByName) {
  if (list.length > 1) {
    for (const f of list) err(f, `같은 이름의 이미지 "${name}"가 ${list.length}곳에 있습니다. ![[${name}]]이 어느 것인지 정할 수 없으므로 이름을 바꿉니다`);
  }
}

/** 이미지 이름 → 경로 (이름이 하나뿐인 것만). remark-wiki가 ![[이름]]을 경로로 바꿀 때 씁니다. */
const imageIndex: Record<string, string> = {};
for (const [name, list] of imagesByName) if (list.length === 1) imageIndex[name] = list[0];

const safeDecode = (s: string) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};
const isExternal = (url: string) => /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//');

for (const p of parsed) {
  const page = pages[p.page.id];
  if (!page || page !== p.page) continue;
  const fileDir = path.dirname(path.join(ROOT, page.file));

  // 표준 마크다운 이미지 ![대체 텍스트](경로)
  for (const img of p.images) {
    const where = `${page.file}:${img.line ?? '?'}`;
    if (!img.alt.trim()) err(where, `이미지 "${img.url}"에 대체 텍스트(alt)가 없습니다`);
    if (isExternal(img.url)) {
      warn(where, `외부 주소 이미지 "${img.url}"는 원본이 바뀌면 사라집니다. 내려받아 _assets/${page.id}/ 에 넣습니다`);
      continue;
    }
    const clean = safeDecode(img.url.split(/[?#]/)[0]);
    if (clean.startsWith('/')) {
      if (!fs.existsSync(path.join(PUBLIC_DIR, clean))) err(where, `이미지 파일이 없습니다: public${clean}`);
      else warn(where, `public/ 아래 이미지(1.0 방식)입니다. 1.1부터는 _assets/${page.id}/ 에 두고 ![[이름|대체 텍스트]]로 씁니다`);
      continue;
    }
    const full = path.resolve(fileDir, clean);
    if (!isAllowedImage(clean)) err(where, `허용되지 않은 이미지 확장자입니다: ${img.url}`);
    if (!fs.existsSync(full)) {
      err(where, `이미지 파일이 없습니다: ${img.url} (${rel(full)})`);
      continue;
    }
    imageUsers.get(rel(full))?.add(page.id);
  }

  // Obsidian 이미지 삽입 ![[이름|대체 텍스트|폭]]
  for (const img of p.imageEmbeds) {
    const where = `${page.file}:${img.line ?? '?'}`;
    const list = imagesByName.get(img.name);
    if (!img.alt) err(where, `이미지 ![[${img.name}]]에 대체 텍스트가 없습니다: ![[${img.name}|그림이 보여 주는 내용]]`);
    if (img.width !== undefined && !(Number.isInteger(img.width) && img.width > 0)) {
      err(where, `이미지 ![[${img.name}|…]]의 폭은 px 숫자로 씁니다 (예: |600)`);
    }
    if (!isAllowedImage(img.name)) err(where, `허용되지 않은 이미지 확장자입니다: ${img.name}`);
    if (!list) {
      err(where, `이미지 "${img.name}"이(가) content/kb 안에 없습니다`);
      continue;
    }
    if (list.length > 1) continue; // 중복 이름은 위에서 오류
    imageUsers.get(list[0])?.add(page.id);
  }
}

for (const [file, users] of imageUsers) {
  if (users.size === 0 && isAllowedImage(file)) warn(file, '어느 페이지도 쓰지 않는 이미지입니다');
}

/* ------------------------------------------------------------------ */
/* 2-2. 마크다운 내부 링크 (명세 1.1 "내부 마크다운 링크")              */
/* ------------------------------------------------------------------ */

const pageByFile = new Map(Object.values(pages).map((pg) => [pg.file, pg]));
const pageByUrl = new Map(Object.values(pages).map((pg) => [pg.url, pg]));
const SITE_PATHS = new Set(['/', '/roadmap']);

for (const p of parsed) {
  const page = pages[p.page.id];
  if (!page || page !== p.page) continue;
  const fileDir = path.dirname(path.join(ROOT, page.file));
  for (const link of p.mdLinks) {
    const where = `${page.file}:${link.line ?? '?'}`;
    const url = link.url.trim();
    if (!url || url.startsWith('#') || isExternal(url)) continue;
    const [pathPart, hash] = url.split('#');
    const clean = safeDecode(pathPart.split('?')[0]);
    if (clean.startsWith('/')) {
      const normalized = clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
      if (normalized === '/kb' || normalized.startsWith('/kb/')) {
        const target = pageByUrl.get(normalized);
        if (!target) err(where, `링크 주소 "${url}"에 해당하는 페이지가 없습니다`);
        else {
          if (hash) checkAnchor(target.id, hash, where);
          if (target.id !== page.id && !page.links.includes(target.id)) page.links.push(target.id);
        }
      } else if (!SITE_PATHS.has(normalized)) {
        warn(where, `알 수 없는 사이트 주소 "${url}"입니다`);
      }
      continue;
    }
    if (/\.mdx?$/i.test(clean)) {
      const target = pageByFile.get(rel(path.resolve(fileDir, clean)));
      if (!target) err(where, `링크한 문서 "${url}"이(가) 없습니다. 되도록 [[id]] 형식을 씁니다`);
      else {
        if (hash) checkAnchor(target.id, hash, where);
        if (target.id !== page.id && !page.links.includes(target.id)) page.links.push(target.id);
      }
    }
  }
}
// 마크다운 링크로 더한 링크의 백링크
for (const page of Object.values(pages)) {
  for (const target of page.links) {
    if (!pages[target].backlinks.includes(page.id)) pages[target].backlinks.push(page.id);
  }
}

/* ------------------------------------------------------------------ */
/* 2-3. 메뉴 설정 meta.json (사용자 결정: 순서는 관리자용 서비스가 적음) */
/* ------------------------------------------------------------------ */

function checkMeta(dir: string) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const metaFile = path.join(dir, 'meta.json');
  const children = entries
    .filter((e) => (e.isDirectory() ? !isIgnoredDir(e.name) : /\.mdx?$/.test(e.name) && !/^index\.mdx?$/.test(e.name)))
    .map((e) => e.name.replace(/\.mdx?$/, ''));
  for (const e of entries) if (e.isDirectory() && !isIgnoredDir(e.name)) checkMeta(path.join(dir, e.name));
  if (!fs.existsSync(metaFile)) return;
  let meta: { pages?: unknown };
  try {
    meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  } catch (e) {
    err(rel(metaFile), `JSON을 읽을 수 없습니다: ${(e as Error).message}`);
    return;
  }
  if (!Array.isArray(meta.pages)) return; // pages가 없으면 모두 이름순 표시
  const listed = new Set<string>();
  let rest = false;
  for (const item of meta.pages) {
    if (typeof item !== 'string') continue;
    if (item === '...' || item === 'z...a') {
      rest = true;
      continue;
    }
    if (item.startsWith('---') || item.startsWith('[') || item.startsWith('!')) continue;
    const name = item.replace(/^\.\.\./, '');
    if (name === 'index') continue;
    if (!children.includes(name)) err(rel(metaFile), `pages의 "${item}"에 해당하는 페이지나 폴더가 없습니다`);
    listed.add(name);
  }
  for (const c of children) {
    if (listed.has(c)) continue;
    if (rest) warn(rel(metaFile), `"${c}"의 메뉴 순서가 pages에 없어 "..." 자리에 이름순으로 붙습니다 (순서를 정하려면 pages에 적습니다)`);
    else err(rel(metaFile), `"${c}"가 pages에 없어 메뉴에 보이지 않습니다. pages에 적거나 끝에 "..."를 둡니다`);
  }
}
if (fs.existsSync(KB_DIR)) checkMeta(KB_DIR);

/* ------------------------------------------------------------------ */
/* 3. 노트북 셀                                                         */
/* ------------------------------------------------------------------ */

const notebookCells: Record<string, NotebookCell> = {};
const notebookCache: Record<string, Record<string, NotebookCell> | null> = {};

function loadNotebook(nbPath: string, where: string) {
  if (notebookCache[nbPath] !== undefined) return notebookCache[nbPath];
  const full = path.join(ROOT, nbPath);
  if (!fs.existsSync(full)) {
    err(where, `노트북 파일이 없습니다: ${nbPath}`);
    notebookCache[nbPath] = null;
    return null;
  }
  try {
    const cells = readNotebookCells(full);
    notebookCache[nbPath] = cells;
    for (const [label, cell] of Object.entries(cells)) notebookCells[`${nbPath}#${label}`] = cell;
    return cells;
  } catch (e) {
    err(where, `노트북을 읽을 수 없습니다: ${(e as Error).message}`);
    notebookCache[nbPath] = null;
    return null;
  }
}

function checkNotebookRef(ref: string, where: string) {
  const [nbPath, label] = ref.split('#');
  const cells = loadNotebook(nbPath, where);
  if (cells && !cells[label]) err(where, `노트북 ${nbPath}에 라벨 "${label}" 셀이 없습니다 (#| label: ${label})`);
}

for (const p of parsed) {
  const nb = p.page.props.notebook as string | undefined;
  if (nb) checkNotebookRef(nb, p.page.file);
  for (const ref of p.notebookRefs) checkNotebookRef(ref.src, `${p.page.file}:${ref.line ?? '?'}`);
}

/* ------------------------------------------------------------------ */
/* 4. 경고 규칙                                                         */
/* ------------------------------------------------------------------ */

for (const page of Object.values(pages)) {
  if (page.type === 'step' && page.status === 'published' && (page.relations.theories ?? []).length === 0) {
    warn(page.file, '공개된 작업 단계에 연결된 이론이 없습니다');
  }
  // 방법·방법군은 로드맵의 슬롯과 폴더로 찾아가므로 고아 페이지를 보지 않습니다.
  if (page.type !== 'hub' && page.type !== 'method' && page.type !== 'family' && page.status === 'published') {
    const incoming =
      page.backlinks.length + Object.values(page.reverse).reduce((n, ids) => n + ids.length, 0);
    if (incoming === 0 && page.type !== 'step' && page.type !== 'guide') {
      warn(page.file, '아무 페이지도 연결하지 않는 고아 페이지입니다');
    }
  }
}

/* ------------------------------------------------------------------ */
/* 5. 로드맵                                                            */
/* ------------------------------------------------------------------ */

/**
 * 로드맵 검사와 화면 데이터. 검사·배치 계산은 공용 부품 @dsl/validate(packages/validate)에 있고,
 * 편집기 웹앱도 같은 코드를 씁니다(로드맵 편집기 정책안 24.2, 구축 5-1). 여기서는 파일을 읽고 결과를 옮겨 적기만 합니다.
 */
function buildRoadmap(): RoadmapView | undefined {
  const where = rel(ROADMAP_FILE);
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(ROADMAP_FILE, 'utf8'));
  } catch (e) {
    err(where, (e as Error).message);
    return undefined;
  }
  const { view, findings } = buildRoadmapView(raw, pages);
  for (const f of findings) (f.level === 'error' ? err : warn)(f.file ?? where, f.message);
  return view;
}

const roadmapView = buildRoadmap();

/* ------------------------------------------------------------------ */
/* 5-1. 로드맵 확장: 어휘·방법·슬롯·레시피                              */
/* ------------------------------------------------------------------ */

/** JSON 파일 읽기. 없으면 undefined, 읽지 못하면 까닭을 알리고 undefined */
function readJsonFile(root: string, file: string, report: (message: string) => void): unknown {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (e) {
    report(`JSON을 읽을 수 없습니다: ${(e as Error).message}`);
    return undefined;
  }
}

function readRoadmapFiles(root: string, report: (file: string, message: string) => void): Omit<ExtensionBase, 'pages'> {
  const roadmap = roadmapSchema.safeParse(readJsonFile(root, 'content/roadmap/crisp-dm.json', () => {}));
  const dir = path.join(root, RECIPES_DIR);
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
  return {
    roadmap: roadmap.success ? roadmap.data : undefined,
    vocab: readJsonFile(root, VOCAB_FILE, (m) => report(VOCAB_FILE, m)),
    recipes: names.flatMap((name) => {
      const file = `${RECIPES_DIR}/${name}`;
      const data = readJsonFile(root, file, (m) => report(file, m));
      return data === undefined ? [] : [{ file, data }];
    }),
  };
}

/** 견줄 기준의 방법·방법군. 기준은 이미 검사를 통과한 것이라 속성만 읽습니다. */
function readBase(root: string): ExtensionBase {
  const pages = walk(path.join(root, 'content/kb/methods')).map((full): ExtensionPage => {
    const file = path.relative(root, full).replace(/\\/g, '/');
    const data = matter(fs.readFileSync(full, 'utf8')).data as Record<string, unknown>;
    return { id: String(data.id ?? ''), type: kindForPath(file), title: String(data.title ?? ''), status: String(data.status ?? ''), file, props: data, formerIds: (data.former_ids as string[]) ?? [] };
  });
  return { ...readRoadmapFiles(root, () => {}), pages: pages.filter((p) => p.type !== 'hub') };
}

/** 검사는 공용 부품 @dsl/validate/extension에 있고 편집기 웹앱도 같은 코드를 씁니다. 알림(notice)은 편집기만 보입니다. */
function buildCatalog() {
  if (!roadmapView) return undefined; // 로드맵 파일의 오류를 먼저 고칩니다.
  const head = readRoadmapFiles(ROOT, err);
  const extensionPages = parsed
    .filter((p) => pages[p.page.id] === p.page)
    .map((p): ExtensionPage => ({ id: p.page.id, type: p.page.type, title: p.page.title, status: p.page.status, file: p.page.file, url: p.page.url, props: p.page.type === 'family' ? { ...p.page.props, theory: p.page.relations.theory?.[0] } : p.page.props, ...p.extension }));
  const { findings, catalog } = checkExtension({ ...head, pages: extensionPages, base: basePath ? readBase(path.resolve(ROOT, basePath)) : undefined });
  for (const f of findings) if (f.level !== 'notice') (f.level === 'error' ? err : warn)(f.file, `[${f.rule}] ${f.message}`);
  return catalog;
}

const catalog = buildCatalog();

/* ------------------------------------------------------------------ */
/* 6. 쓰기와 보고                                                       */
/* ------------------------------------------------------------------ */

const index: KbIndex = {
  generatedAt: new Date().toISOString(),
  pages,
  order: parsed.map((p) => p.page.id).filter((id) => pages[id]),
  tags: tagsData.tags,
  images: imageIndex,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'kb-index.json'), JSON.stringify(index, null, 2));
fs.writeFileSync(path.join(OUT_DIR, 'notebook-cells.json'), JSON.stringify(notebookCells));
if (roadmapView) fs.writeFileSync(path.join(OUT_DIR, 'roadmap-view.json'), JSON.stringify(roadmapView, null, 2));
if (catalog) fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), JSON.stringify(catalog, null, 2));
// 작업자 편집 파일과 실험 시퀀스 파일의 공개 JSON Schema(로드맵 편집기 정책안 24.10의 12). 사이트에서는 /schemas/로 받습니다.
for (const [name, schema] of [
  ['dsl-roadmap-edit', roadmapEditJsonSchema()],
  ['dsl-sequence', sequenceJsonSchema()],
] as const) {
  for (const dir of [path.join(OUT_DIR, 'schemas'), path.join(ROOT, 'public', 'schemas')]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${name}.schema.json`), JSON.stringify(schema, null, 2) + '\n');
  }
}

const counts = Object.values(pages).reduce<Record<string, number>>((acc, p) => {
  acc[p.type] = (acc[p.type] ?? 0) + 1;
  return acc;
}, {});
const byStatus = Object.values(pages).reduce<Record<string, number>>((acc, p) => {
  if (p.type !== 'hub') acc[p.status] = (acc[p.status] ?? 0) + 1;
  return acc;
}, {});

console.log(
  `[kb] 페이지 ${Object.keys(pages).length}개 (${Object.entries(counts)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ')}) · 상태 ${Object.entries(byStatus)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ')} · 노트북 셀 ${Object.keys(notebookCells).length}개`,
);
if (roadmapView) {
  console.log(`[roadmap] v${roadmapView.version} · 노드 ${roadmapView.nodes.length}개 · 엣지 ${roadmapView.edges.length}개`);
}
if (catalog && (catalog.methods.length || catalog.slots.length)) {
  console.log(`[catalog] 방법군 ${catalog.families.length}개 · 방법 ${catalog.methods.length}개(공개 ${catalog.methods.filter((m) => m.status === 'published').length}) · 슬롯 ${catalog.slots.length}개`);
}
for (const w of warnings) console.warn(`  경고  ${fmt(w)}`);
for (const e of errors) console.error(`  오류  ${fmt(e)}`);

// GitHub Actions: Pull Request 화면의 파일 줄 위치에 주석으로 보이게 합니다.
if (process.env.GITHUB_ACTIONS === 'true') {
  const esc = (s: string) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const escProp = (s: string) => esc(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
  const annotate = (kind: 'error' | 'warning', f: Finding) =>
    console.log(`::${kind} file=${escProp(f.file)}${f.line ? `,line=${f.line}` : ''},title=${kind === 'error' ? '콘텐츠 검사 오류' : '콘텐츠 검사 경고'}::${esc(f.message)}`);
  errors.forEach((f) => annotate('error', f));
  warnings.forEach((f) => annotate('warning', f));
}

// 검사 보고서 (관리자용 서비스 화면과 Pull Request 댓글이 이 파일을 읽습니다)
if (reportPath) {
  const report = {
    schema: 1,
    ok: errors.length === 0,
    generatedAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA ?? null,
    summary: {
      pages: Object.keys(pages).length,
      byType: counts,
      byStatus,
      notebookCells: Object.keys(notebookCells).length,
      images: imageUsers.size,
      roadmapVersion: roadmapView?.version ?? null,
      errors: errors.length,
      warnings: warnings.length,
    },
    errors,
    warnings,
  };
  fs.mkdirSync(path.dirname(path.resolve(ROOT, reportPath)), { recursive: true });
  fs.writeFileSync(path.resolve(ROOT, reportPath), JSON.stringify(report, null, 2));
}

if (errors.length) {
  console.error(`\n[kb] 오류 ${errors.length}개로 빌드를 멈춥니다.`);
  process.exit(1);
}
console.log(`[kb] 검증 통과 (경고 ${warnings.length}개)`);
