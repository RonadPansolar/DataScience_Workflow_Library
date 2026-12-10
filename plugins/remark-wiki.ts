/**
 * remark 플러그인: 위키링크와 삽입 인용 (정책: 인용·관계·백링크 정책)
 *
 *   [[id]] [[id|별칭]] [[id#앵커]]  →  페이지 링크 (마우스를 올리면 설명 미리보기)
 *       앵커: #블록 id, #^블록 id(Obsidian 블록 참조), #제목 글자(Obsidian 자동완성), #제목-슬러그
 *   ![[id#블록]] (단독 문단)        →  원본 페이지의 <Block id="블록"> 내용을 <Embed>로 삽입
 *   ![[이름.png|대체 텍스트|폭]]    →  이미지 (content/kb 전체에서 이름으로 찾아 상대 경로로 바꿈)
 *   [글자](./다른-페이지.md#앵커)   →  그 페이지의 사이트 주소
 *
 * - 삽입은 깊이 1단계만: 삽입된 내용 안의 ![[...]]는 링크로 바뀝니다(순환 방지).
 * - ID → 주소 정보는 빌드 스크립트가 만든 .generated/kb-index.json에서 읽습니다.
 * - 공개 플러그인(@flowershow/remark-wiki-link 등)은 ID 기반 주소 해석과
 *   블록 삽입을 지원하지 않아, 같은 문법을 직접 구현했습니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { visit, SKIP } from 'unist-util-visit';
import type { Root, RootContent, Paragraph, Text, Link, Image, PhrasingContent, Parent } from 'mdast';
import type { VFile } from 'vfile';
import {
  parseMdx,
  extractBlockChildren,
  embedTargetOfParagraph,
  parseWikiTarget,
  parseImageEmbed,
  isImageTarget,
  normalizeAnchor,
  WIKI_PATTERN,
} from '../lib/mdx-parse';

interface MiniPage {
  id: string;
  type: string;
  title: string;
  url: string;
  file: string;
  blocks: Record<string, number>;
}

interface MiniIndex {
  pages: Record<string, MiniPage>;
  images: Record<string, string>;
  byFile: Map<string, MiniPage>;
}

const INDEX_FILE = path.join(process.cwd(), '.generated/kb-index.json');
let indexCache: { mtime: number; index: MiniIndex } | undefined;
const treeCache = new Map<string, { mtime: number; tree: Root }>();

function loadIndex(): MiniIndex {
  if (!fs.existsSync(INDEX_FILE)) {
    throw new Error('[remark-wiki] .generated/kb-index.json이 없습니다. "pnpm index"를 먼저 실행하세요.');
  }
  const mtime = fs.statSync(INDEX_FILE).mtimeMs;
  if (!indexCache || indexCache.mtime !== mtime) {
    const data = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8')) as {
      pages: Record<string, MiniPage>;
      images?: Record<string, string>;
    };
    indexCache = {
      mtime,
      index: {
        pages: data.pages,
        images: data.images ?? {},
        byFile: new Map(Object.values(data.pages).map((p) => [p.file, p])),
      },
    };
  }
  return indexCache.index;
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

function anchorOf(page: MiniPage, anchor: string | undefined) {
  return anchor ? normalizeAnchor(anchor, page.blocks).value : undefined;
}

function linkNode(page: MiniPage, anchor: string | undefined, label: string): Link {
  const a = anchorOf(page, anchor);
  return {
    type: 'link',
    url: a ? `${page.url}#${a}` : page.url,
    children: [{ type: 'text', value: label }],
    data: { hProperties: { className: ['wikilink'], 'data-kb-id': page.id } },
  };
}

/** 현재 파일에서 이미지 파일까지의 상대 경로 (Fumadocs가 상대 경로 이미지를 해시 주소로 복사합니다) */
function imagePath(target: string, file?: VFile) {
  const fromDir = file?.path ? path.dirname(path.resolve(process.cwd(), file.path)) : process.cwd();
  let url = path.relative(fromDir, path.join(process.cwd(), target)).replace(/\\/g, '/');
  if (!url.startsWith('.')) url = `./${url}`;
  return url;
}

/** ![[이름|대체 텍스트|폭]] → 이미지 노드. 폭이 있으면 <KbImage width>로 감쌉니다. */
function imageNode(raw: string, index: MiniIndex, file?: VFile): PhrasingContent {
  const { name, alt, width } = parseImageEmbed(raw);
  const target = index.images[name];
  if (!target) throw new Error(`[remark-wiki] ${where(file)}: 이미지 "${name}"이(가) 없거나 같은 이름이 여러 곳에 있습니다`);
  const image: Image = { type: 'image', url: imagePath(target, file), alt };
  if (!width || !Number.isFinite(width)) return image;
  return {
    type: 'mdxJsxTextElement',
    name: 'KbImage',
    attributes: [attr('width', String(width))],
    children: [image],
  } as unknown as PhrasingContent;
}

