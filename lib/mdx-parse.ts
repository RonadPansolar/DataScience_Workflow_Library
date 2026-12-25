/**
 * MDX 본문 분석 도구 (빌드 스크립트와 remark 플러그인이 함께 씁니다)
 *
 * - [[id]], [[id|별칭]], [[id#앵커]] : 본문 링크 (앵커: 블록 id, ^블록 id, 제목 글자, 제목 슬러그)
 * - ![[id#블록]]                       : 삽입 인용 (문단에 이것만 있을 때)
 * - ![[이름.확장자|대체 텍스트|폭]]    : 이미지 (콘텐츠 입력 명세 1.1)
 * - <Block id="...">…</Block>          : 인용 가능한 블록
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMdx from 'remark-mdx';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkFrontmatter from 'remark-frontmatter';
import { visit } from 'unist-util-visit';
import GithubSlugger, { slug as slugOf } from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import type { Root, RootContent, Paragraph, Text, Link } from 'mdast';

export const WIKI_PATTERN = /(!?)\[\[([^\[\]\n]+?)\]\]/g;
export const EMBED_ONLY_PATTERN = /^!\[\[([^\[\]\n]+?)\]\]$/;

export interface WikiRef {
  id: string;
  anchor?: string;
  alias?: string;
  embed: boolean;
  line?: number;
}

/** "id#anchor|alias" → 구성 요소. Obsidian의 [[id#제목#하위 제목]]은 마지막 제목을 씁니다. */
export function parseWikiTarget(raw: string): Omit<WikiRef, 'embed'> {
  const [targetPart, ...aliasParts] = raw.split('|');
  const alias = aliasParts.join('|').trim() || undefined;
  const [idPart, ...anchorParts] = targetPart.split('#');
  const anchor = anchorParts.map((a) => a.trim()).filter(Boolean).at(-1);
  return { id: idPart.trim(), anchor, alias };
}

/* ------------------------------------------------------------------ */
/* 앵커 (콘텐츠 입력 명세 1.1 "링크 앵커")                               */
/* ------------------------------------------------------------------ */

/**
 * [[id#앵커]]의 앵커를 사이트 주소의 조각(#…)으로 바꿉니다.
 *   #summary      → summary   (<Block id="summary">)
 *   #^summary     → summary   (Obsidian 블록 참조 형식)
 *   #방법 비교    → 방법-비교 (제목 글자 → github-slugger 슬러그, Fumadocs와 같은 방식)
 *   #방법-비교    → 방법-비교 (이미 슬러그)
 */
export function normalizeAnchor(anchor: string, blocks: Record<string, unknown> = {}): { kind: 'block' | 'heading'; value: string } {
  const raw = anchor.trim();
  if (raw.startsWith('^')) return { kind: 'block', value: raw.slice(1) };
  if (Object.prototype.hasOwnProperty.call(blocks, raw)) return { kind: 'block', value: raw };
  return { kind: 'heading', value: slugOf(raw) };
}

/* ------------------------------------------------------------------ */
/* 이미지 삽입 ![[이름.확장자|대체 텍스트|폭]]                           */
/* ------------------------------------------------------------------ */

/** 허용되는 이미지 확장자 (필수 규칙) */
export const ALLOWED_IMAGE_EXT = ['.webp', '.png', '.jpg', '.jpeg', '.gif', '.svg'] as const;
/** 이미지처럼 보이는 확장자 (허용되지 않는 것도 이미지로 보고 "확장자" 오류를 냄) */
export const IMAGE_LIKE_PATTERN = /\.(webp|png|jpe?g|gif|svg|bmp|tiff?|heic|heif|avif|ico)$/i;

export function isImageName(name: string) {
  return IMAGE_LIKE_PATTERN.test(name.trim());
}

export function isAllowedImage(name: string) {
  const lower = name.trim().toLowerCase();
  return ALLOWED_IMAGE_EXT.some((ext) => lower.endsWith(ext));
}

export interface ImageEmbed {
  name: string;
  alt: string;
  /** px. 잘못된 값이면 NaN */
  width?: number;
  line?: number;
}

/**
 * "이름.png|대체 텍스트|600" → { name, alt, width }
 * Obsidian 형식 "이름.png|600", "이름.png|600x300"(폭만)도 받습니다(이때 대체 텍스트는 비어 있음).
 */
