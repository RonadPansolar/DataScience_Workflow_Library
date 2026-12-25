/**
 * Pull Request 변경 보고서 (사용자 결정 2026-12-10: 합치기 전에 작업 결과를 시각화해 보여 주고 사용자가 최종 결정)
 *
 *   tsx scripts/change-report.ts --base <기준 폴더> --diff <변경 목록> --report <검사 보고서>
 *                                --out <보고서.md> --json <보고서.json>
 *
 * - <기준 폴더>: 합칠 대상(main)을 꺼내 pnpm index를 돌린 폴더. 그 안의 .generated/를 읽습니다.
 * - <변경 목록>: git diff --name-status -M <기준> <PR> 결과
 * - <검사 보고서>: pnpm index --report 로 만든 JSON (이 PR의 검사 결과)
 *
 * 결과
 * - 보고서.md  : Pull Request 댓글과 Actions 요약 화면에 그대로 붙는 Markdown (Mermaid 그림 포함)
 * - 보고서.json: 관리자용 서비스가 자기 화면에 그릴 때 읽는 같은 내용의 데이터
 */
import fs from 'node:fs';
import path from 'node:path';
import type { KbIndex, IndexPage } from '../lib/kb-index';
import type { RoadmapView, ViewNode } from '../lib/roadmap-schema';

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);

const ROOT = process.cwd();
const baseDir = path.resolve(ROOT, opt('base') ?? '.');
const diffFile = opt('diff');
const reportFile = opt('report') ?? '.generated/check-report.json';
const outMd = opt('out') ?? '.generated/change-report.md';
const outJson = opt('json') ?? '.generated/change-report.json';

const readJson = <T>(file: string): T | undefined => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
};

interface Finding {
  file: string;
  line?: number;
  message: string;
}
interface CheckReport {
  ok: boolean;
  summary: Record<string, unknown>;
  errors: Finding[];
  warnings: Finding[];
}

const headIndex = readJson<KbIndex>(path.join(ROOT, '.generated/kb-index.json'));
const baseIndex = readJson<KbIndex>(path.join(baseDir, '.generated/kb-index.json'));
const headRoadmap = readJson<RoadmapView>(path.join(ROOT, '.generated/roadmap-view.json'));
const baseRoadmap = readJson<RoadmapView>(path.join(baseDir, '.generated/roadmap-view.json'));
const check = readJson<CheckReport>(path.resolve(ROOT, reportFile)) ?? {
  ok: false,
  summary: {},
  errors: [{ file: '(검사)', message: '검사 보고서를 읽지 못했습니다. Actions 기록을 확인하세요.' }],
  warnings: [],
};

/* ------------------------------------------------------------------ */
/* 바뀐 파일 분류                                                        */
/* ------------------------------------------------------------------ */

type Change = 'added' | 'modified' | 'deleted' | 'renamed';
interface FileChange {
  change: Change;
  file: string;
  from?: string;
}

const files: FileChange[] = [];
if (diffFile && fs.existsSync(diffFile)) {
  for (const line of fs.readFileSync(diffFile, 'utf8').split('\n')) {
    const parts = line.split('\t').filter(Boolean);
    if (parts.length < 2) continue;
    const code = parts[0][0];
    if (code === 'R') files.push({ change: 'renamed', from: parts[1], file: parts[2] });
    else if (code === 'A') files.push({ change: 'added', file: parts[1] });
    else if (code === 'D') files.push({ change: 'deleted', file: parts[1] });
    else files.push({ change: 'modified', file: parts[1] });
  }
}

const isPage = (f: string) => /^content\/kb\/.*\.mdx?$/.test(f) && !f.split('/').some((s) => s.startsWith('_') || s.startsWith('.'));
const isImage = (f: string) => /^content\/kb\/.*\.(webp|png|jpe?g|gif|svg|bmp|tiff?|heic|avif)$/i.test(f);
const isNotebook = (f: string) => /^notebooks\//.test(f);
const isContent = (f: string) => f.startsWith('content/') || f.startsWith('notebooks/');

const pageByFile = (idx: KbIndex | undefined, file: string) =>
  idx ? Object.values(idx.pages).find((p) => p.file === file) : undefined;

const STATUS: Record<string, string> = { draft: '작성 중', review: '검수 중', published: '공개', deprecated: '폐기 예정' };
const TYPE: Record<string, string> = {
  step: '작업 단계',
  theory: '이론',
  code: '코드',
  error: '에러 복기',
  term: '용어',
  guide: '튜토리얼',
  method: '방법',
  family: '방법군',
  hub: '개요',
};
const CHANGE: Record<Change, string> = { added: '추가', modified: '수정', deleted: '삭제', renamed: '이동' };

