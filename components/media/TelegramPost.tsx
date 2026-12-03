'use client';

import { useEffect, useRef, useState } from 'react';

const VALID = /^[\w]+\/\d+$/;

/**
 * A Telegram channel post, shown with Telegram's own post widget. It loads only when scrolled near
 * (saves data). Uses "channel/123" only: Telegram file links expire, so they are never hotlinked.
 */
export function TelegramPost({ post, className }: { post: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const valid = VALID.test(post);

  useEffect(() => {
    const el = box.current;
    if (!el || !valid) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [valid]);

  useEffect(() => {
    const el = box.current;
    if (!near || !el || el.querySelector('script')) return;
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://telegram.org/js/telegram-widget.js?22';
    s.dataset.telegramPost = post;
    s.dataset.width = '100%';
    s.dataset.userpic = 'false';
    el.appendChild(s);
  }, [near, post]);

  if (!valid) return null;
  return (
    <div className={className}>
      <div ref={box} className="min-h-24 w-full max-w-xl" />
      <a href={`https://t.me/${post}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-12 items-center text-label-lg font-semibold text-primary hover:underline">
        Open on Telegram<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </div>
  );
}
