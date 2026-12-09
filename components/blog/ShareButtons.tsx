'use client';

import { buttonClasses } from '@/components/ui/Button';
import { Brand } from '@/components/ui/Brand';
import { Icon } from '@/components/ui/Icon';
import { showSnackbar } from '@/components/ui/Snackbar';

/** Share a post: WhatsApp (how most students share), X, and Copy link. Plain links, no third-party scripts. */
export function ShareButtons({ url, title }: { url: string; title: string }) {
  const cls = buttonClasses({ variant: 'outlined', size: 'sm', className: 'gap-2' });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      showSnackbar('Link copied');
    } catch {
      window.prompt('Copy this link:', url);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Share this post">
      <span className="text-label-lg font-semibold text-on-surface-variant">Share</span>
      <a className={cls} href={`https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`} target="_blank" rel="noopener noreferrer">
        <Brand name="whatsapp" size={18} /> WhatsApp
      </a>
      <a className={cls} href={`https://x.com/intent/post?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer">
        <Brand name="x" size={16} /> <span className="sr-only">Share on </span>X
      </a>
      <button type="button" className={cls} onClick={copy}>
        <Icon name="link" size={20} /> Copy link
      </button>
    </div>
  );
}
