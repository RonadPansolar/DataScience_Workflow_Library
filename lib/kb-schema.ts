/**
 * 지식 베이스 속성 스키마 (정책: "페이지 유형과 속성 스키마")
 *
 * - Fumadocs MDX(lib/source.tsx)와 빌드 스크립트(scripts/build-index.ts)가 같은 스키마를 씁니다.
 * - 파일 경로로 유형을 정하고, 유형마다 추가 속성을 검증합니다.
 */
import { z } from 'zod';
import { pageSchema } from 'fumadocs-core/source/schema';

/* ------------------------------------------------------------------ */
/* CRISP-DM 단계                                                        */
/* ------------------------------------------------------------------ */

export const PHASES = ['bu', 'du', 'dp', 'mo', 'ev', 'de'] as const;
export type Phase = (typeof PHASES)[number];

export const PHASE_INFO: Record<
  Phase,
  { folder: string; title: string; en: string; color: string; summary: string }
> = {
  bu: {
    folder: 'business-understanding',
    title: '비즈니스 이해',
    en: 'Business Understanding',
    color: 'sky',
    summary: '무엇을 왜 분석하는지 정하고 성공 기준을 세웁니다.',
  },
  du: {
    folder: 'data-understanding',
    title: '데이터 이해',
    en: 'Data Understanding',
    color: 'teal',
    summary: '데이터를 모으고 구조·분포·품질을 확인합니다.',
  },
  dp: {
    folder: 'data-preparation',
    title: '데이터 준비',
    en: 'Data Preparation',
    color: 'amber',
    summary: '분석에 쓸 데이터를 고르고 정제·변환·통합합니다.',
  },
  mo: {
    folder: 'modeling',
    title: '모델링',
    en: 'Modeling',
    color: 'violet',
    summary: '기법을 고르고 검증 방법을 설계해 모델을 만듭니다.',
  },
  ev: {
    folder: 'evaluation',
    title: '평가',
    en: 'Evaluation',
    color: 'rose',
    summary: '모델이 비즈니스 목표를 달성하는지 판단합니다.',
  },
  de: {
    folder: 'deployment',
    title: '배포',
    en: 'Deployment',
    color: 'emerald',
    summary: '결과를 현업에 적용하고 운영·회고 계획을 세웁니다.',
  },
};

/* ------------------------------------------------------------------ */
/* 페이지 유형                                                          */
/* ------------------------------------------------------------------ */

/** 정책의 6개 유형 + 컬렉션·단계 개요 페이지(index.mdx)를 위한 hub */
export const KB_TYPES = ['step', 'theory', 'code', 'error', 'term', 'guide', 'hub'] as const;
export type KbType = (typeof KB_TYPES)[number];

/** 유형 → 컬렉션 폴더 (content/kb/<폴더>) */
export const TYPE_FOLDER: Record<Exclude<KbType, 'hub'>, string> = {
  step: 'steps',
  theory: 'theory',
  code: 'code',
  error: 'errors',
  term: 'glossary',
  guide: 'guides',
};

export const TYPE_LABEL: Record<KbType, string> = {
  step: '작업 단계',
  theory: '이론',
  code: '코드 레시피',
  error: '에러 복기',
  term: '용어',
  guide: '튜토리얼',
  hub: '개요',
};

export const STATUS_LABEL = {
  draft: '작성 중',
  review: '검수 중',
  published: '공개',
  deprecated: '폐기 예정',
} as const;

export const LEVEL_LABEL = {
  beginner: '입문',
  intermediate: '중급',
  advanced: '고급',
} as const;

export const THEORY_DOMAINS = [
  'business',
  'statistics',
  'preprocessing',
  'visualization',
  'modeling',
  'evaluation',
] as const;

export const DOMAIN_LABEL: Record<(typeof THEORY_DOMAINS)[number], string> = {
  business: '비즈니스·기획',
  statistics: '통계',
  preprocessing: '전처리',
  visualization: '시각화',
  modeling: '모델링',
  evaluation: '평가',
};

/* ------------------------------------------------------------------ */
/* 공통 필드                                                            */
/* ------------------------------------------------------------------ */

export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const id = z
  .string()
  .min(3)
  .max(60)
  .regex(ID_PATTERN, 'ID는 영문 소문자, 숫자, 하이픈만 쓸 수 있습니다');

const idList = z.array(id).default([]);

/** YAML 날짜(Date)나 문자열을 'YYYY-MM-DD' 문자열로 맞춥니다. */
const dateString = z
  .union([z.string(), z.date()])
  .transform((v) => (typeof v === 'string' ? v : v.toISOString().slice(0, 10)))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜는 YYYY-MM-DD 형식입니다'));

export const statusSchema = z.enum(['draft', 'review', 'published', 'deprecated']);
export const levelSchema = z.enum(['beginner', 'intermediate', 'advanced']);

function commonFields(fileId: string) {
  return {
    id: id.refine((v) => v === fileId, {
      message: `id는 파일 이름(${fileId})과 같아야 합니다`,
    }),
    title: z.string().min(1),
    description: z.string().min(1).max(80, 'description은 80자 이내로 씁니다'),
    status: statusSchema,
    level: levelSchema.optional(),
    tags: z.array(z.string()).default([]),
    aliases: z.array(z.string()).default([]),
    cover: z.string().optional(),
    created: dateString,
    former_ids: idList,
    replaced_by: id.optional(),
  };
}

