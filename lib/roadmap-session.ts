'use client';
/**
 * 로드맵 임시 편집 (사용자 결정 2026-12-10)
 *
 * - 사용자는 자기 작업에 맞게 로드맵을 임시로 고칠 수 있습니다: 노드 옮기기, 작업 숨기기, 내 연결선 긋기.
 * - 고친 내용은 이 브라우저 탭의 sessionStorage에만 있습니다. 탭(세션)을 닫고 다시 오면 기본 로드맵으로 돌아갑니다.
 * - 원본 데이터(content/roadmap/crisp-dm.json)와 빌드 결과는 절대 바꾸지 않습니다. 기본 로드맵은 관리자가
 *   관리자용 서비스로 갱신한 내용으로 고정됩니다.
 * - 되돌리기(Undo)·다시 실행(Redo)·초기화(Reset)를 지원합니다. 초기화도 한 번의 편집이라 되돌릴 수 있습니다.
 *
 * sessionStorage 키 "dsl:roadmap:crisp-dm:session"
 *   { schema, roadmapVersion, past: Edit[], present: Edit, future: Edit[] }
 * 완료 체크(진행 기록)는 편집이 아니므로 여기가 아니라 lib/progress.ts(localStorage)에 남습니다.
 */
import { useCallback, useSyncExternalStore } from 'react';

export const SESSION_KEY = 'dsl:roadmap:crisp-dm:session';
const SCHEMA = 1;
/** 되돌리기 기록은 최근 100번까지 */
export const HISTORY_LIMIT = 100;

export interface SessionPosition {
  x: number;
  y: number;
  /** 옮길 당시의 부모(단계) 노드 id. 없으면 '' */
  p: string;
}

export interface CustomEdge {
  id: string;
  from: string;
  to: string;
}

export interface RoadmapEdit {
  /** 옮긴 노드의 위치 (부모 기준 상대 좌표) */
  positions: Record<string, SessionPosition>;
  /** 숨긴 노드 id */
  hidden: string[];
  /** 사용자가 그은 연결선 */
  edges: CustomEdge[];
}

interface Stored {
  schema: number;
  roadmapVersion: number;
  past: RoadmapEdit[];
  present: RoadmapEdit;
  future: RoadmapEdit[];
}

export const EMPTY_EDIT: RoadmapEdit = Object.freeze({ positions: {}, hidden: [], edges: [] }) as RoadmapEdit;

const EMPTY: Stored = Object.freeze({
  schema: SCHEMA,
  roadmapVersion: 0,
  past: [],
  present: EMPTY_EDIT,
  future: [],
}) as Stored;

let storageOk = true;
let memory: Stored = EMPTY;
let lastRaw: string | null | undefined;
let lastParsed: Stored = EMPTY;
const listeners = new Set<() => void>();

function sanitizeEdit(e: unknown): RoadmapEdit {
  if (!e || typeof e !== 'object') return EMPTY_EDIT;
  const d = e as Partial<RoadmapEdit>;
  const positions: Record<string, SessionPosition> = {};
  if (d.positions && typeof d.positions === 'object') {
    for (const [id, p] of Object.entries(d.positions)) {
      if (p && typeof p.x === 'number' && typeof p.y === 'number') positions[id] = { x: p.x, y: p.y, p: typeof p.p === 'string' ? p.p : '' };
    }
  }
  return {
    positions,
    hidden: Array.isArray(d.hidden) ? d.hidden.filter((v): v is string => typeof v === 'string') : [],
    edges: Array.isArray(d.edges)
      ? d.edges.filter((v): v is CustomEdge => !!v && typeof v.id === 'string' && typeof v.from === 'string' && typeof v.to === 'string')
      : [],
  };
}

function parse(raw: string | null): Stored {
  if (!raw) return EMPTY;
  try {
    const d = JSON.parse(raw) as Partial<Stored>;
    if (d.schema !== SCHEMA) return EMPTY;
    return {
      schema: SCHEMA,
      roadmapVersion: typeof d.roadmapVersion === 'number' ? d.roadmapVersion : 0,
      past: Array.isArray(d.past) ? d.past.map(sanitizeEdit) : [],
      present: sanitizeEdit(d.present),
      future: Array.isArray(d.future) ? d.future.map(sanitizeEdit) : [],
    };
  } catch {
    return EMPTY;
  }
}

function getSnapshot(): Stored {
  if (!storageOk) return memory;
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    storageOk = false;
    return memory;
  }
  if (raw === lastRaw) return lastParsed;
  lastRaw = raw;
  lastParsed = parse(raw);
  return lastParsed;
}

const getServerSnapshot = () => EMPTY;

function write(next: Stored) {
  memory = next;
  if (storageOk) {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
    } catch {
      storageOk = false;
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isEmptyEdit = (e: RoadmapEdit) => Object.keys(e.positions).length === 0 && e.hidden.length === 0 && e.edges.length === 0;

export function useRoadmapSession(roadmapVersion: number) {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const current = s.roadmapVersion === roadmapVersion ? s : { ...EMPTY, roadmapVersion };

  /** 편집 한 번을 기록합니다. (이전 상태는 되돌리기 기록으로, 다시 실행 기록은 비움) */
  const apply = useCallback(
    (change: (prev: RoadmapEdit) => RoadmapEdit) => {
      const cur = getSnapshot();
      const base = cur.roadmapVersion === roadmapVersion ? cur : { ...EMPTY, roadmapVersion };
      const next = change(base.present);
      if (JSON.stringify(next) === JSON.stringify(base.present)) return;
      write({
        schema: SCHEMA,
        roadmapVersion,
        past: [...base.past, base.present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
      });
    },
    [roadmapVersion],
  );

  const undo = useCallback(() => {
    const cur = getSnapshot();
    if (cur.roadmapVersion !== roadmapVersion || cur.past.length === 0) return false;
    write({
      ...cur,
      past: cur.past.slice(0, -1),
      present: cur.past[cur.past.length - 1],
      future: [cur.present, ...cur.future].slice(0, HISTORY_LIMIT),
    });
    return true;
  }, [roadmapVersion]);

  const redo = useCallback(() => {
    const cur = getSnapshot();
    if (cur.roadmapVersion !== roadmapVersion || cur.future.length === 0) return false;
    write({
      ...cur,
      past: [...cur.past, cur.present].slice(-HISTORY_LIMIT),
      present: cur.future[0],
      future: cur.future.slice(1),
    });
    return true;
  }, [roadmapVersion]);

  /** 기본 로드맵으로. 되돌리기로 복구할 수 있습니다. */
  const reset = useCallback(() => {
    const cur = getSnapshot();
    const base = cur.roadmapVersion === roadmapVersion ? cur : { ...EMPTY, roadmapVersion };
    if (isEmptyEdit(base.present)) return false;
    apply(() => EMPTY_EDIT);
    return true;
  }, [apply, roadmapVersion]);

  return {
    edit: current.present,
    canUndo: current.past.length > 0,
    canRedo: current.future.length > 0,
    isModified: !isEmptyEdit(current.present),
    apply,
    undo,
    redo,
    reset,
  };
}
