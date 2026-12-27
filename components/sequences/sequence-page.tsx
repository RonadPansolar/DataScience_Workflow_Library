'use client';
import dynamic from 'next/dynamic';
import type { SequenceData } from '@/lib/sequence-data';

/** 작성기는 이 화면을 열 때 받습니다. 메뉴의 링크가 미리 받는 것은 이 작은 껍데기뿐이라 다른 화면의 첫 묶음이 커지지 않습니다. */
const SequenceApp = dynamic(() => import('./sequence-app').then((mod) => mod.SequenceApp), {
  ssr: false,
  loading: () => <div className="h-96 animate-pulse rounded-2xl border border-fd-border bg-fd-muted/40" />,
});

export const SequencePage = ({ data }: { data: SequenceData }) => <SequenceApp data={data} />;
