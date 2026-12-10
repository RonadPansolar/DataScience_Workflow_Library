/**
 * 빌드 스크립트가 만든 .generated/kb-index.json 을 읽는 서버 전용 도구
 * (정책: "빌드가 자동 계산하는 역참조", kb-index.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { KbType } from './kb-schema';
import type { NotebookCell } from './notebook';

export interface IndexPage {
  id: string;
  type: KbType;
  title: string;
  description: string;
  status: 'draft' | 'review' | 'published' | 'deprecated';
  level?: 'beginner' | 'intermediate' | 'advanced';
  tags: string[];
  aliases: string[];
  url: string;
  file: string;
  created?: string;
  replaced_by?: string;
  /** 유형별 속성(관계 제외) */
  props: Record<string, unknown>;
  /** frontmatter에 적은 관계: 필드 이름 → 대상 ID 목록 */
  relations: Record<string, string[]>;
  /** 빌드가 계산한 역관계: "유형.필드" → 그 필드로 나를 가리키는 페이지 ID 목록 */
  reverse: Record<string, string[]>;
  /** 본문의 [[링크]] 대상 */
  links: string[];
  /** 본문의 ![[삽입]] 대상 */
  embeds: { id: string; block: string }[];
  /** 본문에서 나를 링크하거나 삽입한 페이지 */
  backlinks: string[];
  /** 인용 가능한 블록: 블록 ID → 줄 수 */
  blocks: Record<string, number>;
}

export interface KbIndex {
  generatedAt: string;
  pages: Record<string, IndexPage>;
  /** 파일 경로 순서 */
  order: string[];
  tags: { name: string; group: string }[];
  /** 이미지 이름 → 파일 경로(루트 기준). ![[이름]]을 찾을 때 씀 (명세 1.1) */
  images: Record<string, string>;
}

const GENERATED = path.join(process.cwd(), '.generated');

let cache: { mtime: number; data: KbIndex } | undefined;
let nbCache: { mtime: number; data: Record<string, NotebookCell> } | undefined;

function readJson<T>(file: string, current?: { mtime: number; data: T }) {
  const full = path.join(GENERATED, file);
  if (!fs.existsSync(full)) {
    throw new Error(
      `${file} 파일이 없습니다. "pnpm index"(또는 pnpm dev/build)를 먼저 실행하세요.`,
    );
  }
  const mtime = fs.statSync(full).mtimeMs;
  if (current && current.mtime === mtime) return current;
  return { mtime, data: JSON.parse(fs.readFileSync(full, 'utf8')) as T };
}

export function getIndex(): KbIndex {
  cache = readJson<KbIndex>('kb-index.json', cache);
  return cache.data;
}

export function getNotebookCells(): Record<string, NotebookCell> {
  nbCache = readJson<Record<string, NotebookCell>>('notebook-cells.json', nbCache);
  return nbCache.data;
}

export function getIndexPage(id: string | undefined): IndexPage | undefined {
  if (!id) return undefined;
  return getIndex().pages[id];
}

/** 파일 경로(content/kb 기준)로 찾기 */
export function getIndexPageByFile(relFile: string): IndexPage | undefined {
  const index = getIndex();
  const normalized = relFile.replace(/\\/g, '/');
  return Object.values(index.pages).find(
    (p) => p.file === `content/kb/${normalized}` || p.file.endsWith(`/${normalized}`),
  );
}

export function pagesOf(type: KbType): IndexPage[] {
  const index = getIndex();
  return index.order.map((id) => index.pages[id]).filter((p) => p && p.type === type);
}

export function resolveIds(ids: string[] | undefined): IndexPage[] {
  const index = getIndex();
  return (ids ?? []).map((id) => index.pages[id]).filter(Boolean);
}

/** 공개 뷰에 보일 페이지인가 (정책: draft는 작성 현황 보드에만, deprecated는 숨김) */
export function isPublic(page: IndexPage) {
  return page.status === 'published' || page.status === 'review';
}
