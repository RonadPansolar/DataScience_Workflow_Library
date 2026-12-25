import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { getIndex, isPublic, type IndexPage } from '@/lib/kb-index';
import {
  DOMAIN_LABEL,
  LEVEL_LABEL,
  PHASE_INFO,
  PHASES,
  STATUS_LABEL,
  TYPE_LABEL,
  type KbType,
  type Phase,
} from '@/lib/kb-schema';
import { Badge, LevelBadge, PhaseBadge, StatusBadge, TypeBadge } from './ui';

/**
 * 노션의 "링크된 데이터베이스 보기"에 해당하는 뷰 (정책: 뷰 정책)
 * 데이터는 kb-index.json에서 읽고, 뷰는 보여 주는 방식만 정합니다.
 *
 * <CollectionView collection="error" layout="table" filter={{ steps: "du-verify-data-quality" }}
 *   groupBy="library" sort="-occurred" columns={["title", "error_type", "resolved"]} />
 */
type Layout = 'table' | 'board' | 'gallery' | 'list';
type FilterValue = string | number | boolean | (string | number | boolean)[];

export interface CollectionViewProps {
  collection: KbType | 'all';
  layout?: Layout;
  filter?: Record<string, FilterValue>;
  groupBy?: string;
  sort?: string;
  columns?: string[];
  /** 작성 중(draft) 페이지도 보여 줄지. 기본값: 보여 주지 않음 (작성 현황 보드는 항상 보여 줌) */
  includeDrafts?: boolean;
  limit?: number;
  empty?: string;
}

const COLUMN_LABEL: Record<string, string> = {
  title: '제목',
  description: '설명',
  type: '유형',
  status: '상태',
  level: '난이도',
  phase: '단계',
  order: '순서',
  crisp_task: 'CRISP-DM 작업',
  outputs: '산출물',
  domain: '분야',
  library: '라이브러리',
  library_version: '버전',
  error_type: '에러 종류',
  error_message: '에러 메시지',
  resolved: '해결',
  occurred: '발생일',
  term_en: '영문',
  abbreviation: '약어',
  dataset: '데이터셋',
  duration_min: '예상 시간',
  tags: '태그',
  created: '작성일',
  theories: '관련 이론',
  steps: '관련 작업',
  code: '관련 코드',
};

function valueOf(page: IndexPage, field: string): unknown {
  if (field in page && field !== 'props' && field !== 'relations') {
    return (page as unknown as Record<string, unknown>)[field];
  }
  if (field in page.props) return page.props[field];
  if (field in page.relations) return page.relations[field];
  return undefined;
}

function matches(page: IndexPage, filter: Record<string, FilterValue>) {
  return Object.entries(filter).every(([field, expected]) => {
    const actual = valueOf(page, field);
    const wanted = Array.isArray(expected) ? expected : [expected];
    if (Array.isArray(actual)) return wanted.some((w) => (actual as unknown[]).includes(w));
    return wanted.some((w) => w === actual);
  });
}

function compare(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'ko');
}

const PHASE_RANK = Object.fromEntries(PHASES.map((p, i) => [p, i]));
const TYPE_RANK: Record<KbType, number> = { step: 0, guide: 1, theory: 2, code: 3, error: 4, term: 5, method: 6, family: 7, hub: 9 };

/** 기본 정렬: 작업 단계는 CRISP-DM 순서(단계 → order), 나머지는 유형별 제목 가나다순 */
function defaultCompare(a: IndexPage, b: IndexPage) {
  return (
    TYPE_RANK[a.type] - TYPE_RANK[b.type] ||
    (a.type === 'step' && b.type === 'step'
      ? (PHASE_RANK[a.props.phase as string] ?? 9) - (PHASE_RANK[b.props.phase as string] ?? 9) ||
        (a.props.order as number) - (b.props.order as number)
      : 0) ||
    a.title.localeCompare(b.title, 'ko')
  );
}

/** 표의 열 너비. 묶음마다 표가 따로 그려져도 열이 맞도록 고정합니다. 제목 열은 남는 폭을 씁니다. */
const COLUMN_WIDTH: Record<string, string> = {
  description: '45%',
  crisp_task: '24%',
  outputs: '30%',
  term_en: '28%',
  level: '4.5rem',
  status: '5.5rem',
  phase: '9rem',
  type: '6.5rem',
  domain: '7rem',
  library: '7rem',
  error_type: '11rem',
  resolved: '5rem',
  occurred: '7rem',
  created: '7rem',
  duration_min: '6rem',
};

