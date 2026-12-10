'use client';
/**
 * 사용자 상태 저장 (정책: 로드맵 "사용자 상태 저장")
 * localStorage 키 "dsl:roadmap:crisp-dm"
 * { schema, roadmapVersion, completed, positions, updatedAt }
 * 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서도 화면은 그대로 동작합니다.
 */
import { useCallback, useSyncExternalStore } from 'react';

export const STORAGE_KEY = 'dsl:roadmap:crisp-dm';
export const VIEWPORT_KEY = 'dsl:roadmap:crisp-dm:viewport';
export const SCHEMA_VERSION = 1;

export interface SavedPosition {
  x: number;
  y: number;
  /** 저장 당시의 소속 단계 (소속이 바뀌면 위치를 버립니다) */
  p?: string;
}

export interface SavedState {
  schema: number;
  roadmapVersion: number;
  completed: string[];
  positions: Record<string, SavedPosition>;
  updatedAt: string;
}

const EMPTY: SavedState = Object.freeze({
  schema: SCHEMA_VERSION,
  roadmapVersion: 0,
  completed: [],
  positions: {},
  updatedAt: '',
}) as SavedState;

let storageOk = true;
let memory: SavedState | null = null;
let lastRaw: string | null | undefined;
let lastParsed: SavedState = EMPTY;
const listeners = new Set<() => void>();

/** 이전 형식을 현재 형식으로 바꿉니다. (형식을 바꾸면 여기에 변환을 추가) */
function migrate(data: unknown): SavedState {
  if (!data || typeof data !== 'object') return EMPTY;
  const d = data as Partial<SavedState>;
  return {
    schema: SCHEMA_VERSION,
    roadmapVersion: typeof d.roadmapVersion === 'number' ? d.roadmapVersion : 0,
    completed: Array.isArray(d.completed) ? d.completed.filter((v) => typeof v === 'string') : [],
    positions: d.positions && typeof d.positions === 'object' ? d.positions : {},
    updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : '',
  };
}

function getSnapshot(): SavedState {
  if (!storageOk) return memory ?? EMPTY;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    storageOk = false;
    return memory ?? EMPTY;
  }
  if (raw === lastRaw) return lastParsed;
  lastRaw = raw;
  try {
    lastParsed = raw ? migrate(JSON.parse(raw)) : EMPTY;
  } catch {
    lastParsed = EMPTY;
  }
  return lastParsed;
}

function getServerSnapshot(): SavedState {
  return EMPTY;
}

function localTimestamp() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}:${pad(d.getSeconds())}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

function write(next: Omit<SavedState, 'updatedAt' | 'schema'>) {
  const state: SavedState = { ...next, schema: SCHEMA_VERSION, updatedAt: localTimestamp() };
  memory = state;
  if (storageOk) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      storageOk = false;
    }
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function isStorageAvailable() {
  getSnapshot();
  return storageOk;
}

export interface ReconcileNode {
  id: string;
  parent?: string;
}

/**
 * 로드맵 버전이 바뀌었을 때 저장 내용을 정리합니다. (정책 표)
 * - 사라진 노드: 위치와 완료 기록 삭제
 * - 소속 단계가 바뀐 노드: 위치만 삭제
 */
export function reconcile(roadmapVersion: number, nodes: ReconcileNode[]) {
  const state = getSnapshot();
  if (state.roadmapVersion === roadmapVersion) return;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const positions: Record<string, SavedPosition> = {};
  for (const [id, p] of Object.entries(state.positions)) {
    const node = byId.get(id);
    if (node && (p.p === undefined || p.p === (node.parent ?? ''))) positions[id] = p;
  }
  const completed = state.completed.filter((id) => byId.has(id));
  if (state.updatedAt === '' && completed.length === 0 && Object.keys(positions).length === 0) {
    // 저장된 것이 없으면 쓰지 않습니다.
    return;
  }
  write({ roadmapVersion, completed, positions });
}

export function useProgress() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = useCallback((id: string, value?: boolean) => {
    const cur = getSnapshot();
    const has = cur.completed.includes(id);
    const next = value ?? !has;
    if (next === has) return;
    write({
      ...cur,
      completed: next ? [...cur.completed, id] : cur.completed.filter((v) => v !== id),
    });
  }, []);

  const setPositions = useCallback((entries: Record<string, SavedPosition>, roadmapVersion: number) => {
    const cur = getSnapshot();
    write({ ...cur, roadmapVersion, positions: { ...cur.positions, ...entries } });
  }, []);

  const clearPositions = useCallback(() => {
    const cur = getSnapshot();
    write({ ...cur, positions: {} });
  }, []);

  const clearProgress = useCallback(() => {
    const cur = getSnapshot();
    write({ ...cur, completed: [] });
  }, []);

  const importState = useCallback((json: string): string | null => {
    try {
      const data = migrate(JSON.parse(json));
      write({ roadmapVersion: data.roadmapVersion, completed: data.completed, positions: data.positions });
      return null;
    } catch {
      return '올바른 진행 상황 파일이 아닙니다.';
    }
  }, []);

  return {
    state,
    completed: state.completed,
    isDone: (id: string) => state.completed.includes(id),
    toggle,
    setPositions,
    clearPositions,
    clearProgress,
    importState,
    exportJson: () => JSON.stringify(getSnapshot(), null, 2),
  };
}
