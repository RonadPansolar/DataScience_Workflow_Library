/**
 * remark 플러그인: 위키링크와 삽입 인용 (정책: 인용·관계·백링크 정책)
 *
 *   [[id]] [[id|별칭]] [[id#앵커]]  →  페이지 링크 (마우스를 올리면 설명 미리보기)
 *   ![[id#블록]] (단독 문단)        →  원본 페이지의 <Block id="블록"> 내용을 <Embed>로 삽입
 *
 * - 삽입은 깊이 1단계만: 삽입된 내용 안의 ![[...]]는 링크로 바뀝니다(순환 방지).
 * - ID → 주소 정보는 빌드 스크립트가 만든 .generated/kb-index.json에서 읽습니다.
 * - 공개 플러그인(@flowershow/remark-wiki-link 등)은 ID 기반 주소 해석과
 *   블록 삽입을 지원하지 않아, 같은 문법을 직접 구현했습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { visit, SKIP } from 'unist-util-visit';
import type { Root, RootContent, Paragraph, Text, Link, PhrasingContent, Parent } from 'mdast';
import type { VFile } from 'vfile';
import {
  parseMdx,
  extractBlockChildren,
  embedTargetOfParagraph,
  parseWikiTarget,
  WIKI_PATTERN,
} from '../lib/mdx-parse';

interface MiniPage {
  id: string;
  type: string;
  title: string;
  url: string;
  file: string;
}

const INDEX_FILE = path.join(process.cwd(), '.generated/kb-index.json');
let indexCache: { mtime: number; pages: Record<string, MiniPage> } | undefined;
const treeCache = new Map<string, { mtime: number; tree: Root }>();

function loadPages(): Record<string, MiniPage> {
  if (!fs.existsSync(INDEX_FILE)) {
    throw new Error('[remark-wiki] .generated/kb-index.json이 없습니다. "pnpm index"를 먼저 실행하세요.');
  }
  const mtime = fs.statSync(INDEX_FILE).mtimeMs;
  if (!indexCache || indexCache.mtime !== mtime) {
    const data = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8')) as { pages: Record<string, MiniPage> };
    indexCache = { mtime, pages: data.pages };
  }
  return indexCache.pages;
}

function loadTree(file: string): Root {
  const full = path.join(process.cwd(), file);
  const mtime = fs.statSync(full).mtimeMs;
  const cached = treeCache.get(full);
  if (cached && cached.mtime === mtime) return cached.tree;
  const tree = parseMdx(fs.readFileSync(full, 'utf8'));
  treeCache.set(full, { mtime, tree });
  return tree;
}

function where(file: VFile | undefined) {
  return file?.path ? path.relative(process.cwd(), file.path) : '(알 수 없는 파일)';
}

function linkNode(page: MiniPage, anchor: string | undefined, label: string): Link {
  return {
    type: 'link',
    url: anchor ? `${page.url}#${anchor}` : page.url,
    children: [{ type: 'text', value: label }],
    data: { hProperties: { className: ['wikilink'], 'data-kb-id': page.id } },
  };
}

/** text 노드 안의 [[...]]를 링크로 바꿉니다. */
function linkify(tree: Root | Parent, pages: Record<string, MiniPage>, file?: VFile) {
  visit(tree, 'text', (node: Text, index, parent) => {
    if (!parent || index === undefined || parent.type === 'link') return;
    if (!node.value.includes('[[')) return;
    const parts: PhrasingContent[] = [];
    let last = 0;
    for (const m of node.value.matchAll(WIKI_PATTERN)) {
      const start = m.index ?? 0;
      if (start > last) parts.push({ type: 'text', value: node.value.slice(last, start) });
      const { id, anchor, alias } = parseWikiTarget(m[2]);
      const page = pages[id];
      if (!page) throw new Error(`[remark-wiki] ${where(file)}: 링크 대상 "${id}"이(가) 없습니다`);
      const label = alias ?? (m[1] === '!' ? `${page.title} 보기` : page.title);
      parts.push(linkNode(page, anchor, label));
      last = start + m[0].length;
    }
    if (!parts.length) return;
    if (last < node.value.length) parts.push({ type: 'text', value: node.value.slice(last) });
    (parent.children as PhrasingContent[]).splice(index, 1, ...parts);
    return [SKIP, index + parts.length];
  });
}

function attr(name: string, value: string) {
  return { type: 'mdxJsxAttribute' as const, name, value };
}

export function remarkWiki() {
  return (tree: Root, file: VFile) => {
    const pages = loadPages();

    // 1) 삽입 인용: 단독 문단 ![[id#block]] → <Embed>
    visit(tree, 'paragraph', (node: Paragraph, index, parent) => {
      if (!parent || index === undefined) return;
      const target = embedTargetOfParagraph(node);
      if (!target) return;
      const { id, anchor } = parseWikiTarget(target);
      const page = pages[id];
      if (!page) throw new Error(`[remark-wiki] ${where(file)}: 삽입 대상 "${id}"이(가) 없습니다`);
      if (!anchor) throw new Error(`[remark-wiki] ${where(file)}: 삽입 인용은 블록을 지정합니다 ![[${id}#블록]]`);
      const children = extractBlockChildren(loadTree(page.file), anchor);
      if (!children) {
        throw new Error(`[remark-wiki] ${where(file)}: "${id}"에 <Block id="${anchor}">가 없습니다`);
      }
      // 깊이 1단계: 삽입된 내용 안의 삽입은 링크로
      const wrapper: Root = { type: 'root', children };
      visit(wrapper, 'paragraph', (inner: Paragraph) => {
        const nested = embedTargetOfParagraph(inner);
        if (nested) {
          const t = inner.children[0] as Text;
          t.value = t.value.replace(/^!\[\[/, '[[');
        }
      });
      const embed = {
        type: 'mdxJsxFlowElement',
        name: 'Embed',
        attributes: [
          attr('source', page.id),
          attr('block', anchor),
          attr('title', page.title),
          attr('kind', page.type),
          attr('href', `${page.url}#${anchor}`),
        ],
        children: wrapper.children,
      } as unknown as RootContent;
      (parent.children as RootContent[]).splice(index, 1, embed);
      return SKIP;
    });

    // 2) 위키링크 (삽입된 내용 포함)
    linkify(tree, pages, file);
  };
}

export default remarkWiki;