function groupLabel(field: string, value: unknown) {
  if (value === undefined || value === null || value === '') return '분류 없음';
  if (field === 'phase') return PHASE_INFO[value as Phase]?.title ?? String(value);
  if (field === 'status') return STATUS_LABEL[value as keyof typeof STATUS_LABEL] ?? String(value);
  if (field === 'level') return LEVEL_LABEL[value as keyof typeof LEVEL_LABEL] ?? String(value);
  if (field === 'domain') return DOMAIN_LABEL[value as keyof typeof DOMAIN_LABEL] ?? String(value);
  if (field === 'type') return TYPE_LABEL[value as KbType] ?? String(value);
  if (field === 'resolved') return value ? '해결됨' : '미해결';
  return String(value);
}

function Cell({ page, field }: { page: IndexPage; field: string }): ReactNode {
  const pages = getIndex().pages;
  const v = valueOf(page, field);
  switch (field) {
    case 'title':
      return (
        <Link href={page.url} className="font-medium text-fd-foreground underline-offset-2 hover:underline">
          {page.title}
        </Link>
      );
    case 'status':
      return page.status === 'published' ? <span className="text-fd-muted-foreground">공개</span> : <StatusBadge status={page.status} />;
    case 'level':
      return <LevelBadge level={page.level} />;
    case 'phase':
      return v ? <PhaseBadge phase={v as Phase} /> : null;
    case 'type':
      return <TypeBadge type={page.type} />;
    case 'domain':
      return v ? DOMAIN_LABEL[v as keyof typeof DOMAIN_LABEL] : null;
    case 'resolved':
      return v ? <Badge tone="good">해결</Badge> : <Badge tone="bad">미해결</Badge>;
    case 'duration_min':
      return v ? `${v}분` : null;
    case 'error_type':
    case 'library':
      return v ? <code className="text-[0.8125rem]">{String(v)}</code> : null;
    case 'outputs':
    case 'tags':
      return (
        <span className="flex flex-wrap gap-1">
          {((v as string[]) ?? []).map((t) => (
            <Badge key={t} tone="outline">
              {t}
            </Badge>
          ))}
        </span>
      );
    case 'theories':
    case 'steps':
    case 'code':
      return (
        <span className="flex flex-wrap gap-x-2 gap-y-1">
          {((v as string[]) ?? []).map((id) =>
            pages[id] ? (
              <Link key={id} href={pages[id].url} className="underline-offset-2 hover:underline">
                {pages[id].title}
              </Link>
            ) : null,
          )}
        </span>
      );
    default:
      if (Array.isArray(v)) return v.join(', ');
      return v === undefined || v === null ? null : String(v);
  }
}

