'use client';
/**
 * 로드맵 엣지 부품(로드맵 편집기 정책안 5.2)
 *
 * 꺾은 선은 React Flow의 smoothstep을 그대로 쓰고, 앞 단계로 되돌아가는 판단 갈래(화면 데이터의 route: 'over')만
 * 출발 상자 왼쪽 틈으로 올라가 상자들 위로 지나 도착 단계 상자 위쪽으로 들어가게 그립니다.
 * 쓰는 쪽은 <ReactFlow edgeTypes={edgeTypes}>로 넣습니다. 넣지 않으면 그 선도 보통 꺾은 선으로 그려집니다.
 */
import { memo } from 'react';
import { BaseEdge, SmoothStepEdge, useInternalNode, type Edge, type EdgeProps, type SmoothStepPathOptions } from '@xyflow/react';
import { LAYOUT } from '@dsl/schema';

/** toFlowEdge가 위로 도는 갈래에 붙이는 표시 */
export interface OverRouteData extends Record<string, unknown> {
  readonly route: 'over';
  /** 상자 위 끝에서 길까지의 높이 */
  readonly lane: number;
}

const RADIUS = 12;

/** 가로·세로로만 꺾이는 점들을 모서리를 둥글린 SVG 경로로 잇습니다. */
export function roundedPath(points: readonly (readonly [number, number])[], radius = RADIUS): string {
  if (points.length === 0) return '';
  const [first] = points;
  let d = `M ${first![0]},${first![1]}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1]!;
    const [cx, cy] = points[i]!;
    const [nx, ny] = points[i + 1]!;
    const before = Math.hypot(cx - px, cy - py);
    const after = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(radius, before / 2, after / 2);
    if (r <= 0) {
      d += ` L ${cx},${cy}`;
      continue;
    }
    const ax = cx - ((cx - px) / before) * r;
    const ay = cy - ((cy - py) / before) * r;
    const bx = cx + ((nx - cx) / after) * r;
    const by = cy + ((ny - cy) / after) * r;
    d += ` L ${ax},${ay} Q ${cx},${cy} ${bx},${by}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L ${last[0]},${last[1]}`;
}

/** 위로 도는 갈래의 꺾임 점: 출발 → 출발 상자 왼쪽 틈 → 길 높이 → 도착 위 → 도착 */
export function overRoutePoints(
  source: { x: number; y: number },
  target: { x: number; y: number },
  boxLeft: number,
  lane: number,
): [number, number][] {
  // 상자 사이 틈(phaseGap)의 가운데보다 조금 상자 쪽. 앞 상자에서 이 상자로 들어오는 갈래(오른쪽 30px)와 겹치지 않습니다.
  const gutterX = Math.min(source.x, boxLeft) - LAYOUT.phaseGap / 2 + 5;
  const laneY = target.y - lane;
  return [
    [source.x, source.y],
    [gutterX, source.y],
    [gutterX, laneY],
    [target.x, laneY],
    [target.x, target.y],
  ];
}

function isOver(data: unknown): data is OverRouteData {
  return typeof data === 'object' && data !== null && (data as { route?: unknown }).route === 'over';
}

/** smoothstep 자리에 넣는 엣지: 위로 도는 갈래만 따로 그리고 나머지는 React Flow의 smoothstep 그대로 */
type StepEdgeProps = EdgeProps<Edge<Record<string, unknown>, 'smoothstep'>> & { readonly pathOptions?: SmoothStepPathOptions };

export const RoadmapStepEdge = memo(function RoadmapStepEdge(props: StepEdgeProps) {
  const source = useInternalNode(props.source);
  const box = useInternalNode(source?.parentId ?? props.source);
  if (!isOver(props.data)) return <SmoothStepEdge {...props} />;
  const boxLeft = box?.internals.positionAbsolute.x ?? props.sourceX - LAYOUT.taskInsetX;
  const points = overRoutePoints({ x: props.sourceX, y: props.sourceY }, { x: props.targetX, y: props.targetY }, boxLeft, props.data.lane);
  const [, , [gutterX], [targetX, laneY]] = points as [unknown, unknown, [number, number], [number, number], unknown];
  return (
    <BaseEdge
      id={props.id}
      path={roundedPath(points)}
      label={props.label}
      labelX={(gutterX + targetX) / 2}
      labelY={laneY}
      labelStyle={props.labelStyle}
      labelShowBg={props.labelShowBg}
      labelBgStyle={props.labelBgStyle}
      labelBgPadding={props.labelBgPadding}
      labelBgBorderRadius={props.labelBgBorderRadius}
      markerStart={props.markerStart}
      markerEnd={props.markerEnd}
      style={props.style}
      interactionWidth={props.interactionWidth}
    />
  );
});

/** <ReactFlow edgeTypes={edgeTypes}> */
export const edgeTypes = { smoothstep: RoadmapStepEdge } as const;
