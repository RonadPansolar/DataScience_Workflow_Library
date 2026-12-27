import type { ReactNode } from 'react';
import { getIndexPage } from '@/lib/kb-index';
import { TYPE_LABEL, STATUS_LABEL } from '@/lib/kb-schema';
import { LinkCard } from './link-card';

/** [[id]] 링크. 마우스를 올리면 제목과 한 줄 설명을 보여 줍니다. */
export function WikiLink({ id, href, children }: { id: string; href: string; children: ReactNode }) {
  const page = getIndexPage(id);
  return (
    <LinkCard
      id={id}
      href={href}
      title={page?.title}
      note={page ? `${TYPE_LABEL[page.type]}${page.status !== 'published' ? ` · ${STATUS_LABEL[page.status]}` : ''}` : undefined}
      description={page?.description}
    >
      {children}
    </LinkCard>
  );
}
