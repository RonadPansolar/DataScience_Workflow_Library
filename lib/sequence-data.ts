/**
 * 시퀀스 작성기(/sequences)가 쓰는 자료(로드맵 편집기 정책안 10절, 구축 6-3). 서버(빌드)에서 모아 화면에 넘깁니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { roadmapSchema, type RoadmapFile } from '@dsl/schema';
import { recipeSchema, type Recipe, type Vocab } from '@dsl/schema/extension';
import type { ExtensionPage } from '@dsl/validate/extension';
import { sequenceTasks, type MethodInfo, type SequenceTask } from '@dsl/validate/sequence';
import { familyTitles, getCatalog, getVocab } from './catalog';
import { getIndex } from './kb-index';
import { getRoadmapView } from './roadmap-data';

export interface SequenceData {
  roadmap: RoadmapFile;
  tasks: SequenceTask[];
  /** 단계 노드 id → 이름과 색(phase) */
  phases: Record<string, { title: string; phase: string }>;
  taskUrls: Record<string, string>;
  vocab: Vocab;
  /** 규칙 Q가 보는 페이지: 작업 단계(차례), 방법·방법군, 튜토리얼 */
  pages: ExtensionPage[];
  methods: (MethodInfo & { url: string; description: string })[];
  families: Record<string, string>;
  /** 옛 방법 id → 지금 id(former_ids) */
  former: Record<string, string>;
  recipes: Recipe[];
  /** 이 사이트를 만든 커밋. 시퀀스 파일의 basedOn.catalogRef에 적습니다. */
  catalogRef?: string;
}

const USED = new Set(['step', 'method', 'family', 'guide']);

export function getSequenceData(): SequenceData {
  const read = (file: string): unknown => JSON.parse(fs.readFileSync(path.join(process.cwd(), file), 'utf8'));
  const roadmap = roadmapSchema.parse(read('content/roadmap/crisp-dm.json'));
  const view = getRoadmapView();
  const catalog = getCatalog();
  const { pages } = getIndex();
  const dir = 'content/roadmap/recipes';
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.json')).sort() : [];
  // 옛 id는 색인에 없으므로(색인은 새 id로만 이음) 방법 파일의 속성에서 읽습니다.
  const formerIds = (id: string) => (pages[id] ? ((matter(fs.readFileSync(path.join(process.cwd(), pages[id].file), 'utf8')).data.former_ids as string[] | undefined) ?? []) : []);
  const methods = catalog.methods.map((method) => ({
    id: method.id,
    title: method.title,
    status: method.status,
    data: pages[method.id]?.props ?? {},
    families: [...method.families],
    url: pages[method.id]?.url ?? '',
    description: pages[method.id]?.description ?? '',
  }));
  const ref = process.env.GITHUB_SHA?.slice(0, 7);
  return {
    roadmap,
    tasks: sequenceTasks(roadmap, view),
    phases: Object.fromEntries(view.nodes.flatMap((node) => (node.type === 'phase' ? [[node.id, { title: node.title, phase: node.phase }]] : []))),
    taskUrls: Object.fromEntries(view.nodes.flatMap((node) => (node.type === 'task' && node.url ? [[node.id, node.url]] : []))),
    vocab: getVocab(),
    pages: Object.values(pages)
      .filter((page) => USED.has(page.type))
      .map((page) => ({ id: page.id, type: page.type, title: page.title, status: page.status, file: page.file, replacedBy: page.replaced_by, props: page.type === 'step' ? { order: page.props.order } : page.type === 'method' ? page.props : {} })),
    methods,
    families: familyTitles(),
    former: Object.fromEntries(methods.flatMap((method) => formerIds(method.id).map((old) => [old, method.id]))),
    recipes: files.map((name) => recipeSchema.parse(read(`${dir}/${name}`))),
    ...(ref ? { catalogRef: ref } : {}),
  };
}
