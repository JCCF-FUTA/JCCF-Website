import { cn } from '@/lib/cn';
import type { GiveSettings } from '@/lib/types';
import { AccountNumber } from './AccountNumber';

/**
 * The official account for giving (DESIGN §C17, bank transfer only since Dec 2026). The details come from
 * the "Give settings" singleton in Sanity, so the executives can change them without code.
 */
export function BankCard({ give, headingLevel: H = 'h2', className }: { give: GiveSettings; headingLevel?: 'h2' | 'h3'; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-8 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 text-on-surface medium:p-8 expanded:p-10', className)}>
      <div className="flex flex-col gap-2">
        <H className="text-title-lg font-semibold">Give by bank transfer</H>
        <p className="text-body-lg text-on-surface-variant">Send your offering or partnership from any bank app, or at the bank.</p>
      </div>

      {give.accountNumber ? (
        <dl className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <dt className="text-label-md font-semibold uppercase text-on-surface-variant">Account number</dt>
            <dd><AccountNumber number={give.accountNumber} /></dd>
          </div>
          <div className="grid gap-6 medium:grid-cols-2">
            {give.accountName && (
              <div className="flex flex-col gap-1">
                <dt className="text-label-md font-semibold uppercase text-on-surface-variant">Account name</dt>
                <dd className="text-title-lg font-semibold">{give.accountName}</dd>
              </div>
            )}
            {give.bankName && (
              <div className="flex flex-col gap-1">
                <dt className="text-label-md font-semibold uppercase text-on-surface-variant">Bank</dt>
                <dd className="text-title-lg font-semibold">{give.bankName}</dd>
              </div>
            )}
          </div>
        </dl>
      ) : (
        <p className="text-body-lg text-on-surface-variant">
          The official JCCF account details will appear here once the Financial Secretary/Treasurer confirms them.
        </p>
      )}

      <div className="flex flex-col gap-2 border-t border-outline-variant pt-5 text-body-md text-on-surface-variant">
        {give.accountName && <p>Before you send, check the account name reads exactly <strong className="text-on-surface">{give.accountName}</strong>.</p>}
        <p>In the narration, write your name and what the gift is for, for example “Offering” or “Partnership”.</p>
      </div>
    </div>
  );
}
