'use client';
/**
 * 링크와 미리보기 상자. 상자는 창의 맨 위 층(popover)에 그립니다.
 * 표·인용 상자·접는 칸은 넘치는 것을 자르므로, 그 안에 position: absolute로 그리면 상자가 잘립니다.
 */
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { popoverBox, usePopover } from '@/components/popover';
import { cn } from '@/lib/cn';

export function LinkCard({ id, href, title, note, description, children }: { id: string; href: string; title?: string; note?: string; description?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cardId = useId();
  const { button: link, panel } = usePopover<HTMLAnchorElement, HTMLSpanElement>(open, () => setOpen(false), 'left');
  const turn = (next: boolean, wait: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), wait);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open]);
  return (
    // 상자도 이 안에 있어, 커서를 상자로 옮겨도 닫히지 않습니다. 손가락으로 누를 때는 바로 이동하므로 열지 않습니다.
    <span className="wikilink-wrap" onPointerEnter={(event) => event.pointerType !== 'touch' && turn(true, 120)} onPointerLeave={() => turn(false, 150)}>
      <Link
        ref={link}
        href={href}
        className="wikilink"
        data-kb-id={id}
        aria-describedby={open && title ? cardId : undefined}
        onFocus={(event) => event.currentTarget.matches(':focus-visible') && turn(true, 0)}
        onBlur={() => turn(false, 0)}
        onClick={() => turn(false, 0)}
      >
        {children}
      </Link>
      {open && title ? (
        <span ref={panel} id={cardId} role="tooltip" popover="manual" className={cn(popoverBox, 'wikilink-card')}>
          <span className="block font-semibold">
            {title} <span className="font-normal text-fd-muted-foreground">· {note}</span>
          </span>
          <span className="mt-1 block text-fd-muted-foreground">{description}</span>
        </span>
      ) : null}
    </span>
  );
}
