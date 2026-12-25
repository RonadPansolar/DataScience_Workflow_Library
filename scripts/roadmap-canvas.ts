/**
 * 로드맵 JSON ↔ JSON Canvas(Obsidian Canvas) 변환 (정책: 로드맵 "데이터 형식 · JSON Canvas 대응 규칙")
 *
 *   pnpm canvas:export   content/roadmap/crisp-dm.json → content/roadmap/crisp-dm.canvas
 *   pnpm canvas:import   crisp-dm.canvas에서 옮긴 좌표만 crisp-dm.json에 반영 (version +1, CHANGELOG 한 줄 추가)
 *
 * 대응 규칙
 *   phase                 → group 노드 (label = 단계 이름, color = 단계 색)
 *   task                  → file 노드 (file = 작업 단계 MDX 경로, Obsidian에서 문서가 카드로 보임)
 *   decision, deliverable → text 노드 (첫 줄 = 제목)
 *   feedback 엣지          → color "6",  branch 엣지 → label
 *
 * 저장소 폴더를 Obsidian 보관함(vault)으로 열고 crisp-dm.canvas를 열면 마우스로 배치를 고칠 수 있습니다.
 * 흐름(노드·엣지 추가와 삭제)은 crisp-dm.json에서만 고칩니다. 가져오기는 좌표만 반영합니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GRID, roadmapSchema, type RoadmapFile, type RoadmapView } from '../lib/roadmap-schema';

const ROOT = process.cwd();
const JSON_FILE = path.join(ROOT, 'content/roadmap/crisp-dm.json');
const CANVAS_FILE = path.join(ROOT, 'content/roadmap/crisp-dm.canvas');
const CHANGELOG = path.join(ROOT, 'content/roadmap/CHANGELOG.md');
const VIEW_FILE = path.join(ROOT, '.generated/roadmap-view.json');
const INDEX_FILE = path.join(ROOT, '.generated/kb-index.json');

const PHASE_HEX: Record<string, string> = {
  bu: '#0284c7',
  du: '#0d9488',
  dp: '#d97706',
  mo: '#7c3aed',
  ev: '#e11d48',
  de: '#059669',
};

interface CanvasNode {
  id: string;
  type: 'group' | 'file' | 'text' | 'link';
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  file?: string;
  text?: string;
  color?: string;
}
interface CanvasEdge {
  id: string;
  fromNode: string;
  toNode: string;
  fromSide?: string;
  toSide?: string;
  toEnd?: 'none' | 'arrow';
  color?: string;
  label?: string;
}
interface Canvas {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

const snap = (v: number) => Math.round(v / GRID) * GRID;
const readJson = <T,>(file: string): T => JSON.parse(fs.readFileSync(file, 'utf8')) as T;

function loadView(): RoadmapView {
  if (!fs.existsSync(VIEW_FILE)) {
    console.error('✖ .generated/roadmap-view.json이 없습니다. "pnpm index"를 먼저 실행하세요.');
    process.exit(1);
  }
  return readJson<RoadmapView>(VIEW_FILE);
}

/** 뷰 좌표(자식은 단계 기준 상대 좌표)를 캔버스의 절대 좌표로 바꿉니다. */
function absolutePositions(view: RoadmapView) {
  const byId = new Map(view.nodes.map((n) => [n.id, n]));
  const abs = new Map<string, { x: number; y: number }>();
  for (const n of view.nodes) {
    const parent = 'parent' in n && n.parent ? byId.get(n.parent) : undefined;
    abs.set(n.id, { x: n.x + (parent?.x ?? 0), y: n.y + (parent?.y ?? 0) });
  }
  return abs;
}

function exportCanvas() {
  const view = loadView();
  const index = readJson<{ pages: Record<string, { file: string }> }>(INDEX_FILE);
  const abs = absolutePositions(view);

  const nodes: CanvasNode[] = view.nodes.map((n) => {
    const { x, y } = abs.get(n.id)!;
    const base = { id: n.id, x, y, width: n.width, height: n.height };
    if (n.type === 'phase') return { ...base, type: 'group', label: n.title, color: PHASE_HEX[n.phase] };
    if (n.type === 'task') return { ...base, type: 'file', file: index.pages[n.id]?.file ?? `${n.id}.mdx` };
    return { ...base, type: 'text', text: `**${n.title}**\n\n${n.description}` };
  });
  const edges: CanvasEdge[] = view.edges.map((e) => ({
    id: e.id,
    fromNode: e.source,
    toNode: e.target,
    fromSide: e.sourceHandle.split('-')[0],
    toSide: e.targetHandle.split('-')[0],
    toEnd: 'arrow',
    ...(e.type === 'feedback' ? { color: '6' } : {}),
    ...(e.label ? { label: e.label } : {}),
  }));

  fs.writeFileSync(CANVAS_FILE, JSON.stringify({ nodes, edges }, null, '\t') + '\n');
  console.log(`✔ ${path.relative(ROOT, CANVAS_FILE)} (노드 ${nodes.length}개, 엣지 ${edges.length}개)`);
  console.log('  Obsidian에서 저장소 폴더를 보관함으로 열고 이 파일을 열어 배치를 고친 뒤 "pnpm canvas:import"를 실행하세요.');
}

