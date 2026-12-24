'use client';

import { useRouter } from 'next/navigation';
import { Drawer } from '@/components/backoffice/ui/Drawer';
import { Button } from '@/components/backoffice/ui/Button';

type Opportunity = { id: string; title: string; type: string; sponsor: string | null; summary: string | null; official_url: string | null; deadline: string | null; status: string };

export function OpportunityDrawer({ opportunity }: { opportunity: Opportunity | null }) {
  const router = useRouter();
  return <Drawer open={!!opportunity} onClose={() => router.push('/backoffice/scholarships?tab=all')} title={opportunity?.title ?? 'Opportunity'} side="right">
    {opportunity && <div className="flex flex-col gap-4 text-bo-body">
      <p className="text-bo-ink-muted">{[opportunity.type, opportunity.sponsor, opportunity.status.replaceAll('_', ' ')].filter(Boolean).join(' · ')}</p>
      {opportunity.summary && <p>{opportunity.summary}</p>}
      <p>{opportunity.deadline ? `Deadline: ${new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${opportunity.deadline.slice(0, 10)}T00:00:00Z`))}` : 'No deadline listed'}</p>
      {opportunity.official_url && <a className="break-all text-bo-brand-strong underline" href={opportunity.official_url} target="_blank" rel="noopener nofollow noreferrer">Open official page</a>}
      <Button href={`/backoffice/scholarships?tab=edit&id=${opportunity.id}`} icon="edit">Edit opportunity</Button>
    </div>}
  </Drawer>;
}
