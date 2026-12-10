import { source } from '@/lib/source';
import { createFromSource } from 'fumadocs-core/search/server';

export const revalidate = false;

// 정적 내보내기용 검색 색인. 기본(multilingual) 모드는 유니코드 단어 분리로 한국어를 처리합니다.
export const { staticGET: GET } = createFromSource(source);
