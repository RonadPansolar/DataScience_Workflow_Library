'use client';
/**
 * 내 실험 시퀀스 저장(로드맵 편집기 정책안 10.5, 24.3, 구축 6-3)
 * localStorage 키 "dsl:sequences" { schema, items }. items는 *.dsl-sequence.json 파일과 같은 모양(kind "dsl.sequence")입니다.
 *
 * 사용자 데이터라 어떤 서버에도 보내지 않습니다. 저장소를 쓸 수 없으면 메모리로 동작하고 화면이 파일로 내보내기를 권합니다.
 * 고칠 때마다 저장된 것을 다시 읽어 그 시퀀스 하나만 바꾸므로, 다른 탭에서 고친 다른 시퀀스는 그대로 남습니다.
 */
import { useSyncExternalStore } from 'react';
import type { Sequence } from '@dsl/schema/extension';

export const SEQUENCES_KEY = 'dsl:sequences';
const STORE_SCHEMA = 1;

const EMPTY: readonly Sequence[] = Object.freeze([]);
const listeners = new Set<() => void>();
let memory: string | null = null;
let blocked = false;
let last: { raw: string | null; items: readonly Sequence[] } = { raw: null, items: EMPTY };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** 화면이 기대는 칸만 봅니다. 가져온 파일은 lib/sequence-file.ts가 공개 스키마로 끝까지 검사합니다. */
const usable = (value: unknown): value is Sequence =>
  isObject(value) &&
  value.kind === 'dsl.sequence' &&
  typeof value.id === 'string' &&
  typeof value.title === 'string' &&
  Array.isArray(value.contexts) &&
  Array.isArray(value.steps) &&
  value.steps.length > 0 &&
  value.steps.every((step) => isObject(step) && typeof step.key === 'string' && typeof step.task === 'string' && isObject(step.choices)) &&
  isObject(value.basedOn) &&
  isObject(value.dataProfile) &&
  isObject(value.dataProfile.target) &&
  isObject(value.dataProfile.features) &&
  isObject(value.comparison) &&
  Array.isArray(value.comparison.seeds);

/** 이전 형식을 현재 형식으로 바꿉니다. (형식을 바꾸면 여기에 변환을 추가) */
function migrate(raw: string | null): readonly Sequence[] {
  if (!raw) return EMPTY;
  try {
    const data = JSON.parse(raw) as { items?: unknown } | null;
    return Array.isArray(data?.items) ? data.items.filter(usable) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function rawValue(): string | null {
  if (blocked) return memory;
  try {
    return window.localStorage.getItem(SEQUENCES_KEY);
  } catch {
    blocked = true;
    return memory;
  }
}

function snapshot(): readonly Sequence[] {
  const raw = rawValue();
  if (raw !== last.raw) last = { raw, items: migrate(raw) };
  return last.items;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function write(items: readonly Sequence[]) {
  memory = JSON.stringify({ schema: STORE_SCHEMA, items });
  try {
    window.localStorage.setItem(SEQUENCES_KEY, memory);
    blocked = false;
  } catch {
    // 막혔거나 가득 찼습니다. 이 탭의 메모리로 이어 갑니다.
    blocked = true;
  }
  listeners.forEach((listener) => listener());
}

export const useSequences = (): readonly Sequence[] => useSyncExternalStore(subscribe, snapshot, () => EMPTY);
/** 이 브라우저에 저장되지 않고 있으면 true(탭을 닫으면 사라짐) */
export const useStorageBlocked = (): boolean => useSyncExternalStore(subscribe, () => (snapshot(), blocked), () => false);

/** 있으면 그 자리에서 바꾸고, 없으면 맨 앞에 더합니다. */
export function putSequence(sequence: Sequence) {
  const items = snapshot();
  write(items.some((item) => item.id === sequence.id) ? items.map((item) => (item.id === sequence.id ? sequence : item)) : [sequence, ...items]);
}

export const deleteSequence = (id: string) => write(snapshot().filter((item) => item.id !== id));
