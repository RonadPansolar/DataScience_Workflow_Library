/**
 * 시퀀스 파일(*.dsl-sequence.json) 읽기·쓰기와 검사(로드맵 편집기 정책안 10.5, 24.5, 24.10의 12). Zod를 쓰므로 시퀀스 화면에서만 부릅니다.
 */
import { recipeSchema, sequenceSchema, type Recipe, type Sequence } from '@dsl/schema/extension';
import { checkExtension, type ExtensionFinding } from '@dsl/validate/extension';
import { DEFAULT_SEED, newSequenceId } from './sequence-new';
import { startSteps, type ExampleProfile } from '@dsl/validate/sequence';
import type { SequenceData } from './sequence-data';

const CHECK_FILE = 'content/roadmap/recipes/recipe-check.json';

/**
 * 레시피와 같은 규칙(Q)으로 봅니다. 시퀀스는 고칠 것이 있어도 저장하고 내보낼 수 있고, 화면은 알려 주기만 합니다(12.5).
 * 튜토리얼과 어휘처럼 라이브러리가 맡는 규칙(K)은 작업자가 고칠 수 없어 뺍니다.
 */
export function checkSequence(sequence: Sequence, data: SequenceData): ExtensionFinding[] {
  const recipe = { ...sequence, kind: 'dsl.recipe', id: 'recipe-check' };
  return checkExtension({ roadmap: data.roadmap, vocab: data.vocab, pages: data.pages, recipes: [{ file: CHECK_FILE, data: recipe }] }).findings.filter((finding) => finding.file === CHECK_FILE && finding.rule.startsWith('Q'));
}

const now = () => new Date().toISOString();

/** 레시피를 복제해 내 시퀀스로 시작합니다(설계 초안 5.4). */
export function fromRecipe(recipe: Recipe, data: SequenceData): Sequence {
  const { kind: _kind, id, basedOn, ...rest } = recipe;
  const at = now();
  return { kind: 'dsl.sequence', id: newSequenceId(), ...rest, createdAt: at, updatedAt: at, basedOn: { ...basedOn, ...(data.catalogRef ? { catalogRef: data.catalogRef } : {}), recipe: id } };
}

/** 필수 작업만 담은 빈 시퀀스 */
export function fromScratch(title: string, profile: ExampleProfile, data: SequenceData): Sequence {
  const at = now();
  return {
    kind: 'dsl.sequence',
    id: newSequenceId(),
    schemaVersion: 1,
    title,
    createdAt: at,
    updatedAt: at,
    basedOn: { roadmap: data.roadmap.id, roadmapVersion: data.roadmap.version, ...(data.catalogRef ? { catalogRef: data.catalogRef } : {}) },
    contexts: [],
    dataProfile: { target: { ...profile.target }, features: { ...profile.features }, missingRate: profile.missingRate },
    steps: startSteps(data.tasks),
    comparison: { strategy: 'full', seeds: [DEFAULT_SEED] },
  };
}

export function readSequence(text: string, data: SequenceData): { readonly sequence: Sequence } | { readonly errors: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { errors: ['JSON으로 읽을 수 없는 파일입니다.'] };
  }
  const kind = (value as { kind?: unknown } | null)?.kind;
  if (kind !== 'dsl.sequence' && kind !== 'dsl.recipe') return { errors: ['실험 시퀀스 파일(*.dsl-sequence.json)이 아닙니다.'] };
  const parsed = kind === 'dsl.recipe' ? recipeSchema.safeParse(value) : sequenceSchema.safeParse(value);
  if (!parsed.success) return { errors: ['파일의 모양이 맞지 않아 가져오지 않습니다.', ...parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.join('.') || '(전체)'} — ${issue.message}`)] };
  if (parsed.data.basedOn.roadmap !== data.roadmap.id) return { errors: [`다른 로드맵("${parsed.data.basedOn.roadmap}")의 시퀀스입니다.`] };
  return { sequence: parsed.data.kind === 'dsl.recipe' ? fromRecipe(parsed.data, data) : parsed.data };
}

/** 파일 이름에 쓸 수 없는 글자를 빼고 제목으로 이름을 짓습니다. */
export const sequenceFileName = (title: string): string => `${title.normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'sequence'}.dsl-sequence.json`;

/** 브라우저가 파일로 내려받기만 합니다. 밖으로 보내지 않습니다. */
export function downloadSequence(sequence: Sequence): string {
  const name = sequenceFileName(sequence.title);
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(sequence, null, 2)}\n`], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}
