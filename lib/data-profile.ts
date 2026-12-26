'use client';
/**
 * "내 데이터" 고르기(로드맵 편집기 정책안 8.7, 구축 6-3). 작업 페이지마다 다시 고르지 않게 이 브라우저의 localStorage에 둡니다.
 * 데이터 자체가 아니라 맞힐 값의 종류와 변수 유형만 적고, 어디로도 보내지 않습니다. 저장소를 쓸 수 없으면 메모리로 동작합니다.
 */
import { useCallback, useSyncExternalStore } from 'react';

export const DATA_PROFILE_KEY = 'dsl:data-profile';

export interface DataChoice {
  /** 맞힐 값의 종류(어휘 target_kinds). 비우면 아직 고르지 않음 */
  target: string;
  /** 들어 있는 변수 유형(어휘 var_types) */
  types: string[];
  missing: boolean;
  /** 중요한 조건(어휘 contexts) */
  contexts: string[];
}

export const NO_CHOICE: DataChoice = Object.freeze({ target: '', types: [], missing: false, contexts: [] }) as DataChoice;

const listeners = new Set<() => void>();
let memory: string | null = null;
let last: { raw: string | null; value: DataChoice } = { raw: null, value: NO_CHOICE };

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

function parse(raw: string | null): DataChoice {
  if (!raw) return NO_CHOICE;
  try {
    const data = JSON.parse(raw) as Partial<DataChoice> | null;
    return { target: typeof data?.target === 'string' ? data.target : '', types: strings(data?.types), missing: data?.missing === true, contexts: strings(data?.contexts) };
  } catch {
    return NO_CHOICE;
  }
}

function snapshot(): DataChoice {
  let raw = memory;
  try {
    raw = window.localStorage.getItem(DATA_PROFILE_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 메모리의 값을 씁니다.
  }
  if (raw !== last.raw) last = { raw, value: parse(raw) };
  return last.value;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function useDataChoice(): [DataChoice, (next: DataChoice) => void] {
  const value = useSyncExternalStore(subscribe, snapshot, () => NO_CHOICE);
  const save = useCallback((next: DataChoice) => {
    memory = JSON.stringify(next);
    try {
      window.localStorage.setItem(DATA_PROFILE_KEY, memory);
    } catch {
      // 메모리에만 남습니다.
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [value, save];
}
