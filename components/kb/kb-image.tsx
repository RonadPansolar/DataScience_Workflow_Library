import type { ReactNode } from 'react';

/**
 * 폭을 정한 이미지 (![[이름.png|대체 텍스트|600]] → remark-wiki가 이 컴포넌트로 감쌉니다)
 * 화면이 좁으면 본문 폭에 맞춰 줄어듭니다.
 */
export function KbImage({ width, children }: { width?: string | number; children: ReactNode }) {
  const w = Number(width);
  return (
    <span className="kb-image" style={Number.isFinite(w) && w > 0 ? { maxWidth: `${w}px` } : undefined}>
      {children}
    </span>
  );
}
