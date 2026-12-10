import type { ReactNode } from 'react';

/** 인용 가능한 블록. 다른 페이지에서 ![[이 페이지-id#블록-id]]로 삽입할 수 있습니다. */
export function Block({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="kb-block" data-block={id}>
      {children}
    </div>
  );
}
