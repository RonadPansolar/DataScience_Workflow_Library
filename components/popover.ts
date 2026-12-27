'use client';
/** 펼치는 상자("더 보기" 목록, 까닭 상자, 링크 미리보기)가 함께 쓰는 자리 잡기 */
import { useEffect, useLayoutEffect, useRef } from 'react';

/** 단추나 링크 바로 아래(자리가 없으면 위)에 놓습니다. 창의 맨 위 층(popover)에 그리므로 어떤 칸 안에서도 잘리지 않습니다. */
function place(button: HTMLElement, panel: HTMLElement, align: 'left' | 'right') {
  const at = button.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const up = height > window.innerHeight - at.bottom - 12 && at.top > window.innerHeight - at.bottom;
  const left = align === 'left' ? at.left : at.right - width;
  // 스크롤 막대의 자리는 뺍니다. innerWidth와 clientWidth에는 비워 둔 자리(scrollbar-gutter)가 들어 있습니다.
  const right = document.documentElement.getBoundingClientRect().right;
  panel.style.left = `${Math.max(8, Math.min(left, right - width - 8))}px`;
  panel.style.top = `${up ? Math.max(8, at.top - 4 - height) : at.bottom + 4}px`;
}

export function usePopover<From extends HTMLElement, Box extends HTMLElement>(open: boolean, close: () => void, align: 'left' | 'right') {
  const button = useRef<From>(null);
  const panel = useRef<Box>(null);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useLayoutEffect(() => {
    const [from, box] = [button.current, panel.current];
    if (!open || !from || !box) return;
    box.showPopover();
    place(from, box, align);
    const follow = (event: Event) => {
      if (event.target === box) return;
      const at = from.getBoundingClientRect();
      if (at.bottom < 0 || at.top > window.innerHeight) closeRef.current();
      else place(from, box, align);
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open, align]);
  return { button, panel };
}

export const popoverBox = 'fixed inset-auto m-0 rounded-lg border border-fd-border bg-fd-popover text-fd-popover-foreground shadow-xl';
