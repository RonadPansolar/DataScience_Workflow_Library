import fs from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { Map as MapIcon, NotebookPen } from 'lucide-react';
import type { IndexPage } from '@/lib/kb-index';
import { getIndex } from '@/lib/kb-index';
import { DOMAIN_LABEL, PHASE_INFO, type Phase } from '@/lib/kb-schema';
import { Badge, LevelBadge, PhaseBadge, StatusBadge, TypeBadge } from './ui';
import { CompleteToggle } from './complete-toggle';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <dt className="w-20 shrink-0 text-xs text-fd-muted-foreground">{label}</dt>
      <dd className="m-0 text-sm">{children}</dd>
    </div>
  );
}

/** 통제 어휘(content/roadmap/vocab.json)의 화면 이름 */
function vocabLabel(group: string, key: unknown) {
  const vocab = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'content/roadmap/vocab.json'), 'utf8')) as Record<string, { key: string; label: string }[]>;
  return vocab[group]?.find((v) => v.key === key)?.label ?? String(key);
}

/** 페이지 유형별 머리말 (속성을 노션의 속성 칸처럼 보여 줌) */
export function PageHeader({ page }: { page: IndexPage }) {
  const p = page.props;
  const pages = getIndex().pages;
  const phase = (p.phase as Phase | undefined) ?? undefined;

  return (
    <div className="not-prose mb-2 mt-1 space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {phase && <PhaseBadge phase={phase} withEn />}
        <TypeBadge type={page.type} />
        <LevelBadge level={page.level} />
        <StatusBadge status={page.status} />
        {page.tags.map((t) => (
          <Badge key={t} tone="outline">
            #{t}
          </Badge>
        ))}
      </div>

      {page.type !== 'hub' && page.type !== 'family' && (
        <dl className="m-0 space-y-1.5 rounded-xl border border-fd-border bg-fd-card/60 px-4 py-3">
          {page.type === 'step' && (
            <>
              <Row label="CRISP-DM">
                <span className="font-medium">{String(p.crisp_task)}</span>
                <span className="text-fd-muted-foreground"> · {phase ? PHASE_INFO[phase].en : ''} {String(p.order)}번째 작업</span>
              </Row>
              <Row label="산출물">
                <span className="flex flex-wrap gap-1">
                  {(p.outputs as string[]).map((o) => (
                    <Badge key={o} tone="outline">
                      {o}
                    </Badge>
                  ))}
                </span>
              </Row>
            </>
          )}
          {page.type === 'theory' && (
            <Row label="분야">{DOMAIN_LABEL[p.domain as keyof typeof DOMAIN_LABEL]}</Row>
          )}
          {page.type === 'code' && (
            <>
              <Row label="라이브러리">
                <code>{String(p.library)}</code>
                {p.library_version ? <span className="text-fd-muted-foreground"> {String(p.library_version)}</span> : null}
              </Row>
              {p.notebook ? (
                <Row label="노트북">
                  <span className="inline-flex items-center gap-1">
                    <NotebookPen className="size-3.5" aria-hidden />
                    <code className="text-xs">{String(p.notebook)}</code>
                  </span>
                </Row>
              ) : null}
            </>
          )}
          {page.type === 'error' && (
            <>
              <Row label="에러">
                <code>{String(p.error_type)}</code> <span className="text-fd-muted-foreground">({String(p.library)})</span>
              </Row>
              <Row label="메시지">
                <code className="break-all text-xs">{String(p.error_message)}</code>
              </Row>
              <Row label="환경">{String(p.environment)}</Row>
              <Row label="상태">
                {p.resolved ? <Badge tone="good">해결</Badge> : <Badge tone="bad">미해결</Badge>}
                <span className="text-fd-muted-foreground"> · 발생 {String(p.occurred)}</span>
              </Row>
            </>
          )}
          {page.type === 'term' && (
            <Row label="영문">
              {String(p.term_en)}
              {p.abbreviation ? <span className="text-fd-muted-foreground"> ({String(p.abbreviation)})</span> : null}
            </Row>
          )}
          {page.type === 'guide' && (
            <>
              <Row label="데이터셋">{String(p.dataset)}</Row>
              <Row label="예상 시간">{String(p.duration_min)}분</Row>
            </>
          )}
          {page.type === 'method' && (
            <Row label="역할">
              {vocabLabel('roles', p.role)}
              {p.problem ? <span className="text-fd-muted-foreground"> · {vocabLabel('problems', p.problem)}</span> : null}
            </Row>
          )}
          {page.aliases.length > 0 && <Row label="다른 이름">{page.aliases.join(', ')}</Row>}
          {page.replaced_by && pages[page.replaced_by] && (
            <Row label="대체 문서">
              <Link href={pages[page.replaced_by].url} className="underline">
                {pages[page.replaced_by].title}
              </Link>
            </Row>
          )}
        </dl>
      )}

      {page.type === 'step' && (
        <div className="flex flex-wrap gap-2">
          <CompleteToggle id={page.id} />
          <Link
            href={`/roadmap?focus=${page.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-fd-border bg-fd-card px-3 text-sm font-medium hover:bg-fd-accent"
          >
            <MapIcon className="size-4" aria-hidden />
            로드맵에서 보기
          </Link>
        </div>
      )}
    </div>
  );
}
