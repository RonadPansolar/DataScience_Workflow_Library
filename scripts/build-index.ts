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
 *   6. 이미지·마크다운 링크·메뉴(meta.json)를 검사 (콘텐츠 입력 명세 1.1)
 * 오류가 하나라도 있으면 종료 코드 1로 끝나서 빌드가 멈춥니다.
 *
 * 옵션
 *   --report <파일>  검사 결과를 JSON으로 저장 (GitHub Actions·관리자용 서비스가 읽음)
 *   GitHub Actions 안에서는 오류·경고를 파일 줄 위치 주석(::error file=…)으로도 출력합니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import {
  kindForPath,
  schemaForPath,
  PHASE_INFO,
  PHASES,
  TYPE_FOLDER,
  type KbType,
  type Phase,
} from '../lib/kb-schema';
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
  normalizeAnchor,
  isAllowedImage,
  isImageName,
  type ImageEmbed,
  type MarkdownLink,
} from '../lib/mdx-parse';
import { readNotebookCells, type NotebookCell } from '../lib/notebook';
import {
  roadmapSchema,
  LAYOUT,
  GRID as GRID_SIZE,
  type RoadmapFile,
  type RoadmapFileNode,
  type RoadmapView,
  type ViewEdge,
  type ViewNode,
  type ViewTaskNode,
  type Side,
} from '../lib/roadmap-schema';
import type { IndexPage, KbIndex } from '../lib/kb-index';
import { visit } from 'unist-util-visit';
import { imageSize } from 'image-size';

