'use client';
/**
 * 내 연결선의 화살표 모양 고치기(로드맵 편집기 정책안 16.9, 24.3)
 *
 * 캔버스 위 손잡이는 공용 부품 @dsl/roadmap-ui/edge-editor를 그대로 쓰고, 이 파일은 끌지 않고 같은 일을 하는 패널입니다(WCAG 2.5.7):
 * 출발·도착 방향, 붙는 자리, 꺾이는 자리와 길이, 라벨 자리. 고친 모양은 다른 임시 편집처럼 이 탭에만 있고 한 번이 되돌리기 한 번입니다.
 * 내 연결선을 고를 때 처음 불러옵니다(24.9의 8).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useReactFlow } from '@xyflow/react';
import { useEdgeGeometry } from '@dsl/roadmap-ui';
import { EDGE_SIDES, EDGE_STEP, hasEdgeShape, isSideHorizontal, type EdgeShape, type EdgeSide } from '@dsl/schema/edge-shape';
import {
  addBend,
  canAddBend,
  canRemoveBend,
  fullShape,
  moveEnd,
  percentNear,
  removeBend,
  setBend,
  setLabelAt,
  setShift,
  shiftRange,
} from '@dsl/validate/edge-shape';
import { cn } from '@/lib/cn';
import type { ViewEdge } from '@/lib/roadmap-schema';

export { EdgeShapeHandles } from '@dsl/roadmap-ui/edge-editor';

const SIDE_LABEL: Readonly<Record<EdgeSide, string>> = { top: '위', right: '오른쪽', bottom: '아래', left: '왼쪽' };
const SIDE_ICON: Readonly<Record<EdgeSide, typeof ArrowUp>> = { top: ArrowUp, right: ArrowRight, bottom: ArrowDown, left: ArrowLeft };
const button = 'inline-flex h-8 items-center justify-center gap-1 rounded-md border border-fd-border px-2 text-xs hover:bg-fd-accent disabled:cursor-not-allowed disabled:opacity-40';

function Group({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-1">
      <div id={id} className="text-xs font-medium text-fd-muted-foreground">
        {label}
      </div>
      {children}
    </div>
  );
}

function Sides({ label, value, onPick }: { label: string; value: EdgeSide; onPick: (side: EdgeSide) => void }) {
  return (
    <Group label={label}>
      <div className="grid grid-cols-4 gap-1">
        {EDGE_SIDES.map((side) => {
          const Icon = SIDE_ICON[side];
          return (
            <button key={side} type="button" className={cn(button, 'px-1', value === side && 'border-teal-700 bg-teal-600/10 font-semibold')} aria-pressed={value === side} onClick={() => value !== side && onPick(side)}>
              <Icon className="size-3 shrink-0" aria-hidden />
              {SIDE_LABEL[side]}
            </button>
          );
        })}
      </div>
    </Group>
  );
}

/** 10px씩 옮기는 줄: 이름, 양쪽 화살표 단추 */
function Nudge({ name, horizontal, less, more, onMove }: { name: string; horizontal: boolean; less: boolean; more: boolean; onMove: (delta: number) => void }) {
  const [a, b] = horizontal ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  const A = SIDE_ICON[a];
  const B = SIDE_ICON[b];
  return (
    <div className="flex items-center gap-1 text-xs">
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <button type="button" className={cn(button, 'w-9 px-0')} disabled={!less} aria-label={`${name} ${SIDE_LABEL[a]}으로 ${EDGE_STEP}px`.replace('위으로', '위로').replace('아래으로', '아래로')} onClick={() => onMove(-EDGE_STEP)}>
        <A className="size-3.5" aria-hidden />
      </button>
      <button type="button" className={cn(button, 'w-9 px-0')} disabled={!more} aria-label={`${name} ${SIDE_LABEL[b]}으로 ${EDGE_STEP}px`.replace('위으로', '위로').replace('아래으로', '아래로')} onClick={() => onMove(EDGE_STEP)}>
        <B className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

export interface EdgeShapePanelProps {
  /** 지금 그려진 선(끄는 동안의 모양까지) */
  readonly edge: ViewEdge;
  /** 저장된 모양 */
  readonly shape: EdgeShape;
  readonly title: string;
  /** 키보드로 열었으면 패널로 포커스를 옮김 */
  readonly focusOnOpen: boolean;
  readonly onPreview: (shape: EdgeShape | null) => void;
  readonly onCommit: (shape: EdgeShape) => void;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

export function EdgeShapePanel({ edge, shape, title, focusOnOpen, onPreview, onCommit, onRemove, onClose }: EdgeShapePanelProps) {
  const geometry = useEdgeGeometry(edge);
  const { flowToScreenPosition } = useReactFlow();
  const heading = useRef<HTMLHeadingElement>(null);
  const labelId = useId();
  // 고른 선을 가리지 않는 쪽에 엽니다. 연 뒤에는 옮기지 않습니다.
  const [left] = useState(() => (geometry ? flowToScreenPosition(geometry.label).x > window.innerWidth * 0.55 : false));
  const [percent, setPercent] = useState<number | null>(null);
  useEffect(() => {
    if (focusOnOpen) heading.current?.focus();
  }, [focusOnOpen]);
  if (!geometry) return null;

  const full = fullShape(shape, geometry);
  const ends = [
    { end: 'from', name: '출발', side: geometry.fromSide, box: geometry.from, shift: full.fromShift ?? 0 },
    { end: 'to', name: '도착', side: geometry.toSide, box: geometry.to, shift: full.toShift ?? 0 },
  ] as const;
  const at = percent ?? shape.labelAt ?? percentNear(geometry.points, geometry.label);
  const commitLabel = () => {
    if (percent === null) return;
    setPercent(null);
    onCommit(setLabelAt(shape, percent));
  };

  return (
    <section
      aria-label="내 연결선 모양"
      data-testid="edge-shape-panel"
      className={cn('absolute top-3 z-20 max-h-[calc(100%-1.5rem)] w-[288px] overflow-y-auto rounded-xl border border-fd-border bg-fd-popover shadow-xl', left ? 'left-3' : 'right-3')}
    >
      <div className="flex items-start gap-2 border-b border-fd-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 ref={heading} tabIndex={-1} className="m-0 text-sm font-bold outline-none">
            내 연결선 모양
          </h2>
          <p className="m-0 text-xs text-fd-muted-foreground">
            {title}
            {edge.label ? ` · ${edge.label}` : ''}
          </p>
        </div>
        <button type="button" onClick={onClose} className="rounded-md p-1 text-fd-muted-foreground hover:bg-fd-accent" aria-label="모양 고치기 닫기">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="space-y-3 px-3 py-2.5">
        <p className="m-0 pb-1 text-xs text-fd-muted-foreground">선 위의 점과 막대를 끌거나, 아래 단추로 고칩니다.</p>
        {ends.map((e) => (
          <Sides key={e.end} label={`${e.name} 방향`} value={e.side} onPick={(side) => onCommit(moveEnd(shape, geometry, e.end, side))} />
        ))}
        <Group label="붙는 자리">
          {ends.map((e) => {
            const range = shiftRange(e.box, e.side);
            return (
              <Nudge
                key={e.end}
                name={`${e.name}점`}
                horizontal={!isSideHorizontal(e.side)}
                less={e.shift - EDGE_STEP >= range.min}
                more={e.shift + EDGE_STEP <= range.max}
                onMove={(d) => onCommit(setShift(full, e.end, e.shift + d))}
              />
            );
          })}
        </Group>
        <Group label="꺾이는 자리와 길이">
          {full.bends.map((value, i) => {
            const horizontal = ((i + 1) % 2 === 0) === isSideHorizontal(full.fromSide);
            return <Nudge key={i} name={`${i + 1}번째 ${horizontal ? '가로선' : '세로선'}`} horizontal={!horizontal} less more onMove={(d) => onCommit(setBend(full, geometry, i, value + d))} />;
          })}
          {full.bends.length === 0 && <p className="m-0 text-xs text-fd-muted-foreground">한 번만 꺾이는 선입니다. 꺾임을 더하면 자리를 고칠 수 있습니다.</p>}
          <div className="grid grid-cols-2 gap-1">
            <button type="button" className={button} disabled={!canAddBend(full)} onClick={() => onCommit(addBend(full, geometry))}>
              <Plus className="size-3.5" aria-hidden />
              꺾임 더하기
            </button>
            <button type="button" className={button} disabled={!canRemoveBend(full)} onClick={() => onCommit(removeBend(full, geometry))}>
              <Minus className="size-3.5" aria-hidden />
              꺾임 줄이기
            </button>
          </div>
        </Group>
        {edge.label && (
          <div className="space-y-1">
            <label htmlFor={labelId} className="block text-xs font-medium text-fd-muted-foreground">
              &quot;{edge.label}&quot; 글자 자리(출발 쪽 0 – 도착 쪽 100)
            </label>
            <input
              id={labelId}
              type="range"
              min={0}
              max={100}
              value={at}
              className="w-full accent-teal-700"
              onChange={(e) => {
                const next = Number(e.target.value);
                setPercent(next);
                onPreview(setLabelAt(shape, next));
              }}
              onPointerUp={commitLabel}
              onKeyUp={commitLabel}
              onBlur={commitLabel}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-1 border-t border-fd-border pt-2.5">
          <button type="button" className={button} disabled={!hasEdgeShape(shape)} onClick={() => onCommit({})}>
            <RotateCcw className="size-3.5" aria-hidden />
            자동 모양으로
          </button>
          <button type="button" className={cn(button, 'ms-auto text-red-700 dark:text-red-300')} onClick={onRemove}>
            <Trash2 className="size-3.5" aria-hidden />선 지우기
          </button>
        </div>
      </div>
    </section>
  );
}
