'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useTheme } from 'next-themes';

/**
 * Mermaid 흐름도 (```mermaid 코드 블록 → remarkMdxMermaid가 <Mermaid chart>로 바꿈)
 * Obsidian 미리보기와 사이트에서 같은 그림이 보입니다. mermaid 부품은 이 그림이 있는 페이지에서만 불러옵니다.
 */
export function Mermaid({ chart }: { chart: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { resolvedTheme } = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          fontFamily: 'inherit',
          theme: resolvedTheme === 'dark' ? 'dark' : 'default',
        });
        const { svg, bindFunctions } = await mermaid.render(`mermaid-${id}`, chart);
        if (cancelled || !ref.current) return;
        ref.current.innerHTML = svg;
        bindFunctions?.(ref.current);
        setError(null);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [chart, id, resolvedTheme]);

  if (error) {
    return (
      <div className="my-4 rounded-lg border border-red-500/40 bg-red-500/5 p-3 text-sm">
        <p className="m-0 font-semibold">흐름도를 그리지 못했습니다</p>
        <pre className="mt-2 whitespace-pre-wrap text-xs">{error}</pre>
      </div>
    );
  }
  return <div ref={ref} className="kb-mermaid not-prose my-6 flex justify-center overflow-x-auto" role="img" aria-label="흐름도" />;
}