export function parseImageEmbed(raw: string): Omit<ImageEmbed, 'line'> {
  const [namePart, ...rest] = raw.split('|');
  const name = namePart.trim();
  const sizePattern = /^\s*(\d+)(?:\s*x\s*\d+)?\s*$/;
  let alt = '';
  let widthText: string | undefined;
  if (rest.length === 1) {
    if (sizePattern.test(rest[0])) widthText = rest[0];
    else alt = rest[0];
  } else if (rest.length >= 2) {
    widthText = rest[rest.length - 1];
    alt = rest.slice(0, -1).join('|');
  }
  let width: number | undefined;
  if (widthText !== undefined) {
    const m = widthText.match(sizePattern);
    width = m ? Number(m[1]) : Number.NaN;
    if (width === 0) width = Number.NaN;
  }
  return { name, alt: alt.trim(), width };
}

/** 위키 문법 대상이 이미지인가 (![[이름.png…]]) */
export function isImageTarget(raw: string) {
  return isImageName(raw.split('|')[0].split('#')[0]);
}

/** 본문의 ![[이미지]] 목록 (문단 안 어디에 있어도 됨) */
export function findImageEmbeds(tree: Root): ImageEmbed[] {
  const out: ImageEmbed[] = [];
  visit(tree, 'text', (node: Text) => {
    for (const m of node.value.matchAll(WIKI_PATTERN)) {
      if (m[1] !== '!' || !isImageTarget(m[2])) continue;
      out.push({ ...parseImageEmbed(m[2]), line: node.position?.start.line });
    }
  });
  return out;
}

const processor = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ['yaml'])
  .use(remarkMdx)
  .use(remarkGfm)
  .use(remarkMath);

export function parseMdx(source: string): Root {
  return processor.parse(source) as Root;
}

/** 본문(코드 블록 제외)의 위키링크와 삽입 인용을 찾습니다. 이미지 삽입 ![[그림.png]]은 빼고 findImageEmbeds가 찾습니다. */
export function findWikiRefs(tree: Root): WikiRef[] {
  const refs: WikiRef[] = [];
  visit(tree, 'text', (node: Text) => {
    for (const m of node.value.matchAll(WIKI_PATTERN)) {
      if (m[1] === '!' && isImageTarget(m[2])) continue;
      const target = parseWikiTarget(m[2]);
      refs.push({ ...target, embed: m[1] === '!', line: node.position?.start.line });
    }
  });
  return refs;
}

export interface BlockInfo {
  id: string;
  lines: number;
}

function getAttr(node: { attributes?: unknown[] }, name: string): string | undefined {
  for (const attr of (node.attributes ?? []) as { type: string; name?: string; value?: unknown }[]) {
    if (attr.type === 'mdxJsxAttribute' && attr.name === name && typeof attr.value === 'string') {
      return attr.value;
    }
  }
  return undefined;
}

