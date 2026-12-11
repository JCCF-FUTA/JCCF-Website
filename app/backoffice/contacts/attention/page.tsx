import { needsAttention, type Attention } from '@/lib/lists/attention';
import { loadContext, type ListContext } from '@/lib/lists/data';
import { fellowshipRefs } from '@/lib/lists/fellowships';
import { ruleFor } from '@/lib/lists/rules';
import { requireExecutive } from '../../guard';
import { Notice, PageTitle } from '../../ui';
import { baseOptions, listOptions } from '../[slug]/options';
import type { ScreenOptions } from '../[slug]/shared';
import { AttentionScreen } from './AttentionScreen';

/** Needs your attention: seats with more than one person, and entries that couldn't be matched. */
export default async function AttentionPage() {
  const { sb } = await requireExecutive();
  let a: Attention | null = null;
  let ctx: ListContext | null = null;
  let problem = '';
  if (sb) {
    try {
      ctx = await loadContext(sb, await fellowshipRefs());
      a = await needsAttention(sb, ctx);
    } catch (e) {
      problem = (e as Error).message;
    }
  }
  // The “Change” form for each list involved.
  const options: Record<string, ScreenOptions> = {};
  if (ctx && a) {
    const base = baseOptions(ctx);
    for (const slug of new Set([...a.seats.map((s) => s.slug), ...a.unlinked.map((u) => u.slug)])) {
      const list = ctx.lists.find((l) => l.slug === slug);
      const rule = ruleFor(slug);
      if (list && rule) options[slug] = { ...base, ...listOptions(list, rule, []), contacts: [], photos: false };
    }
  }
  return (
    <div className="flex flex-col gap-6">
      <PageTitle title="Needs your attention"
        intro="Seats that have more than one person, and entries whose session, fellowship, office or unit couldn’t be matched. Settle each one; nobody is deleted from contacts." />
      {problem && <Notice tone="warn" title="This couldn’t be loaded">{problem}. Run migration 0009 in Supabase (SETUP.md §4).</Notice>}
      {a && <AttentionScreen a={a} options={options} />}
    </div>
  );
}
