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
 * 오류가 하나라도 있으면 종료 코드 1로 끝나서 빌드가 멈춥니다.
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
} from '../lib/mdx-parse';
import { readNotebookCells, type NotebookCell } from '../lib/notebook';
import {
  roadmapSchema,
  LAYOUT,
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

const ROOT = process.cwd();
const KB_DIR = path.join(ROOT, 'content/kb');
const OUT_DIR = path.join(ROOT, '.generated');
const ROADMAP_FILE = path.join(ROOT, 'content/roadmap/crisp-dm.json');
const TAGS_FILE = path.join(ROOT, 'content/tags.json');

/* ------------------------------------------------------------------ */
/* 결과 보고                                                            */
/* ------------------------------------------------------------------ */

const errors: string[] = [];
const warnings: string[] = [];
const err = (where: string, msg: string) => errors.push(`${where}: ${msg}`);
const warn = (where: string, msg: string) => warnings.push(`${where}: ${msg}`);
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

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.mdx?$/.test(entry.name) ? [full] : [];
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
}

const tagsData = JSON.parse(fs.readFileSync(TAGS_FILE, 'utf8')) as {
  tags: { name: string; group: string }[];
};
const tagNames = new Set(tagsData.tags.map((t) => t.name));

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

  // 이미지: 대체 텍스트 필수, 로컬 파일 존재 (정책: 자동 검증 규칙)
  for (const img of findImages(tree)) {
    if (!img.alt.trim()) err(`${where}:${img.line}`, `이미지 "${img.url}"에 대체 텍스트(alt)가 없습니다`);
    if (img.url.startsWith('/') && !fs.existsSync(path.join(ROOT, 'public', img.url))) {
      err(`${where}:${img.line}`, `이미지 파일이 없습니다: public${img.url}`);
    }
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
    if (!tagNames.has(tag)) err(where, `태그 "${tag}"가 content/tags.json에 없습니다`);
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
  });
}

/* ------------------------------------------------------------------ */
/* 2. ID·관계·링크 검사, 역참조 계산                                    */
/* ------------------------------------------------------------------ */

const pages: Record<string, IndexPage> = {};
const slugsById: Record<string, string[]> = {};
for (const p of parsed) {
  if (pages[p.page.id]) {
    err(p.page.file, `ID "${p.page.id}"가 ${pages[p.page.id].file}와 겹칩니다 (ID는 전체에서 유일해야 합니다)`);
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
      if (target.blocks[ref.anchor] === undefined) {
        err(where, `"${ref.id}"에 블록 "${ref.anchor}"이(가) 없습니다 (<Block id="${ref.anchor}"> 필요)`);
        continue;
      }
      page.embeds.push({ id: ref.id, block: ref.anchor });
    } else if (ref.anchor) {
      const ok = target.blocks[ref.anchor] !== undefined || slugsById[ref.id]?.includes(ref.anchor);
      if (!ok) err(where, `"${ref.id}"에 앵커 "#${ref.anchor}"(블록 또는 제목)가 없습니다`);
    }
    if (ref.id !== page.id) linkSet.add(ref.id);
  }
  page.links = [...linkSet];
  for (const target of linkSet) pages[target].backlinks.push(page.id);
}

// 삽입 인용은 문단에 단독으로 (정책: 삽입 인용 규칙)
for (const p of parsed) {
  for (const line of p.inlineEmbeds) {
    err(`${p.page.file}:${line}`, '삽입 인용 ![[...]]은 한 줄에 단독으로 씁니다');
  }
}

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
for (const w of warnings) console.warn(`  경고  ${w}`);
for (const e of errors) console.error(`  오류  ${e}`);
if (errors.length) {
  console.error(`\n[kb] 오류 ${errors.length}개로 빌드를 멈춥니다.`);
  process.exit(1);
}
console.log(`[kb] 검증 통과 (경고 ${warnings.length}개)`);
