import { audioDownloadUrl, formatMb } from '@/lib/audio';
import { buttonClasses } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cn } from '@/lib/cn';

/**
 * Sermon audio: the browser's own player plus a download link. Server-safe (no client JS).
 * preload="none": nothing downloads until the listener presses play, because students pay for data.
 */
export function SermonAudio({ audioUrl, title, sizeMb, className }: { audioUrl: string; title: string; sizeMb?: number; className?: string }) {
  const size = sizeMb ? formatMb(sizeMb) : null;
  return (
    <section aria-label={`Listen: ${title}`} className={cn('flex flex-col gap-4 rounded-xl bg-surface-container p-5', className)}>
      <div className="flex items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container" aria-hidden="true">
          <Icon name="mic" size={20} />
        </span>
        <div>
          <h2 className="text-title-md font-semibold">Listen</h2>
          <p className="text-body-sm text-on-surface-variant">Audio only{size ? `, ${size}` : ''}. Nothing downloads until you press play.</p>
        </div>
      </div>
      <audio controls preload="none" src={audioUrl} className="w-full" aria-label={`Audio: ${title}`}>
        <a href={audioUrl}>Listen to {title}</a>
      </audio>
      <div>
        <a href={audioDownloadUrl(audioUrl)} download className={buttonClasses({ variant: 'outlined', size: 'md' })} aria-label={`Download MP3: ${title}${size ? ` (${size})` : ''}`}>
          <Icon name="download" size={20} /> Download MP3{size && <span className="font-normal text-on-surface-variant"> · {size}</span>}
        </a>
      </div>
    </section>
  );
}
