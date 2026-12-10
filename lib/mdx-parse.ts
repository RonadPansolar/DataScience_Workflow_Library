/**
 * MDX 본문 분석 도구 (빌드 스크립트와 remark 플러그인이 함께 씁니다)
 *
 * - [[id]], [[id|별칭]], [[id#앵커]] : 본문 링크
 * - ![[id#블록]]                       : 삽입 인용 (문단에 이것만 있을 때)
 * - <Block id="...">…</Block>          : 인용 가능한 블록
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMdx from 'remark-mdx';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkFrontmatter from 'remark-frontmatter';
import { visit } from 'unist-util-visit';
import GithubSlugger from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import type { Root, RootContent, Paragraph, Text } from 'mdast';

export const WIKI_PATTERN = /(!?)\[\[([^\[\]\n]+?)\]\]/g;
export const EMBED_ONLY_PATTERN = /^!\[\[([^\[\]\n]+?)\]\]$/;

export interface WikiRef {
  id: string;
  anchor?: string;
  alias?: string;
  embed: boolean;
  line?: number;
}

/** "id#anchor|alias" → 구성 요소 */
export function parseWikiTarget(raw: string): Omit<WikiRef, 'embed'> {
  const [targetPart, ...aliasParts] = raw.split('|');
  const alias = aliasParts.join('|').trim() || undefined;
  const [idPart, ...anchorParts] = targetPart.split('#');
  const anchor = anchorParts.join('#').trim() || undefined;
  return { id: idPart.trim(), anchor, alias };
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

/** 본문(코드 블록 제외)의 위키링크와 삽입 인용을 찾습니다. */
export function findWikiRefs(tree: Root): WikiRef[] {
  const refs: WikiRef[] = [];
  visit(tree, 'text', (node: Text) => {
    for (const m of node.value.matchAll(WIKI_PATTERN)) {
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
      if (/!\[\[[^\[\]\n]+?\]\]/.test(t.value)) lines.push(t.position?.start.line ?? 0);
    });
  });
  return lines;
}

/** 문단 전체가 ![[...]] 하나뿐이면 그 대상 문자열을 돌려줍니다. */
export function embedTargetOfParagraph(node: Paragraph): string | undefined {
  if (node.children.length !== 1 || node.children[0].type !== 'text') return undefined;
  const m = node.children[0].value.trim().match(EMBED_ONLY_PATTERN);
  return m ? m[1] : undefined;
}