function importCanvas() {
  if (!fs.existsSync(CANVAS_FILE)) {
    console.error('✖ crisp-dm.canvas가 없습니다. "pnpm canvas:export"를 먼저 실행하세요.');
    process.exit(1);
  }
  const canvas = readJson<Canvas>(CANVAS_FILE);
  const roadmap = readJson<RoadmapFile>(JSON_FILE);
  const view = loadView();
  const viewById = new Map(view.nodes.map((n) => [n.id, n]));
  const canvasById = new Map(canvas.nodes.map((n) => [n.id, n]));

  let moved = 0;
  for (const node of roadmap.nodes) {
    const c = canvasById.get(node.id);
    const v = viewById.get(node.id);
    if (!c || !v) {
      console.warn(`  ! 캔버스에 "${node.id}" 노드가 없어 건너뜁니다`);
      continue;
    }
    // 자식 노드는 캔버스에서 바뀐 단계 상자 위치를 기준으로 상대 좌표를 구합니다.
    const parentId = 'parent' in node ? node.parent : undefined;
    const pc = parentId ? canvasById.get(parentId) : undefined;
    const x = snap(c.x - (pc?.x ?? 0));
    const y = snap(c.y - (pc?.y ?? 0));
    const changed = x !== v.x || y !== v.y;
    const sizeChanged = node.type === 'phase' && (snap(c.width) !== v.width || snap(c.height) !== v.height);
    if (!changed && !sizeChanged) continue;
    moved++;
    Object.assign(node, { x, y });
    if (node.type === 'phase' && sizeChanged) Object.assign(node, { width: snap(c.width), height: snap(c.height) });
  }

  // 흐름은 JSON에서만 바꿉니다. 캔버스에서 바뀐 엣지는 알려만 줍니다.
  const key = (from: string, to: string) => `${from}→${to}`;
  const jsonEdges = new Set(roadmap.edges.map((e) => key(e.from, e.to)));
  const canvasEdges = new Set(canvas.edges.map((e) => key(e.fromNode, e.toNode)));
  for (const k of canvasEdges) if (!jsonEdges.has(k)) console.warn(`  ! 캔버스에만 있는 연결 ${k}: 흐름은 crisp-dm.json에서 고치세요 (반영하지 않음)`);
  for (const k of jsonEdges) if (!canvasEdges.has(k)) console.warn(`  ! 캔버스에서 지운 연결 ${k}: 흐름은 crisp-dm.json에서 고치세요 (반영하지 않음)`);

  if (moved === 0) {
    console.log('바뀐 좌표가 없습니다.');
    return;
  }
  roadmap.version += 1;
  const checked = roadmapSchema.safeParse(roadmap);
  if (!checked.success) {
    console.error('✖ 가져온 결과가 로드맵 스키마에 맞지 않습니다:', checked.error.issues[0]?.message);
    process.exit(1);
  }
  fs.writeFileSync(JSON_FILE, formatRoadmap(roadmap));
  const today = localDate();
  fs.writeFileSync(CHANGELOG, addVersionRow(fs.readFileSync(CHANGELOG, 'utf8'), `| ${roadmap.version} | ${today} | Obsidian Canvas에서 노드 ${moved}개의 좌표 조정 |`));
  console.log(`✔ 좌표 ${moved}개를 반영하고 version을 ${roadmap.version}로 올렸습니다. CHANGELOG에 한 줄을 추가했습니다.`);
  console.log('  "pnpm index"로 겹침·단계 상자 밖 검사를 다시 하세요.');
}

/**
 * 판 표(버전 · 날짜 · 바뀐 점)의 마지막 줄 뒤에 넣습니다. 파일 끝에 붙이면 "어휘·레시피 변경" 표(로드맵 편집기 정책안 11.2)가
 * 생긴 뒤에 엉뚱한 표로 들어갑니다.
 */
function addVersionRow(text: string, row: string) {
  const lines = text.split('\n');
  const head = lines.findIndex((l) => /^\|\s*버전\s*\|/.test(l));
  if (head < 0) throw new Error('CHANGELOG.md에서 판 표(버전 · 날짜 · 바뀐 점)를 찾지 못했습니다');
  let end = head;
  while (lines[end + 1]?.startsWith('|')) end++;
  lines.splice(end + 1, 0, row);
  return lines.join('\n');
}

/** 사람이 고친 파일과 비슷하게: 노드·엣지 하나를 한 줄로 씁니다(변경 내역을 읽기 쉽게). */
function formatRoadmap(r: RoadmapFile) {
  const line = (o: object) =>
    '{ ' + Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ') + ' }';
  return (
    '{\n' +
    `  "version": ${r.version},\n  "id": ${JSON.stringify(r.id)},\n  "title": ${JSON.stringify(r.title)},\n  "grid": ${r.grid},\n` +
    '  "nodes": [\n' + r.nodes.map((n) => '    ' + line(n)).join(',\n') + '\n  ],\n' +
    '  "edges": [\n' + r.edges.map((e) => '    ' + line(e)).join(',\n') + '\n  ]\n}\n'
  );
}

/** 이 컴퓨터 시간대 기준 오늘 날짜 (YYYY-MM-DD) */
function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const cmd = process.argv[2];
if (cmd === 'export') exportCanvas();
else if (cmd === 'import') importCanvas();
else {
  console.error('사용법: tsx scripts/roadmap-canvas.ts <export|import>');
  process.exit(1);
}
