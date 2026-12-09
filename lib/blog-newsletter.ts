import type { Audience, CampaignContent } from './newsletter/content';
import { DEFAULT_AUDIENCE } from './newsletter/content';

type PostForEmail = { title: string; slug?: string; excerpt?: string; coverUrl?: string; coverAlt?: string };

/**
 * "Turn into newsletter": a draft newsletter for one blog post — the title as subject and headline, the
 * excerpt as preheader and intro, the cover as the hero picture, and a "Read more" button to the post.
 * Only a draft: nothing is sent until someone tests and sends it from Newsletters.
 */
export function newsletterFromPost(p: PostForEmail, siteUrl: string): { template: 'newsletter'; subject: string; preheader: string; content: Partial<CampaignContent>; audience: Audience } {
  const url = `${siteUrl}/blog/${p.slug ?? ''}`;
  const excerpt = (p.excerpt ?? '').trim();
  const cover = p.coverUrl?.startsWith('https://cdn.sanity.io/') ? `${p.coverUrl}?w=1200&fm=jpg&q=80` : (p.coverUrl ?? '');
  return {
    template: 'newsletter',
    subject: p.title.trim().slice(0, 150),
    preheader: excerpt.slice(0, 150),
    content: {
      hero: { headline: p.title.trim(), highlight: '', subline: excerpt, imageUrl: cover, imageAlt: cover ? (p.coverAlt ?? '') : '' },
      doc: {
        type: 'doc',
        content: [
          ...(excerpt ? [{ type: 'paragraph', content: [{ type: 'text', text: excerpt }] }] : []),
          { type: 'emailButton', attrs: { label: 'Read more', url } },
        ],
      },
    },
    audience: DEFAULT_AUDIENCE,
  };
}
