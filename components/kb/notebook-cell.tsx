import { ServerCodeBlock } from 'fumadocs-ui/components/codeblock.rsc';
import { NotebookPen } from 'lucide-react';
import { getNotebookCells } from '@/lib/kb-index';

/**
 * 노트북의 라벨 셀을 코드와 실행 결과로 보여 줍니다. (정책: 코드·노트북 정책)
 *   <NotebookCell src="notebooks/pandas/pandas-missing-summary.ipynb#missing-table" />
 */
export async function NotebookCell({
  src,
  hideCode = false,
  hideOutput = false,
}: {
  src: string;
  hideCode?: boolean;
  hideOutput?: boolean;
}) {
  const cell = getNotebookCells()[src];
  if (!cell) {
    return (
      <p className="text-red-600">
        노트북 셀을 찾을 수 없습니다: <code>{src}</code>
      </p>
    );
  }
  const [file] = src.split('#');
  return (
    <figure className="not-prose my-6 overflow-hidden rounded-xl border border-fd-border bg-fd-card">
      <figcaption className="flex items-center gap-2 border-b border-fd-border px-4 py-2 text-xs text-fd-muted-foreground">
        <NotebookPen className="size-3.5" aria-hidden />
        <span className="truncate">{file.replace(/^notebooks\//, '')}</span>
        <span className="ms-auto font-mono">
          {cell.executionCount !== null ? `In [${cell.executionCount}]` : ''} · {cell.label}
        </span>
      </figcaption>
      {!hideCode && (
        <div className="[&_figure]:my-0 [&_figure]:rounded-none [&_figure]:border-0 [&_figure]:shadow-none">
          <ServerCodeBlock
            code={cell.code}
            lang="python"
            themes={{ light: 'github-light', dark: 'github-dark' }}
          />
        </div>
      )}
      {!hideOutput && cell.outputs.length > 0 && (
        <div className="space-y-3 border-t border-dashed border-fd-border px-4 py-3">
          <div className="text-[11px] font-medium text-fd-muted-foreground">실행 결과</div>
          {cell.outputs.map((out, i) => {
            if (out.kind === 'text') {
              return (
                <pre key={i} className="overflow-x-auto whitespace-pre text-[13px] leading-relaxed">
                  {out.text.trimEnd()}
                </pre>
              );
            }
            if (out.kind === 'html') {
              return (
                <div
                  key={i}
                  className="nb-html prose prose-sm max-w-none overflow-x-auto dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: out.html }}
                />
              );
            }
            if (out.kind === 'image') {
              const size = displaySize(out.data);
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={i}
                  src={`data:${out.mime};base64,${out.data}`}
                  alt={`${cell.label} 실행 결과 그림`}
                  width={size?.width}
                  height={size?.height}
                  className="mx-auto h-auto max-w-full rounded-md bg-white"
                />
              );
            }
            return (
              <pre
                key={i}
                className="overflow-x-auto rounded-md bg-red-500/10 p-3 text-[13px] leading-relaxed text-red-700 dark:text-red-300"
              >
                {out.traceback.trim() || `${out.ename}: ${out.evalue}`}
              </pre>
            );
          })}
        </div>
      )}
    </figure>
  );
}

/**
 * PNG 머리말에서 크기를 읽어 화면에 보일 크기를 정합니다.
 * 노트북 그림은 고해상도(가로 700px 이상)로 저장되므로 절반 크기로 보여 선명하게 합니다.
 */
function displaySize(base64: string): { width: number; height: number } | undefined {
  try {
    const head = Buffer.from(base64.slice(0, 44), 'base64');
    if (head.toString('ascii', 1, 4) !== 'PNG') return undefined;
    const w = head.readUInt32BE(16);
    const h = head.readUInt32BE(20);
    const scale = w >= 700 ? 0.5 : 1;
    return { width: Math.round(w * scale), height: Math.round(h * scale) };
  } catch {
    return undefined;
  }
}
