/**
 * 방법 카탈로그(.generated/catalog.json)와 통제 어휘를 읽는 서버 전용 도구(로드맵 편집기 정책안 7~9절, 구축 6-3).
 * 작업 페이지의 "이 작업에서 고를 방법", 방법군의 목록, 로드맵 미리보기의 방법 수가 씁니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { MethodStructure, RoadmapSlot, Vocab } from '@dsl/schema/extension';
import { slotRange } from '@dsl/schema/slot-range';
import type { Catalog } from '@dsl/validate/extension';
import { getIndex, getIndexPage } from './kb-index';

const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(process.cwd(), file), 'utf8')) as T;

export const getCatalog = (): Catalog => read<Catalog>('.generated/catalog.json');
export const getVocab = (): Vocab => read<Vocab>('content/roadmap/vocab.json');

export type VocabNames = Record<'target_kinds' | 'var_types' | 'data_conditions' | 'contexts', { key: string; label: string }[]>;

/** 화면에 넘길 어휘: 폐기하지 않은 값의 key와 이름만 */
export function vocabNames(): VocabNames {
  const vocab = getVocab();
  const names = (group: keyof VocabNames) => vocab[group].filter((v) => !v.deprecated).map(({ key, label }) => ({ key, label }));
  return { target_kinds: names('target_kinds'), var_types: names('var_types'), data_conditions: names('data_conditions'), contexts: names('contexts') };
}

export interface SlotMethod {
  id: string;
  title: string;
  description: string;
  url: string;
  /** 슬롯이 받는 방법군부터 이 방법이 든 방법군까지. 예: 지도 학습 › 분류 */
  path: string[];
  fit: Pick<MethodStructure, 'role' | 'target' | 'features' | 'requires'>;
  contexts: Record<string, string>;
}

export interface TaskSlot {
  id: string;
  title: string;
  description?: string;
  min: number;
  max: number;
  many: boolean;
  methods: SlotMethod[];
  /** 작성 중인 방법의 수 */
  drafts: number;
}

/** 작업의 슬롯과, 슬롯마다 고를 수 있는 공개 방법 */
export function taskSlots(taskId: string): TaskSlot[] {
  const catalog = getCatalog();
  const roadmap = read<{ nodes: { id: string; slots?: RoadmapSlot[] }[] }>('content/roadmap/crisp-dm.json');
  const family = new Map(catalog.families.map((f) => [f.id, f]));
  const method = new Map(catalog.methods.map((m) => [m.id, m]));
  return (roadmap.nodes.find((n) => n.id === taskId)?.slots ?? []).map((slot) => {
    const found = catalog.slots.find((s) => s.id === `${taskId}.${slot.id}`);
    return {
      id: slot.id,
      title: slot.title,
      ...(slot.description ? { description: slot.description } : {}),
      ...slotRange(slot),
      many: slot.modes.some((mode) => mode !== 'single'),
      drafts: found?.drafts.length ?? 0,
      methods: (found?.published ?? []).flatMap((id): SlotMethod[] => {
        const page = getIndexPage(id);
        if (!page) return [];
        const props = page.props as Partial<MethodStructure>;
        // families는 바로 위 방법군부터 맨 위까지입니다. 슬롯이 받는 방법군에서 자릅니다.
        const up = method.get(id)?.families ?? [];
        const cut = up.findIndex((f) => slot.accepts.includes(f));
        return [
          {
            id,
            title: page.title,
            description: page.description,
            url: page.url,
            path: up.slice(0, cut + 1).reverse().map((f) => family.get(f)?.title ?? f),
            fit: { role: props.role, target: props.target, features: props.features, requires: props.requires } as SlotMethod['fit'],
            contexts: (props.contexts ?? {}) as Record<string, string>,
          },
        ];
      }),
    };
  });
}

export const familyTitles = (): Record<string, string> => Object.fromEntries(getCatalog().families.map((f) => [f.id, f.title]));

/** 작업마다 고를 수 있는 공개 방법의 수(슬롯이 있는 작업만) */
export function methodCounts(): Record<string, number> {
  const counts: Record<string, Set<string>> = {};
  for (const slot of getCatalog().slots) for (const id of slot.published) (counts[slot.task] ??= new Set()).add(id);
  return Object.fromEntries(Object.entries(counts).map(([task, ids]) => [task, ids.size]));
}

/** 방법을 고를 수 있는 작업의 id */
export const tasksOfMethod = (id: string): string[] => [...new Set(getCatalog().slots.filter((slot) => slot.published.includes(id)).map((slot) => slot.task))];

export interface FamilyBranch {
  id: string;
  title: string;
  description: string;
  url: string;
  families: FamilyBranch[];
  /** 바로 아래의 공개 방법 id */
  methods: string[];
}

/** 방법군 나무. 공개 방법이 하나도 없는 방법군은 숨깁니다(M-9). parent가 null이면 맨 위부터 */
export function familyTree(parent: string | null): FamilyBranch[] {
  const catalog = getCatalog();
  const index = getIndex();
  const build = (id: string | null): FamilyBranch[] =>
    catalog.families
      .filter((f) => f.parent === id && catalog.methods.some((m) => m.status === 'published' && m.families.includes(f.id)))
      .map((f) => ({
        id: f.id,
        title: f.title,
        description: index.pages[f.id]?.description ?? '',
        url: f.url ?? '',
        families: build(f.id),
        methods: catalog.methods.filter((m) => m.status === 'published' && m.families[0] === f.id).map((m) => m.id),
      }));
  return build(parent);
}

export const publishedIn = (family: string): string[] => getCatalog().methods.filter((m) => m.status === 'published' && m.families[0] === family).map((m) => m.id);