export function CollectionView({
  collection,
  layout = 'table',
  filter = {},
  groupBy,
  sort,
  columns,
  includeDrafts,
  limit,
  empty = '아직 공개된 페이지가 없습니다.',
}: CollectionViewProps) {
  const index = getIndex();
  const showDrafts = includeDrafts ?? layout === 'board';
  let rows = index.order
    .map((id) => index.pages[id])
    .filter((p) => p && p.type !== 'hub')
    .filter((p) => collection === 'all' || p.type === collection)
    .filter((p) => p.status !== 'deprecated')
    .filter((p) => showDrafts || isPublic(p))
    .filter((p) => matches(p, filter));

  if (sort) {
    const desc = sort.startsWith('-');
    const field = sort.replace(/^-/, '');
    rows = [...rows].sort((a, b) => (desc ? -1 : 1) * compare(valueOf(a, field), valueOf(b, field)) || defaultCompare(a, b));
  } else {
    rows = [...rows].sort(defaultCompare);
  }
  if (limit) rows = rows.slice(0, limit);

  if (rows.length === 0) {
    return <p className="rounded-lg border border-dashed border-fd-border p-4 text-sm text-fd-muted-foreground">{empty}</p>;
  }

  // 작성 현황 보드: status 열
  if (layout === 'board') {
    const statuses = ['draft', 'review', 'published'] as const;
    return (
      <div className="not-prose my-6 grid gap-3 md:grid-cols-3">
        {statuses.map((s) => {
          const items = rows.filter((r) => r.status === s);
          return (
            <section key={s} className="rounded-xl border border-fd-border bg-fd-muted/40 p-3">
              <h3 className="mb-2 flex items-center justify-between text-sm font-semibold">
                {STATUS_LABEL[s]}
                <span className="text-xs font-normal text-fd-muted-foreground">{items.length}개</span>
              </h3>
              <ul className="space-y-2">
                {items.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={p.url}
                      data-phase={p.props.phase as string | undefined}
                      className={cn(
                        'block rounded-lg border border-fd-border bg-fd-card px-3 py-2 text-sm hover:bg-fd-accent/60',
                        Boolean(p.props.phase) && 'border-l-4 border-l-[var(--phase)]',
                      )}
                    >
                      <span className="font-medium">{p.title}</span>
                      <span className="mt-0.5 block text-xs text-fd-muted-foreground">{TYPE_LABEL[p.type]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    );
  }

  // 묶음
  const groups: { key: string; label: string; rows: IndexPage[] }[] = [];
  if (groupBy) {
    const map = new Map<string, IndexPage[]>();
    for (const r of rows) {
      const v = valueOf(r, groupBy);
      const key = String(v ?? '');
      (map.get(key) ?? map.set(key, []).get(key)!).push(r);
    }
    const keys = [...map.keys()].sort((a, b) =>
      groupBy === 'phase' ? (PHASE_RANK[a] ?? 9) - (PHASE_RANK[b] ?? 9) : a.localeCompare(b, 'ko'),
    );
    for (const k of keys) {
      const sample = map.get(k)![0];
      groups.push({ key: k, label: groupLabel(groupBy, valueOf(sample, groupBy)), rows: map.get(k)! });
    }
  } else {
    groups.push({ key: '', label: '', rows });
  }

  const cols = columns ?? ['title', 'description'];

  return (
    <div className="not-prose my-6 space-y-6">
      {groups.map((g) => (
        <section key={g.key} data-phase={groupBy === 'phase' ? g.key : undefined}>
          {groupBy && (
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
              {groupBy === 'phase' ? <PhaseBadge phase={g.key as Phase} withEn /> : g.label}
              <span className="text-xs font-normal text-fd-muted-foreground">{g.rows.length}개</span>
            </h3>
          )}

          {layout === 'table' && (
            <div className="overflow-x-auto rounded-xl border border-fd-border">
              <table className="w-full min-w-[36rem] table-fixed border-collapse text-sm">
                <colgroup>
                  {cols.map((c) => (
                    <col key={c} style={COLUMN_WIDTH[c] ? { width: COLUMN_WIDTH[c] } : undefined} />
                  ))}
                </colgroup>
                <thead className="bg-fd-muted/60 text-left text-xs text-fd-muted-foreground">
                  <tr>
                    {cols.map((c) => (
                      <th key={c} className="truncate px-3 py-2 font-medium">
                        {COLUMN_LABEL[c] ?? c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((p) => (
                    <tr key={p.id} className={cn('border-t border-fd-border align-top', p.status === 'draft' && 'opacity-70')}>
                      {cols.map((c) => (
                        <td key={c} className={cn('break-words px-3 py-2', c === 'description' && 'text-fd-muted-foreground')}>
                          <Cell page={p} field={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {layout === 'gallery' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.rows.map((p) => (
                <Link
                  key={p.id}
                  href={p.url}
                  className="flex flex-col gap-2 rounded-xl border border-fd-border bg-fd-card p-4 hover:bg-fd-accent/60"
                >
                  <span className="font-semibold leading-snug">{p.title}</span>
                  <span className="text-sm leading-snug text-fd-muted-foreground">{p.description}</span>
                  <span className="mt-auto flex flex-wrap gap-1 pt-1">
                    {cols
                      .filter((c) => c !== 'title' && c !== 'description')
                      .map((c) => (
                        <span key={c} className="text-xs">
                          <Cell page={p} field={c} />
                        </span>
                      ))}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {layout === 'list' && (
            <ul className="divide-y divide-fd-border rounded-xl border border-fd-border">
              {g.rows.map((p) => (
                <li key={p.id} className={cn('px-4 py-3', p.status === 'draft' && 'opacity-70')}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={p.url} className="font-medium hover:underline">
                      {p.title}
                    </Link>
                    {cols
                      .filter((c) => c !== 'title' && c !== 'description')
                      .map((c) => (
                        <span key={c} className="text-xs">
                          <Cell page={p} field={c} />
                        </span>
                      ))}
                  </div>
                  <p className="mt-1 text-sm text-fd-muted-foreground">{p.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
