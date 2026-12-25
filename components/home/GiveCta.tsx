import type { GiveSettings, Img } from '@/lib/types';
import { AccountNumber } from '@/components/give/AccountNumber';
import { LinkButton } from '@/components/ui/Button';
import { SmartImage } from '@/components/ui/SmartImage';

/**
 * Home → Give. A photo band with a dark overlay and the official account (from the "Give settings"
 * singleton, the same source as /give), so a visitor can give straight from Home. /give has the rest.
 */
export function GiveCta({ image, give }: { image: Img; give: GiveSettings }) {
  return (
    <section aria-labelledby="home-give-title" className="theme-stage relative isolate overflow-hidden">
      <div className="absolute inset-0 -z-10" data-parallax>
        <SmartImage image={image} sizes="100vw" decorative imgClassName="scale-110 object-[50%_40%]" />
      </div>
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/75 to-black/45" aria-hidden="true" />
      <div className="container-page flex min-h-[420px] flex-col items-start justify-center gap-5 py-16 expanded:min-h-[480px]">
        <h2 data-snow="heading" id="home-give-title" className="type-display max-w-[18ch] text-display-md text-white">Support the work of the Household</h2>
        <p className="max-w-[48ch] text-body-lg text-white">
          Your giving pays for our combined programmes, care for students and outreach on campus. Give by bank transfer to the Household’s account.
        </p>
        {give.accountNumber && (
          <div className="mt-2 flex flex-col gap-2">
            <AccountNumber number={give.accountNumber} tone="stage" className="text-white" />
            <p className="text-body-lg text-white">{[give.accountName, give.bankName].filter(Boolean).join(' · ')}</p>
          </div>
        )}
        <LinkButton href="/give" tone="stage" variant="outlined" trailingIcon="arrow_forward" className="mt-2">
          More about giving
        </LinkButton>
      </div>
    </section>
  );
}