const ROOT = process.cwd();
const KB_DIR = path.join(ROOT, 'content/kb');
const OUT_DIR = path.join(ROOT, '.generated');
const ROADMAP_FILE = path.join(ROOT, 'content/roadmap/crisp-dm.json');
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
const reportPath = argv.includes('--report') ? argv[argv.indexOf('--report') + 1] : undefined;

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
  if (page.type !== 'hub' && page.status === 'published') {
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

function buildRoadmap(): RoadmapView | undefined {
  const where = rel(ROADMAP_FILE);
  let roadmap: RoadmapFile;
  try {
    roadmap = roadmapSchema.parse(JSON.parse(fs.readFileSync(ROADMAP_FILE, 'utf8')));
  } catch (e) {
    const issues = (e as { issues?: { path: (string | number)[]; message: string }[] }).issues;
    if (issues) for (const i of issues) err(where, `${i.path.join('.')} — ${i.message}`);
    else err(where, (e as Error).message);
    return undefined;
  }

  const nodeById = new Map<string, RoadmapFileNode>();
  for (const n of roadmap.nodes) {
    if (nodeById.has(n.id)) err(where, `노드 ID "${n.id}"가 두 번 있습니다`);
    nodeById.set(n.id, n);
  }
  const edgeIds = new Set<string>();
  for (const e of roadmap.edges) {
    if (edgeIds.has(e.id)) err(where, `엣지 ID "${e.id}"가 두 번 있습니다`);
    edgeIds.add(e.id);
    if (!nodeById.has(e.from)) err(where, `엣지 "${e.id}"의 from "${e.from}" 노드가 없습니다`);
    if (!nodeById.has(e.to)) err(where, `엣지 "${e.id}"의 to "${e.to}" 노드가 없습니다`);
  }

  // 단계 노드
  const phaseNodes = roadmap.nodes.filter((n) => n.type === 'phase');
  const phaseIdOf = new Map<Phase, string>();
  for (const n of phaseNodes) {
    if (n.type !== 'phase') continue;
    if (phaseIdOf.has(n.phase)) err(where, `단계 "${n.phase}"의 phase 노드가 두 개입니다`);
    phaseIdOf.set(n.phase, n.id);
  }
  for (const ph of PHASES) if (!phaseIdOf.has(ph)) err(where, `단계 "${ph}"의 phase 노드가 없습니다`);

  // 작업 노드 ↔ 작업 단계 페이지 (정책: 상호 검증)
  const stepPages = Object.values(pages).filter((p) => p.type === 'step');
  const taskNodes = roadmap.nodes.filter((n) => n.type === 'task');
  for (const t of taskNodes) {
    if (t.type !== 'task') continue;
    const page = pages[t.id];
    if (!page || page.type !== 'step') {
      err(where, `작업 노드 "${t.id}"에 해당하는 작업 단계 페이지가 없습니다`);
      continue;
    }
    const parent = nodeById.get(t.parent);
    if (!parent || parent.type !== 'phase') {
      err(where, `작업 노드 "${t.id}"의 parent "${t.parent}"가 phase 노드가 아닙니다`);
      continue;
    }
    if (parent.phase !== page.props.phase) {
      err(where, `작업 노드 "${t.id}"는 ${parent.phase} 단계에 있지만 페이지의 phase는 ${String(page.props.phase)}입니다`);
    }
  }
  for (const page of stepPages) {
    const count = taskNodes.filter((t) => t.id === page.id).length;
    if (count === 0) err(page.file, '로드맵에 이 작업 단계 노드가 없습니다');
  }
  // 같은 단계 안 order 중복
  for (const ph of PHASES) {
    const orders = stepPages.filter((p) => p.props.phase === ph).map((p) => p.props.order as number);
    const dup = orders.filter((o, i) => orders.indexOf(o) !== i);
    if (dup.length) err(where, `단계 "${ph}" 안에서 order ${[...new Set(dup)].join(', ')}가 겹칩니다`);
  }

  // 좌표 계산 (정책: 격자 규칙). JSON에 좌표가 있으면 그것을 우선합니다.
  const L = LAYOUT;
  const pos = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const n of phaseNodes) {
    if (n.type !== 'phase') continue;
    const i = PHASES.indexOf(n.phase);
    pos.set(n.id, {
      x: n.x ?? i * (L.phaseWidth + L.phaseGap),
      y: n.y ?? 0,
      width: n.width ?? L.phaseWidth,
      height: n.height ?? L.phaseHeight,
    });
  }
  const maxOrder: Record<string, number> = {};
  for (const n of roadmap.nodes) {
    if (n.type !== 'task') continue;
    const order = (pages[n.id]?.props.order as number | undefined) ?? 1;
    maxOrder[n.parent] = Math.max(maxOrder[n.parent] ?? 0, order);
    pos.set(n.id, {
      x: n.x ?? L.taskInsetX,
      y: n.y ?? L.taskTop + (order - 1) * L.taskStep,
      width: L.taskWidth,
      height: L.taskHeight,
    });
  }
  const decisionsSeen: Record<string, number> = {};
  for (const n of roadmap.nodes) {
    if (n.type !== 'decision') continue;
    const slot = (maxOrder[n.parent] ?? 0) + (decisionsSeen[n.parent] ?? 0);
    decisionsSeen[n.parent] = (decisionsSeen[n.parent] ?? 0) + 1;
    pos.set(n.id, {
      x: n.x ?? L.taskInsetX,
      y: n.y ?? L.taskTop + slot * L.taskStep,
      width: L.taskWidth,
      height: L.taskHeight,
    });
  }
  // 단계 상자 높이 자동 조정 (명세 1.1): 가장 아래 자식 노드 + 여백 20. 모든 단계 상자를 같은 높이로 맞춥니다.
  // JSON에 height가 적혀 있어도 필요한 높이보다 작으면 필요한 높이를 씁니다.
  const bottomPad = L.phaseHeight - (L.taskTop + 4 * L.taskStep + L.taskHeight); // 기본 5칸일 때 640이 되도록 (20)
  let uniformHeight: number = L.phaseHeight;
  for (const n of phaseNodes) {
    if (n.type !== 'phase') continue;
    const kids = roadmap.nodes.filter((c) => (c.type === 'task' || c.type === 'decision') && c.parent === n.id);
    const lowest = Math.max(0, ...kids.map((c) => {
      const r = pos.get(c.id);
      return r ? r.y + r.height : 0;
    }));
    const needed = Math.ceil((lowest + bottomPad) / GRID_SIZE) * GRID_SIZE;
    uniformHeight = Math.max(uniformHeight, needed);
  }
  for (const n of phaseNodes) {
    if (n.type !== 'phase') continue;
    const r = pos.get(n.id)!;
    r.height = Math.max(n.height ?? 0, uniformHeight);
  }

  const deployPhase = pos.get(phaseIdOf.get('de') ?? '');
  let dk = 0;
  for (const n of roadmap.nodes) {
    if (n.type !== 'deliverable') continue;
    pos.set(n.id, {
      x: n.x ?? (deployPhase?.x ?? 0) + dk * (L.deliverableWidth + L.deliverableGap),
      y: n.y ?? (deployPhase?.y ?? 0) + (deployPhase?.height ?? 0) + L.deliverableTop,
      width: L.deliverableWidth,
      height: L.deliverableHeight,
    });
    dk++;
  }

  // 겹침과 단계 상자 밖 검사
  const children = new Map<string, string[]>();
  for (const n of roadmap.nodes) {
    if (n.type === 'task' || n.type === 'decision') {
      (children.get(n.parent) ?? children.set(n.parent, []).get(n.parent)!).push(n.id);
    }
  }
  for (const [parentId, kids] of children) {
    const parent = pos.get(parentId);
    if (!parent) continue;
    for (const id of kids) {
      const r = pos.get(id)!;
      if (r.x < 0 || r.y < 48 || r.x + r.width > parent.width || r.y + r.height > parent.height) {
        err(where, `노드 "${id}"가 단계 상자 "${parentId}" 밖으로 나갑니다`);
      }
    }
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = pos.get(kids[i])!;
        const b = pos.get(kids[j])!;
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        if (overlap) err(where, `노드 "${kids[i]}"와 "${kids[j]}"가 겹칩니다`);
      }
    }
  }

  // sequence 엣지만으로 순환이 생기면 안 됨
  const seqAdj = new Map<string, string[]>();
  for (const e of roadmap.edges) {
    if (e.type === 'sequence') (seqAdj.get(e.from) ?? seqAdj.set(e.from, []).get(e.from)!).push(e.to);
  }
  const state = new Map<string, 0 | 1 | 2>();
  const dfs = (id: string): boolean => {
    state.set(id, 1);
    for (const next of seqAdj.get(id) ?? []) {
      const s = state.get(next);
      if (s === 1) return true;
      if (s === undefined && dfs(next)) return true;
    }
    state.set(id, 2);
    return false;
  };
  for (const id of seqAdj.keys()) {
    if (!state.has(id) && dfs(id)) {
      err(where, 'sequence 엣지만으로 순환이 생깁니다 (되돌아가기는 feedback으로 표현합니다)');
      break;
    }
  }

  // 판단 노드: 라벨 붙은 branch 2개 이상
  for (const n of roadmap.nodes) {
    if (n.type !== 'decision') continue;
    const out = roadmap.edges.filter((e) => e.from === n.id && e.type === 'branch' && e.label);
    if (out.length < 2) err(where, `판단 노드 "${n.id}"에서 라벨 붙은 branch 엣지가 2개 이상 나가야 합니다`);
  }

  // 도달 가능성 (경고): 첫 단계에서 sequence·branch로 닿지 않는 작업
  const firstTaskOf = new Map<string, string>();
  for (const [parentId, kids] of children) {
    const sorted = kids
      .filter((id) => nodeById.get(id)?.type === 'task')
      .sort((a, b) => (pos.get(a)!.y - pos.get(b)!.y));
    if (sorted[0]) firstTaskOf.set(parentId, sorted[0]);
  }
  const forward = new Map<string, string[]>();
  for (const e of roadmap.edges) {
    if (e.type === 'feedback') continue;
    (forward.get(e.from) ?? forward.set(e.from, []).get(e.from)!).push(e.to);
  }
  const startPhase = phaseIdOf.get('bu');
  const reached = new Set<string>();
  const queue = startPhase ? [startPhase] : [];
  while (queue.length) {
    const id = queue.shift()!;
    if (reached.has(id)) continue;
    reached.add(id);
    const first = firstTaskOf.get(id);
    if (first) queue.push(first);
    for (const next of forward.get(id) ?? []) queue.push(next);
  }
  for (const t of taskNodes) {
    if (!reached.has(t.id)) warn(where, `작업 "${t.id}"는 첫 단계에서 진행 흐름으로 닿지 않습니다`);
  }

  // 손잡이(handle)와 경로 계산
  const columnOf = (id: string) => {
    const n = nodeById.get(id);
    if (!n) return 0;
    const phaseNodeId = n.type === 'phase' ? n.id : n.type === 'deliverable' ? phaseIdOf.get('de')! : n.parent;
    const ph = nodeById.get(phaseNodeId);
    return ph && ph.type === 'phase' ? PHASES.indexOf(ph.phase) : 0;
  };
  const feedbackByTarget = new Map<string, typeof roadmap.edges>();
  for (const e of roadmap.edges) {
    if (e.type === 'feedback') (feedbackByTarget.get(e.to) ?? feedbackByTarget.set(e.to, []).get(e.to)!).push(e);
  }
  const feedbackSlot = new Map<string, number>();
  const feedbackInCount = new Map<string, number>();
  for (const [target, list] of feedbackByTarget) {
    // 가장 먼 곳에서 오는 선이 가장 왼쪽 손잡이로 (선끼리 교차하지 않게)
    const sorted = [...list].sort(
      (a, b) => Math.abs(columnOf(b.from) - columnOf(target)) - Math.abs(columnOf(a.from) - columnOf(target)),
    );
    sorted.forEach((e, i) => feedbackSlot.set(e.id, i));
    feedbackInCount.set(target, sorted.length);
  }

  const defaultSides = (e: (typeof roadmap.edges)[number]): [Side, Side] => {
    const a = nodeById.get(e.from);
    const b = nodeById.get(e.to);
    if (e.type === 'feedback') return ['top', 'top'];
    if (a?.type === 'phase' && b?.type === 'phase') return ['right', 'left'];
    if (a?.type === 'phase' && b?.type === 'deliverable') return ['bottom', 'top'];
    if (e.type === 'branch') return [e.label?.startsWith('예') ? 'right' : 'left', b?.type === 'phase' ? 'left' : 'left'];
    return ['bottom', 'top'];
  };

  const viewEdges: ViewEdge[] = roadmap.edges.map((e) => {
    const [ds, dt] = defaultSides(e);
    const fromSide = e.fromSide ?? ds;
    const toSide = e.toSide ?? dt;
    let targetHandle = `${toSide}-in`;
    let offset: number | undefined;
    if (e.type === 'feedback') {
      targetHandle = `top-in-${feedbackSlot.get(e.id) ?? 0}`;
      offset = 30 * Math.max(1, Math.abs(columnOf(e.from) - columnOf(e.to)));
    } else if (e.type === 'branch') {
      offset = fromSide === 'left' ? 10 : 30;
    }
    return {
      id: e.id,
      type: e.type,
      source: e.from,
      target: e.to,
      sourceHandle: `${fromSide}-out`,
      targetHandle,
      label: e.label,
      offset,
    };
  });

  // 노드 정보 합치기 (지식 베이스 속성)
  const link = (id: string) => ({ id, title: pages[id]?.title ?? id, url: pages[id]?.url ?? '#' });
  const viewNodes: ViewNode[] = [];
  const ordered = [
    ...roadmap.nodes.filter((n) => n.type === 'phase'),
    ...roadmap.nodes.filter((n) => n.type === 'task' || n.type === 'decision'),
    ...roadmap.nodes.filter((n) => n.type === 'deliverable'),
  ];
  for (const n of ordered) {
    const p = pos.get(n.id);
    if (!p) continue;
    if (n.type === 'phase') {
      const info = PHASE_INFO[n.phase];
      const hub = Object.values(pages).find((pg) => pg.type === 'hub' && pg.id === n.id);
      viewNodes.push({
        type: 'phase',
        id: n.id,
        ...p,
        phase: n.phase,
        title: n.title,
        en: info.en,
        color: info.color,
        description: n.description ?? hub?.description ?? info.summary,
        url: hub?.url ?? `/kb/${TYPE_FOLDER.step}/${info.folder}`,
        taskIds: (children.get(n.id) ?? []).filter((id) => nodeById.get(id)?.type === 'task'),
        feedbackInHandles: Math.max(1, feedbackInCount.get(n.id) ?? 0),
      });
    } else if (n.type === 'task') {
      const page = pages[n.id];
      const parent = nodeById.get(n.parent);
      if (!page || !parent || parent.type !== 'phase') continue;
      const errorIds = page.reverse['error.steps'] ?? [];
      const node: ViewTaskNode = {
        type: 'task',
        id: n.id,
        ...p,
        parent: n.parent,
        phase: parent.phase,
        color: PHASE_INFO[parent.phase].color,
        order: page.props.order as number,
        title: page.title,
        description: page.description,
        url: page.url,
        crispTask: page.props.crisp_task as string,
        outputs: page.props.outputs as string[],
        level: page.level,
        status: page.status,
        optional: n.optional ?? false,
        theories: (page.relations.theories ?? []).map(link),
        code: (page.relations.code ?? []).map(link),
        errorsTotal: errorIds.length,
        errorsOpen: errorIds.filter((id) => pages[id]?.props.resolved === false).length,
        aliases: page.aliases,
      };
      viewNodes.push(node);
    } else if (n.type === 'decision') {
      const parent = nodeById.get(n.parent);
      if (!parent || parent.type !== 'phase') continue;
      viewNodes.push({
        type: 'decision',
        id: n.id,
        ...p,
        parent: n.parent,
        phase: parent.phase,
        color: PHASE_INFO[parent.phase].color,
        title: n.title,
        description: n.description,
      });
    } else {
      viewNodes.push({ type: 'deliverable', id: n.id, ...p, title: n.title, description: n.description });
    }
  }

  return {
    id: roadmap.id,
    title: roadmap.title,
    version: roadmap.version,
    grid: roadmap.grid,
    nodes: viewNodes,
    edges: viewEdges,
    taskCount: taskNodes.length,
  };
}

const roadmapView = buildRoadmap();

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
