import Link from 'next/link';
import type { ReactNode } from 'react';
import { Quote, ArrowUpRight } from 'lucide-react';
import { TYPE_LABEL, type KbType } from '@/lib/kb-schema';

/**
 * 삽입 인용 상자 (remark-wiki 플러그인이 ![[id#블록]] 자리에 넣습니다)
 * 노션의 동기화 블록처럼 원본만 고치면 모든 인용 위치가 바뀝니다.
 */
export function Embed({
  title,
  kind,
  href,
  children,
}: {
  source: string;
  block: string;
  title: string;
  kind: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <aside className="my-6 rounded-xl border border-fd-border border-l-4 border-l-fd-primary/60 bg-fd-card px-5 py-4 shadow-sm">
      <div className="not-prose mb-2 flex flex-wrap items-center gap-1.5 text-xs text-fd-muted-foreground">
        <Quote className="size-3.5" aria-hidden />
        <span>인용 · {TYPE_LABEL[kind as KbType] ?? kind}</span>
        <Link
          href={href}
          className="inline-flex items-center gap-0.5 font-semibold text-fd-foreground hover:underline"
        >
          {title}
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
        <span className="ms-auto">원본에서 수정하면 이곳도 바뀝니다</span>
      </div>
      <div className="kb-embed">{children}</div>
    </aside>
  );
}
