import { Suspense } from 'react';
import type { Metadata } from 'next';
import { SequencePage } from '@/components/sequences/sequence-page';
import { getSequenceData } from '@/lib/sequence-data';

export const metadata: Metadata = {
  title: '실험 시퀀스',
  description: '레시피를 복제해 내 데이터와 방법에 맞게 순서를 고치고, 견줄 조합을 정해 파일로 내보냅니다',
};

export default function Page() {
  return (
    // main 랜드마크는 HomeLayout이 그리므로 여기서는 div를 씁니다.
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 md:px-6">
      <Suspense>
        <SequencePage data={getSequenceData()} />
      </Suspense>
    </div>
  );
}