interface PageChange {
  change: Change;
  id: string;
  title: string;
  type: string;
  file: string;
  from?: string;
  url?: string;
  statusBefore?: string;
  statusAfter?: string;
}

const pageChanges: PageChange[] = [];
for (const f of files.filter((x) => isPage(x.file))) {
  const after = f.change === 'deleted' ? undefined : pageByFile(headIndex, f.file);
  const before = pageByFile(baseIndex, f.from ?? f.file) ?? (after ? baseIndex?.pages[after.id] : undefined);
  const p = after ?? before;
  pageChanges.push({
    change: f.change,
    id: p?.id ?? path.basename(f.file).replace(/\.mdx?$/, ''),
    title: p?.title ?? '(읽지 못함)',
    type: p?.type ?? '?',
    file: f.file,
    from: f.from,
    url: after?.url,
    statusBefore: f.change === 'added' ? undefined : before?.status,
    statusAfter: after?.status,
  });
}

const imageChanges = files.filter((f) => isImage(f.file));
const notebookChanges = files.filter((f) => isNotebook(f.file));
const otherContent = files.filter((f) => isContent(f.file) && !isPage(f.file) && !isImage(f.file) && !isNotebook(f.file));
const outside = files.filter((f) => !isContent(f.file));

/* ------------------------------------------------------------------ */
/* 로드맵 비교                                                           */
/* ------------------------------------------------------------------ */

const nodeKey = (n: ViewNode) => n.id;
const edgeKey = (e: RoadmapView['edges'][number]) => `${e.type}:${e.source}->${e.target}${e.label ? `(${e.label})` : ''}`;
const baseNodes = new Map((baseRoadmap?.nodes ?? []).map((n) => [nodeKey(n), n]));
const headNodes = new Map((headRoadmap?.nodes ?? []).map((n) => [nodeKey(n), n]));
const baseEdges = new Set((baseRoadmap?.edges ?? []).map(edgeKey));
const headEdges = new Set((headRoadmap?.edges ?? []).map(edgeKey));
const roadmap = {
  versionBefore: baseRoadmap?.version ?? null,
  versionAfter: headRoadmap?.version ?? null,
  addedNodes: [...headNodes.keys()].filter((k) => !baseNodes.has(k)),
  removedNodes: [...baseNodes.keys()].filter((k) => !headNodes.has(k)),
  movedNodes: [...headNodes.keys()].filter((k) => {
    const a = baseNodes.get(k);
    const b = headNodes.get(k);
    return a && b && (a.x !== b.x || a.y !== b.y || ('parent' in a && 'parent' in b && a.parent !== b.parent));
  }),
  addedEdges: [...headEdges].filter((k) => !baseEdges.has(k)),
  removedEdges: [...baseEdges].filter((k) => !headEdges.has(k)),
  /** 이어진 곳은 같고 화살표 모양(손잡이, 꺾임, 라벨 자리)만 바뀐 엣지 */
  reshapedEdges: (headRoadmap?.edges ?? [])
    .filter((e) => {
      const before = baseRoadmap?.edges.find((b) => edgeKey(b) === edgeKey(e));
      const look = (x: typeof e) => JSON.stringify([x.sourceHandle.split('-')[0], x.targetHandle.split('-')[0], x.shape ?? null]);
      return before !== undefined && look(before) !== look(e);
    })
    .map(edgeKey),
};
const roadmapChanged =
  roadmap.versionBefore !== roadmap.versionAfter ||
  roadmap.addedNodes.length + roadmap.removedNodes.length + roadmap.addedEdges.length + roadmap.removedEdges.length > 0;

/* ------------------------------------------------------------------ */
/* Mermaid 그림                                                          */
/* ------------------------------------------------------------------ */

