'use client';
/**
 * 로드맵 작업자 모드의 탭 저장 (사용자 결정 2026-12-10, 로드맵 편집기 정책안 24.3~24.5, 구축 5-4)
 *
 * - 방문자(작업자)는 사이트에 빌드된 정본 위에 "내 편집"을 얹어 자기 작업에 맞게 로드맵을 고칩니다:
 *   노드 옮기기, 정본 노드·엣지 숨기기, 내 판단·최종 산출물 노드(my-…), 내 연결선(my-…, 5.1 규칙).
 * - 고친 내용은 이 브라우저 탭의 sessionStorage에만 있습니다. 같은 탭에서는 새로 고쳐도 남고, 탭을 닫으면 정본으로 돌아갑니다.
 * - 원본 데이터(content/roadmap/crisp-dm.json)와 빌드 결과는 절대 바꾸지 않습니다. 어떤 서버에도 보내지 않고,
 *   관리자 모드로 가는 길은 작업자 편집 파일(내려받기)뿐입니다(24.5, 24.6).
 * - 되돌리기·다시 하기는 탭마다 100번, 초기화도 한 번의 편집이라 되돌릴 수 있습니다.
 *
 * sessionStorage 키 "dsl:roadmap:crisp-dm:session"
 *   { schema: 2, roadmapVersion, past, present, future }  present는 겹침(@dsl/schema의 RoadmapEditOverlay)
 * 지금까지의 schema 1(positions, hidden: string[], edges: {id, from, to}[])은 읽을 때 schema 2로 바꿉니다(24.4).
 * 완료 체크(진행 기록)는 편집이 아니므로 lib/progress.ts(localStorage)에 남습니다.
 * 저장 형식과 변환은 공용 부품 @dsl/validate/roadmap-edit에 있고 편집기 웹앱도 같은 코드를 씁니다.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { RoadmapEditOverlay } from '@dsl/schema/roadmap-edit-format';
import {
  EMPTY_ROADMAP_EDIT,
  ROADMAP_HISTORY_LIMIT,
  ROADMAP_SESSION_KEY,
  ROADMAP_SESSION_SCHEMA,
  isEmptyRoadmapEdit,
  readRoadmapEditSession,
  type RoadmapEditSession,
} from '@dsl/validate/roadmap-edit';

export const SESSION_KEY = ROADMAP_SESSION_KEY;
export const HISTORY_LIMIT = ROADMAP_HISTORY_LIMIT;
export type RoadmapEdit = RoadmapEditOverlay;
export const EMPTY_EDIT = EMPTY_ROADMAP_EDIT;

const EMPTY: RoadmapEditSession = Object.freeze({
  schema: ROADMAP_SESSION_SCHEMA,
  roadmapVersion: 0,
  past: [],
  present: EMPTY_ROADMAP_EDIT,
  future: [],
}) as RoadmapEditSession;

let storageOk = true;
let memory: RoadmapEditSession = EMPTY;
let lastRaw: string | null | undefined;
let lastParsed: RoadmapEditSession = EMPTY;
const listeners = new Set<() => void>();

function parse(raw: string | null): RoadmapEditSession {
  if (!raw) return EMPTY;
  try {
    return readRoadmapEditSession(JSON.parse(raw)) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}

function getSnapshot(): RoadmapEditSession {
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

function write(next: RoadmapEditSession) {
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

/** 이 탭에 저장할 수 있는지(사생활 보호 창 등에서는 메모리로 동작하고 파일 내보내기를 권함, 24.5) */
export function isSessionStorageAvailable(): boolean {
  getSnapshot();
  return storageOk;
}

export function useRoadmapSession(roadmapVersion: number) {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const current = s.roadmapVersion === roadmapVersion ? s : { ...EMPTY, roadmapVersion };
  // 판이 바뀌어 초기화될 임시 편집(11.3). 초기화하기 전에 파일로 내보내기를 한 번 권합니다(24.5).
  const stale = s.roadmapVersion !== roadmapVersion && s.roadmapVersion > 0 && !isEmptyRoadmapEdit(s.present) ? { roadmapVersion: s.roadmapVersion, edit: s.present } : null;

  /** 편집 한 번을 기록합니다. (이전 상태는 되돌리기 기록으로, 다시 하기 기록은 비움) */
  const apply = useCallback(
    (change: (prev: RoadmapEdit) => RoadmapEdit) => {
      const cur = getSnapshot();
      const base = cur.roadmapVersion === roadmapVersion ? cur : { ...EMPTY, roadmapVersion };
      const next = change(base.present);
      if (JSON.stringify(next) === JSON.stringify(base.present)) return false;
      write({
        schema: ROADMAP_SESSION_SCHEMA,
        roadmapVersion,
        past: [...base.past, base.present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
      });
      return true;
    },
    [roadmapVersion],
  );

  const undo = useCallback(() => {
    const cur = getSnapshot();
    if (cur.roadmapVersion !== roadmapVersion || cur.past.length === 0) return false;
    write({
      ...cur,
      past: cur.past.slice(0, -1),
      present: cur.past[cur.past.length - 1]!,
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
      present: cur.future[0]!,
      future: cur.future.slice(1),
    });
    return true;
  }, [roadmapVersion]);

  /** 기본 로드맵으로. 되돌리기로 복구할 수 있습니다. */
  const reset = useCallback(() => {
    const cur = getSnapshot();
    const base = cur.roadmapVersion === roadmapVersion ? cur : { ...EMPTY, roadmapVersion };
    if (isEmptyRoadmapEdit(base.present)) return false;
    apply(() => EMPTY_EDIT);
    return true;
  }, [apply, roadmapVersion]);

  /** 판이 바뀐 옛 임시 편집을 버리고 이 판으로 시작합니다(토스트를 한 번만 보이려고 비운 기록을 씀). */
  const dropStale = useCallback(() => {
    write({ ...EMPTY, roadmapVersion });
  }, [roadmapVersion]);

  return {
    edit: current.present,
    canUndo: current.past.length > 0,
    canRedo: current.future.length > 0,
    isModified: !isEmptyRoadmapEdit(current.present),
    stale,
    apply,
    undo,
    redo,
    reset,
    dropStale,
  };
}