/* ------------------------------------------------------------------ */
/* 유형별 스키마                                                        */
/* ------------------------------------------------------------------ */

export function stepSchema(fileId: string) {
  return pageSchema.extend({
    ...commonFields(fileId),
    type: z.literal('step'),
    phase: z.enum(PHASES),
    order: z.number().int().min(1).max(9),
    crisp_task: z.string().min(1),
    outputs: z.array(z.string()).min(1),
    theories: idList,
    code: idList,
  });
}

const sourceItem = z.union([
  z.string().url(),
  z.object({ title: z.string(), url: z.string().url() }),
]);

export function theorySchema(fileId: string) {
  return pageSchema.extend({
    ...commonFields(fileId),
    type: z.literal('theory'),
    domain: z.enum(THEORY_DOMAINS),
    sources: z.array(sourceItem).default([]),
    prerequisites: idList,
  });
}

export function codeSchema(fileId: string) {
  return pageSchema.extend({
    ...commonFields(fileId),
    type: z.literal('code'),
    library: z.string().min(1),
    library_version: z.string().optional(),
    notebook: z
      .string()
      .regex(/^notebooks\/.+\.ipynb#[a-z0-9-]+$/, 'notebook은 "notebooks/경로.ipynb#라벨" 형식입니다')
      .optional(),
    browser_runnable: z.boolean().optional(),
    theories: idList,
  });
}

export function errorSchema(fileId: string) {
  return pageSchema.extend({
    ...commonFields(fileId),
    type: z.literal('error'),
    library: z.string().min(1),
    error_type: z.string().min(1),
    error_message: z.string().min(1),
    environment: z.string().min(1),
    occurred: dateString,
    resolved: z.boolean(),
    steps: idList,
    code: idList,
  });
}

export function termSchema(fileId: string) {
  return pageSchema.extend({
    ...commonFields(fileId),
    type: z.literal('term'),
    term_en: z.string().min(1),
    abbreviation: z.string().optional(),
    theory: id.optional(),
  });
}

export function guideSchema(fileId: string) {
  return pageSchema.extend({
    ...commonFields(fileId),
    type: z.literal('guide'),
    dataset: z.string().min(1),
    duration_min: z.number().int().positive(),
    steps: idList,
  });
}

/** 컬렉션·단계 개요 페이지(index.mdx) */
export const hubSchema = pageSchema.extend({
  id: id.optional(),
  type: z.literal('hub'),
  title: z.string().min(1),
  description: z.string().min(1),
  status: statusSchema.default('published'),
  phase: z.enum(PHASES).optional(),
  tags: z.array(z.string()).default([]),
  aliases: z.array(z.string()).default([]),
});

/* ------------------------------------------------------------------ */
/* 경로 → 스키마                                                        */
/* ------------------------------------------------------------------ */

export type SchemaKind = Exclude<KbType, 'hub'> | 'hub';

/** content/kb 기준 경로(또는 프로젝트 루트 기준 경로)로 유형을 정합니다. */
export function kindForPath(filePath: string): SchemaKind {
  const normalized = filePath.replace(/\\/g, '/');
  const rel = normalized.includes('content/kb/')
    ? normalized.slice(normalized.indexOf('content/kb/') + 'content/kb/'.length)
    : normalized;
  const segments = rel.split('/');
  const file = segments[segments.length - 1];
  if (file === 'index.mdx' || file === 'index.md') return 'hub';
  const folder = segments[0];
  const entry = (Object.entries(TYPE_FOLDER) as [Exclude<KbType, 'hub'>, string][]).find(
    ([, f]) => f === folder,
  );
  if (!entry) {
    throw new Error(
      `[KB] ${filePath}: 알 수 없는 컬렉션 폴더 "${folder}" (steps, theory, code, errors, glossary, guides 중 하나여야 합니다)`,
    );
  }
  return entry[0];
}

export function fileIdOf(filePath: string) {
  const file = filePath.replace(/\\/g, '/').split('/').pop() ?? '';
  return file.replace(/\.mdx?$/, '');
}

export function schemaForPath(filePath: string) {
  const kind = kindForPath(filePath);
  const fileId = fileIdOf(filePath);
  switch (kind) {
    case 'step':
      return stepSchema(fileId);
    case 'theory':
      return theorySchema(fileId);
    case 'code':
      return codeSchema(fileId);
    case 'error':
      return errorSchema(fileId);
    case 'term':
      return termSchema(fileId);
    case 'guide':
      return guideSchema(fileId);
    case 'hub':
      return hubSchema;
  }
}

export type StepData = z.output<ReturnType<typeof stepSchema>>;
export type TheoryData = z.output<ReturnType<typeof theorySchema>>;
export type CodeData = z.output<ReturnType<typeof codeSchema>>;
export type ErrorData = z.output<ReturnType<typeof errorSchema>>;
export type TermData = z.output<ReturnType<typeof termSchema>>;
export type GuideData = z.output<ReturnType<typeof guideSchema>>;
export type HubData = z.output<typeof hubSchema>;
export type KbFrontmatter =
  | StepData
  | TheoryData
  | CodeData
  | ErrorData
  | TermData
  | GuideData
  | HubData;