/** text 노드 안의 [[...]]를 링크로, ![[그림.png]]를 이미지로 바꿉니다. */
function linkify(tree: Root | Parent, kbIndex: MiniIndex, file?: VFile) {
  const pages = kbIndex.pages;
  visit(tree, 'text', (node: Text, index, parent) => {
    if (!parent || index === undefined || parent.type === 'link') return;
    if (!node.value.includes('[[')) return;
    const parts: PhrasingContent[] = [];
    let last = 0;
    for (const m of node.value.matchAll(WIKI_PATTERN)) {
      const start = m.index ?? 0;
      if (start > last) parts.push({ type: 'text', value: node.value.slice(last, start) });
      if (m[1] === '!' && isImageTarget(m[2])) {
        parts.push(imageNode(m[2], kbIndex, file));
        last = start + m[0].length;
        continue;
      }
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

/** 다른 페이지에서 가져온 블록 안의 상대 경로(이미지·.md 링크)를 지금 파일 기준으로 바꿉니다. */
function rebaseRelative(tree: Root, sourceFile: string, file?: VFile) {
  if (!file?.path) return;
  const srcDir = path.dirname(path.join(process.cwd(), sourceFile));
  const dstDir = path.dirname(path.resolve(process.cwd(), file.path));
  if (srcDir === dstDir) return;
  const fix = (url: string) => {
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|^#|^\//i.test(url)) return url;
    let out = path.relative(dstDir, path.resolve(srcDir, url)).replace(/\\/g, '/');
    if (!out.startsWith('.')) out = `./${out}`;
    return out;
  };
  visit(tree, (node) => {
    if (node.type === 'image' || node.type === 'link') (node as Image | Link).url = fix((node as Image | Link).url);
  });
}

/** [글자](./다른-페이지.md#앵커) → 그 페이지의 사이트 주소 */
function rewriteMarkdownLinks(tree: Root, index: MiniIndex, file?: VFile) {
  if (!file?.path) return;
  const fromDir = path.dirname(path.resolve(process.cwd(), file.path));
  visit(tree, 'link', (node: Link) => {
    if (/^[a-z][a-z0-9+.-]*:|^\/\/|^#|^\//i.test(node.url)) return;
    const [pathPart, hash] = node.url.split('#');
    let clean = pathPart.split('?')[0];
    try {
      clean = decodeURI(clean);
    } catch {
      /* 그대로 */
    }
    if (!/\.mdx?$/i.test(clean)) return;
    const relFile = path.relative(process.cwd(), path.resolve(fromDir, clean)).replace(/\\/g, '/');
    const page = index.byFile.get(relFile);
    if (!page) throw new Error(`[remark-wiki] ${where(file)}: 링크한 문서 "${node.url}"이(가) 없습니다`);
    const a = anchorOf(page, hash);
    node.url = a ? `${page.url}#${a}` : page.url;
    node.data = { ...node.data, hProperties: { className: ['wikilink'], 'data-kb-id': page.id } };
  });
}

export function remarkWiki() {
  return (tree: Root, file: VFile) => {
    const index = loadIndex();
    const pages = index.pages;

    // 1) 삽입 인용: 단독 문단 ![[id#block]] → <Embed>
    visit(tree, 'paragraph', (node: Paragraph, index, parent) => {
      if (!parent || index === undefined) return;
      const target = embedTargetOfParagraph(node);
      if (!target) return;
      const { id, anchor: rawAnchor } = parseWikiTarget(target);
      const page = pages[id];
      if (!page) throw new Error(`[remark-wiki] ${where(file)}: 삽입 대상 "${id}"이(가) 없습니다`);
      if (!rawAnchor) throw new Error(`[remark-wiki] ${where(file)}: 삽입 인용은 블록을 지정합니다 ![[${id}#블록]]`);
      const anchor = rawAnchor.replace(/^\^/, '');
      const children = extractBlockChildren(loadTree(page.file), anchor);
      if (!children) {
        throw new Error(`[remark-wiki] ${where(file)}: "${id}"에 <Block id="${anchor}">가 없습니다`);
      }
      // 깊이 1단계: 삽입된 내용 안의 삽입은 링크로
      const wrapper: Root = { type: 'root', children };
      rebaseRelative(wrapper, page.file, file);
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

    // 2) 위키링크·이미지 (삽입된 내용 포함)
    linkify(tree, index, file);

    // 3) 다른 페이지를 가리키는 상대 경로 마크다운 링크
    rewriteMarkdownLinks(tree, index, file);
  };
}

export default remarkWiki;
