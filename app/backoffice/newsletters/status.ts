/** Campaign status labels and pill colours. */
export const STATUS: Record<string, { label: string; tone: 'ok' | 'off' | 'warn' | 'neutral' }> = {
  draft: { label: 'Draft', tone: 'off' },
  test_sent: { label: 'Tested', tone: 'neutral' },
  scheduled: { label: 'Scheduled', tone: 'neutral' },
  sending: { label: 'Sending', tone: 'warn' },
  sent: { label: 'Sent', tone: 'ok' },
  cancelled: { label: 'Cancelled', tone: 'off' },
  failed: { label: 'Failed', tone: 'warn' },
};