/** <Block id="..."> 목록과 각 블록의 줄 수 */
export function findBlocks(tree: Root): BlockInfo[] {
  const blocks: BlockInfo[] = [];
  visit(tree, (node) => {
    if (
      (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
      (node as { name?: string }).name === 'Block'
    ) {
      const blockId = getAttr(node as never, 'id');
      if (!blockId) return;
      const start = node.position?.start.line ?? 0;
      const end = node.position?.end.line ?? 0;
      blocks.push({ id: blockId, lines: Math.max(0, end - start - 1) });
    }
  });
  return blocks;
}

/** <Block id="..."> 노드의 자식들을 돌려줍니다. 없으면 undefined. */
export function extractBlockChildren(tree: Root, blockId: string): RootContent[] | undefined {
  let found: RootContent[] | undefined;
  visit(tree, (node) => {
    if (found) return false;
    if (
      (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
      (node as { name?: string }).name === 'Block' &&
      getAttr(node as never, 'id') === blockId
    ) {
      found = structuredClone((node as unknown as { children: RootContent[] }).children);
      return false;
    }
  });
  return found;
}

/** 헤딩 슬러그 목록 (github-slugger, Fumadocs와 같은 방식) */
export function findHeadingSlugs(tree: Root): string[] {
  const slugger = new GithubSlugger();
  const slugs: string[] = [];
  visit(tree, 'heading', (node) => {
    slugs.push(slugger.slug(toString(node)));
  });
  return slugs;
}

/** 방법 페이지의 공개 기준(로드맵 편집기 정책안 8.6)에 쓰는 것: 절마다 글이 있는지, 블록 글자, 노트북 셀 수, 목록 뷰 */
export function findMethodBody(tree: Root) {
  const sections: { title: string; empty: boolean }[] = [];
  let notebookCells = 0;
  let collectionView = false;
  visit(tree, (node) => {
    const name = (node as { name?: string }).name;
    if (name === 'NotebookCell') notebookCells += 1;
    if (name === 'CollectionView') collectionView = true;
  });
  for (const node of tree.children) {
    if (node.type === 'heading' && node.depth === 2) sections.push({ title: toString(node).trim(), empty: true });
    else if (sections.length && node.type !== 'mdxFlowExpression' && hasContent(node)) sections[sections.length - 1].empty = false;
  }
  const interpretText = toString({ type: 'root', children: extractBlockChildren(tree, 'interpret') ?? [] } as Root);
  return { sections, blocks: findBlocks(tree).map((b) => b.id), interpretText, notebookCells, collectionView };
}

/** 글자나 그림, 노트북 셀이 있는 절인가 (빈 Block, 빈 표는 내용이 아님) */
function hasContent(node: RootContent): boolean {
  if (toString(node).trim()) return true;
  let found = false;
  visit(node, (n) => {
    if (n.type === 'image' || n.type === 'code' || (n as { name?: string }).name === 'NotebookCell') found = true;
  });
  return found;
}

export interface ImageRef {
  url: string;
  alt: string;
  line?: number;
}

export function findImages(tree: Root): ImageRef[] {
  const images: ImageRef[] = [];
  visit(tree, 'image', (node) => {
    images.push({ url: node.url, alt: node.alt ?? '', line: node.position?.start.line });
  });
  return images;
}

/** 문단에 다른 내용과 섞여 있는 ![[...]] (삽입 인용은 단독 문단이어야 함) */
export function findInlineEmbeds(tree: Root): number[] {
  const lines: number[] = [];
  visit(tree, 'paragraph', (node: Paragraph) => {
    if (embedTargetOfParagraph(node)) return;
    visit(node, 'text', (t: Text) => {
      for (const m of t.value.matchAll(WIKI_PATTERN)) {
        if (m[1] === '!' && !isImageTarget(m[2])) {
          lines.push(t.position?.start.line ?? 0);
          break;
        }
      }
    });
  });
  return lines;
}

/** 문단 전체가 ![[...]] 하나뿐이면 그 대상 문자열을 돌려줍니다. 이미지 삽입은 제외합니다. */
export function embedTargetOfParagraph(node: Paragraph): string | undefined {
  if (node.children.length !== 1 || node.children[0].type !== 'text') return undefined;
  const m = node.children[0].value.trim().match(EMBED_ONLY_PATTERN);
  return m && !isImageTarget(m[1]) ? m[1] : undefined;
}

/* ------------------------------------------------------------------ */
/* 마크다운 링크와 그 밖의 검사 대상                                     */
/* ------------------------------------------------------------------ */

export interface MarkdownLink {
  url: string;
  line?: number;
}

/** 표준 마크다운 링크 [글자](주소). 위키링크는 이 단계에서는 글자이므로 섞이지 않습니다. */
export function findMarkdownLinks(tree: Root): MarkdownLink[] {
  const out: MarkdownLink[] = [];
  visit(tree, 'link', (node: Link) => {
    out.push({ url: node.url, line: node.position?.start.line });
  });
  return out;
}

/** 이미지 문법처럼 보이지만 이미지로 읽히지 않은 글자. 예: 경로에 공백이 든 ![설명](./a b.png) */
export function findBrokenImageText(tree: Root): { text: string; line?: number }[] {
  const out: { text: string; line?: number }[] = [];
  visit(tree, 'text', (node: Text) => {
    for (const m of node.value.matchAll(/!\[[^\]\n]*\]\([^)\n]*\)/g)) {
      out.push({ text: m[0], line: node.position?.start.line });
    }
  });
  return out;
}

/** 문단 끝의 Obsidian 블록 표시 "^abc123" (라이브러리는 블록으로 인정하지 않음, 보류) */
export function findCaretBlockMarkers(tree: Root): { id: string; line?: number }[] {
  const out: { id: string; line?: number }[] = [];
  visit(tree, 'paragraph', (node: Paragraph) => {
    const last = node.children.at(-1);
    if (last?.type !== 'text') return;
    const m = last.value.match(/(?:^|\s)\^([A-Za-z0-9-]+)\s*$/);
    if (m) out.push({ id: m[1], line: last.position?.end.line });
  });
  return out;
}
