/**
 * Jupyter 노트북에서 라벨 붙은 셀을 꺼냅니다. (정책: 코드·노트북·미디어 정책)
 * 셀 첫 줄에 `#| label: 이름` 을 적은 셀만 인용할 수 있습니다. (MyST 방식과 같은 문법)
 */
import fs from 'node:fs';

export type CellOutput =
  | { kind: 'text'; text: string }
  | { kind: 'html'; html: string }
  | { kind: 'image'; mime: string; data: string }
  | { kind: 'error'; ename: string; evalue: string; traceback: string };

export interface NotebookCell {
  label: string;
  code: string;
  outputs: CellOutput[];
  executionCount: number | null;
}

interface RawCell {
  cell_type: string;
  source: string | string[];
  outputs?: RawOutput[];
  execution_count?: number | null;
}

interface RawOutput {
  output_type: string;
  text?: string | string[];
  name?: string;
  data?: Record<string, string | string[]>;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

const LABEL_LINE = /^#\|\s*label:\s*([a-z0-9-]+)\s*$/;

const join = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join('') : (v ?? ''));

// ANSI 색 코드 제거 (에러 traceback)
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');

export function readNotebookCells(filePath: string): Record<string, NotebookCell> {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { cells: RawCell[] };
  const result: Record<string, NotebookCell> = {};

  for (const cell of raw.cells) {
    if (cell.cell_type !== 'code') continue;
    const source = join(cell.source);
    const lines = source.split('\n');
    const m = lines[0]?.match(LABEL_LINE);
    if (!m) continue;
    const label = m[1];
    const code = lines.slice(1).join('\n').replace(/^\n+/, '').trimEnd();

    const outputs: CellOutput[] = [];
    for (const out of cell.outputs ?? []) {
      if (out.output_type === 'stream') {
        outputs.push({ kind: 'text', text: join(out.text) });
      } else if (out.output_type === 'execute_result' || out.output_type === 'display_data') {
        const data = out.data ?? {};
        if (data['image/png']) {
          outputs.push({ kind: 'image', mime: 'image/png', data: join(data['image/png']).trim() });
        } else if (data['text/html']) {
          outputs.push({ kind: 'html', html: join(data['text/html']) });
        } else if (data['text/plain']) {
          outputs.push({ kind: 'text', text: join(data['text/plain']) });
        }
      } else if (out.output_type === 'error') {
        outputs.push({
          kind: 'error',
          ename: out.ename ?? 'Error',
          evalue: out.evalue ?? '',
          traceback: stripAnsi((out.traceback ?? []).join('\n')),
        });
      }
    }
    result[label] = { label, code, outputs, executionCount: cell.execution_count ?? null };
  }
  return result;
}