const FIELD: Record<string, string> = { theories: '이론', theory: '이론', code: '코드', steps: '작업 단계', prerequisites: '선행 이론' };
const label = (s: string) => s.replace(/"/g, '#quot;').replace(/[<>]/g, ' ').replace(/\|/g, '#124;');
const mid = (id: string) => `n_${id.replace(/[^a-zA-Z0-9]/g, '_')}`;

/** 바뀐 페이지와 그 페이지에 닿는 페이지(관계·링크·로드맵) */
function impactDiagram(): string | undefined {
  if (!headIndex || pageChanges.length === 0) return undefined;
  const pages = headIndex.pages;
  const nodes = new Map<string, { title: string; cls: string }>();
  const edges = new Set<string>();
  const add = (id: string, cls: string, title?: string) => {
    if (!nodes.has(id)) nodes.set(id, { title: title ?? pages[id]?.title ?? baseIndex?.pages[id]?.title ?? id, cls });
  };
  for (const c of pageChanges) add(c.id, c.change === 'deleted' ? 'removed' : c.change === 'added' ? 'added' : 'changed', c.title);
  for (const c of pageChanges) {
    const p: IndexPage | undefined = pages[c.id];
    if (!p) continue;
    for (const [field, targets] of Object.entries(p.relations)) {
      for (const t of targets) {
        if (nodes.size >= 30 && !nodes.has(t)) continue;
        add(t, 'context');
        edges.add(`${mid(c.id)} -->|${label(FIELD[field] ?? field)}| ${mid(t)}`);
      }
    }
    for (const [key, sources] of Object.entries(p.reverse)) {
      for (const s of sources) {
        if (nodes.size >= 30 && !nodes.has(s)) continue;
        add(s, 'context');
        edges.add(`${mid(s)} -->|${label(FIELD[key.split('.')[1]] ?? key)}| ${mid(c.id)}`);
      }
    }
    for (const t of p.links) {
      if (nodes.size >= 30 && !nodes.has(t)) continue;
      add(t, 'context');
      edges.add(`${mid(c.id)} -.->|링크| ${mid(t)}`);
    }
    if (p.type === 'step' && headNodes.has(p.id)) {
      edges.add(`${mid(c.id)} === RM(("로드맵"))`);
    }
  }
  const lines = ['flowchart LR'];
  for (const [id, n] of nodes) {
    const t = pages[id]?.type ?? baseIndex?.pages[id]?.type;
    lines.push(`  ${mid(id)}["${label(n.title)}<br/>(${label(TYPE[t ?? ''] ?? '페이지')})"]:::${n.cls}`);
  }
  lines.push(...[...edges].map((e) => `  ${e}`));
  lines.push(
    '  classDef added fill:#dcfce7,stroke:#16a34a,color:#14532d',
    '  classDef changed fill:#fef9c3,stroke:#ca8a04,color:#713f12',
    '  classDef removed fill:#fee2e2,stroke:#dc2626,color:#7f1d1d,stroke-dasharray:4 3',
    '  classDef context fill:#f1f5f9,stroke:#94a3b8,color:#334155',
  );
  return lines.join('\n');
}

/** 로드맵에서 바뀐 노드·엣지와 그 바로 옆 노드만 단계별로 묶어 색으로 표시 */
function roadmapDiagram(): string | undefined {
  if (!roadmapChanged || !headRoadmap) return undefined;
  const all = new Map<string, ViewNode>([...baseNodes, ...headNodes]);
  const allEdges = new Map<string, RoadmapView['edges'][number]>();
  for (const e of [...(baseRoadmap?.edges ?? []), ...headRoadmap.edges]) allEdges.set(edgeKey(e), e);
  const changedEdges = new Set([...roadmap.addedEdges, ...roadmap.removedEdges]);
  const focus = new Set<string>([...roadmap.addedNodes, ...roadmap.removedNodes, ...roadmap.movedNodes]);
  for (const k of changedEdges) {
    const e = allEdges.get(k);
    if (e) focus.add(e.source).add(e.target);
  }
  // 바뀐 노드의 바로 앞뒤 노드
  for (const e of allEdges.values()) {
    if (focus.size > 40) break;
    if (roadmap.addedNodes.includes(e.source) || roadmap.removedNodes.includes(e.source)) focus.add(e.target);
    if (roadmap.addedNodes.includes(e.target) || roadmap.removedNodes.includes(e.target)) focus.add(e.source);
  }
  if (focus.size === 0) return undefined;
  const cls = (id: string) =>
    roadmap.addedNodes.includes(id) ? 'added' : roadmap.removedNodes.includes(id) ? 'removed' : roadmap.movedNodes.includes(id) ? 'changed' : 'same';
  const phaseOf = (n: ViewNode) => (n.type === 'task' || n.type === 'decision' ? n.parent : undefined);
  const lines = ['flowchart LR'];
  const groups = new Map<string, ViewNode[]>();
  const loose: ViewNode[] = [];
  for (const id of focus) {
    const n = all.get(id);
    if (!n) continue;
    const ph = phaseOf(n);
    if (ph) (groups.get(ph) ?? groups.set(ph, []).get(ph)!).push(n);
    else loose.push(n);
  }
  const shape = (n: ViewNode) =>
    n.type === 'decision' ? `{"${label(n.title)}"}` : n.type === 'phase' ? `[["${label(n.title)} 단계"]]` : n.type === 'deliverable' ? `(["${label(n.title)}"])` : `["${label(n.title)}"]`;
  for (const [ph, list] of groups) {
    lines.push(`  subgraph sg_${mid(ph)}["${label(all.get(ph)?.title ?? ph)}"]`, '    direction TB');
    for (const n of list) lines.push(`    ${mid(n.id)}${shape(n)}:::${cls(n.id)}`);
    lines.push('  end');
  }
  for (const n of loose) lines.push(`  ${mid(n.id)}${shape(n)}:::${cls(n.id)}`);
  let i = 0;
  const styles: string[] = [];
  for (const [key, e] of allEdges) {
    if (!focus.has(e.source) || !focus.has(e.target)) continue;
    const arrow = e.type === 'feedback' ? '-.->' : '-->';
    lines.push(`  ${mid(e.source)} ${arrow}${e.label ? `|${label(e.label)}|` : ''} ${mid(e.target)}`);
    if (roadmap.addedEdges.includes(key)) styles.push(`  linkStyle ${i} stroke:#16a34a,stroke-width:3px`);
    if (roadmap.removedEdges.includes(key)) styles.push(`  linkStyle ${i} stroke:#dc2626,stroke-width:3px,stroke-dasharray:4 3`);
    i++;
  }
  lines.push(...styles);
  lines.push(
    '  classDef added fill:#dcfce7,stroke:#16a34a,color:#14532d',
    '  classDef changed fill:#fef9c3,stroke:#ca8a04,color:#713f12',
    '  classDef removed fill:#fee2e2,stroke:#dc2626,color:#7f1d1d,stroke-dasharray:4 3',
    '  classDef same fill:#fff,stroke:#cbd5e1,color:#334155',
  );
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Markdown                                                             */
/* ------------------------------------------------------------------ */

const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
const repo = process.env.GITHUB_REPOSITORY;
const sha = process.env.HEAD_SHA ?? process.env.GITHUB_SHA;
const runUrl = repo && process.env.GITHUB_RUN_ID ? `${server}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined;
const fileLink = (f: string, line?: number) =>
  repo && sha ? `[\`${f}${line ? `:${line}` : ''}\`](${server}/${repo}/blob/${sha}/${encodeURI(f)}${line ? `#L${line}` : ''})` : `\`${f}${line ? `:${line}` : ''}\``;
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

const md: string[] = ['<!-- dsl-check-report -->'];
const nErr = check.errors.length;
const nWarn = check.warnings.length;
md.push(
  check.ok
    ? `## ✅ 검사 통과 — 합치기 전에 아래 변경을 확인해 주세요`
    : `## ❌ 검사 실패 — 오류 ${nErr}개를 고쳐야 합칠 수 있습니다`,
  '',
);
const counts = (c: Change) => pageChanges.filter((p) => p.change === c).length;
md.push(
  '| 항목 | 내용 |',
  '| --- | --- |',
  `| 페이지 | 추가 ${counts('added')} · 수정 ${counts('modified')} · 이동 ${counts('renamed')} · 삭제 ${counts('deleted')} |`,
  `| 이미지 | ${imageChanges.length}개 파일 변경 |`,
  `| 노트북 | ${notebookChanges.length}개 파일 변경 |`,
  `| 로드맵 | ${roadmapChanged ? `version ${roadmap.versionBefore ?? '?'} → ${roadmap.versionAfter ?? '?'} (노드 +${roadmap.addedNodes.length} −${roadmap.removedNodes.length}, 연결 +${roadmap.addedEdges.length} −${roadmap.removedEdges.length}${roadmap.reshapedEdges.length ? `, 선 모양 ${roadmap.reshapedEdges.length}` : ''})` : '변경 없음'} |`,
  `| 검사 | 오류 ${nErr} · 경고 ${nWarn} |`,
  '',
);

if (nErr) {
  md.push(`### 오류 ${nErr}개`, '', '| 위치 | 내용 |', '| --- | --- |');
  for (const e of check.errors.slice(0, 50)) md.push(`| ${fileLink(e.file, e.line)} | ${cell(e.message)} |`);
  if (nErr > 50) md.push(`| … | 나머지 ${nErr - 50}개는 Actions 기록에 있습니다 |`);
  md.push('');
}

if (pageChanges.length) {
  md.push('### 바뀐 페이지', '', '| 변경 | 페이지 | 유형 | 상태 | 파일 |', '| --- | --- | --- | --- | --- |');
  for (const p of pageChanges) {
    const status =
      p.statusBefore && p.statusAfter && p.statusBefore !== p.statusAfter
        ? `${STATUS[p.statusBefore]} → **${STATUS[p.statusAfter]}**`
        : STATUS[p.statusAfter ?? p.statusBefore ?? ''] ?? '';
    md.push(`| ${CHANGE[p.change]} | ${cell(p.title)} (\`${p.id}\`) | ${TYPE[p.type] ?? p.type} | ${status} | ${fileLink(p.file)} |`);
  }
  md.push('');
}

const impact = impactDiagram();
if (impact) {
  md.push(
    '### 변경이 닿는 곳',
    '',
    '초록은 새 페이지, 노랑은 고친 페이지, 빨강은 지운 페이지, 회색은 관계·링크로 이어진 기존 페이지입니다.',
    '',
    '```mermaid',
    impact,
    '```',
    '',
  );
}

const rd = roadmapDiagram();
if (rd) {
  md.push('### 로드맵 변경', '', '바뀐 곳과 바로 옆 노드만 보여 줍니다. 초록은 더한 노드·연결, 빨강은 뺀 노드·연결, 노랑은 위치나 단계가 바뀐 노드입니다.', '', '```mermaid', rd, '```', '');
}

const fileList = (title: string, list: FileChange[]) => {
  if (!list.length) return;
  md.push(`### ${title}`, '');
  for (const f of list) md.push(`- ${CHANGE[f.change]} ${fileLink(f.file)}${f.from ? ` (← \`${f.from}\`)` : ''}`);
  md.push('');
};
fileList('이미지', imageChanges);
fileList('노트북', notebookChanges);
fileList('그 밖의 콘텐츠 파일 (태그·메뉴·로드맵 등)', otherContent);
if (outside.length) {
  md.push(
    `### ⚠️ 콘텐츠 밖 파일 ${outside.length}개`,
    '',
    '관리자용 서비스의 출력은 `content/`와 `notebooks/`만 고칩니다(콘텐츠 입력 명세 "관리자용 서비스가 고치지 않는 파일"). 사이트 코드를 고치는 작업이 아니라면 확인이 필요합니다.',
    '',
    '<details><summary>파일 목록</summary>',
    '',
    ...outside.map((f) => `- ${CHANGE[f.change]} \`${f.file}\``),
    '',
    '</details>',
    '',
  );
}

if (nWarn) {
  md.push(`<details><summary>경고 ${nWarn}개 (합치기는 막지 않음)</summary>`, '', '| 위치 | 내용 |', '| --- | --- |');
  for (const w of check.warnings.slice(0, 100)) md.push(`| ${fileLink(w.file, w.line)} | ${cell(w.message)} |`);
  md.push('', '</details>', '');
}

md.push(
  '---',
  check.ok
    ? `합치기 전에 빌드한 사이트를 직접 보려면 ${runUrl ? `[Actions 실행 기록](${runUrl})` : 'Actions 실행 기록'} 아래 Artifacts의 **site-preview**를 내려받아 압축을 풀고, 그 폴더에서 \`python -m http.server 8000\`을 실행한 뒤 브라우저로 http://localhost:8000 을 엽니다. 확인을 마치면 **Squash and merge**로 합칩니다.`
    : '오류를 고친 커밋을 같은 브랜치에 올리면 검사가 다시 돌고 이 댓글이 갱신됩니다.',
);

const json = {
  schema: 1,
  ok: check.ok,
  generatedAt: new Date().toISOString(),
  commit: sha ?? null,
  runUrl: runUrl ?? null,
  pages: pageChanges,
  images: imageChanges,
  notebooks: notebookChanges,
  otherContent,
  outsideContent: outside,
  roadmap: { changed: roadmapChanged, ...roadmap },
  diagrams: { impact: impact ?? null, roadmap: rd ?? null },
  errors: check.errors,
  warnings: check.warnings,
};

fs.mkdirSync(path.dirname(path.resolve(ROOT, outMd)), { recursive: true });
fs.writeFileSync(path.resolve(ROOT, outMd), md.join('\n') + '\n');
fs.writeFileSync(path.resolve(ROOT, outJson), JSON.stringify(json, null, 2));
console.log(`[report] 페이지 변경 ${pageChanges.length}개 · 이미지 ${imageChanges.length} · 노트북 ${notebookChanges.length} · 로드맵 ${roadmapChanged ? '변경' : '그대로'} → ${outMd}`);
