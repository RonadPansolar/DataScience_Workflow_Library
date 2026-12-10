import Link from 'next/link';
import { Callout } from 'fumadocs-ui/components/callout';
import type { IndexPage } from '@/lib/kb-index';
import { getIndex } from '@/lib/kb-index';

export function StatusNotice({ page }: { page: IndexPage }) {
  if (page.status === 'draft') {
    return (
      <Callout type="warn" title="작성 중인 페이지입니다">
        속성(단계, 산출물, 관계)만 채워 둔 상태입니다. 본문은 템플릿 순서에 맞춰 채워 나갈 예정입니다.
      </Callout>
    );
  }
  if (page.status === 'review') {
    return (
      <Callout type="info" title="검수 중인 페이지입니다">
        자동 검사는 통과했고, 검수 체크리스트를 확인하는 중입니다.
      </Callout>
    );
  }
  if (page.status === 'deprecated') {
    const target = page.replaced_by ? getIndex().pages[page.replaced_by] : undefined;
    return (
      <Callout type="error" title="더 이상 갱신하지 않는 페이지입니다">
        {target ? (
          <>
            대신 <Link href={target.url}>{target.title}</Link> 페이지를 보세요.
          </>
        ) : (
          '대체 페이지를 준비 중입니다.'
        )}
      </Callout>
    );
  }
  return null;
}
