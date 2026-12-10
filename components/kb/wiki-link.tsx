import Link from 'next/link';
import type { ReactNode } from 'react';
import { getIndexPage } from '@/lib/kb-index';
import { TYPE_LABEL, STATUS_LABEL } from '@/lib/kb-schema';

/** [[id]] 링크. 마우스를 올리면 제목과 한 줄 설명을 보여 줍니다. */
export function WikiLink({ id, href, children }: { id: string; href: string; children: ReactNode }) {
  const page = getIndexPage(id);
  return (
    <span className="wikilink-wrap">
      <Link href={href} className="wikilink" data-kb-id={id}>
        {children}
      </Link>
      {page && (
        <span className="wikilink-card" role="tooltip">
          <span className="block font-semibold">
            {page.title}{' '}
            <span className="font-normal text-fd-muted-foreground">
              · {TYPE_LABEL[page.type]}
              {page.status !== 'published' ? ` · ${STATUS_LABEL[page.status]}` : ''}
            </span>
          </span>
          <span className="mt-1 block text-fd-muted-foreground">{page.description}</span>
        </span>
      )}
    </span>
  );
}
