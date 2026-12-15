/**
 * Which found items are worth an executive's look (SCHOLARSHIPS.md). Pure. Keeps items that are about a
 * scholarship, internship, fellowship, grant, bursary or award AND look relevant to Nigerian undergraduates;
 * skips postgraduate-only, foreign-citizens-only and paid "processing" schemes.
 */
export type OpportunityType = 'scholarship' | 'internship' | 'fellowship' | 'grant';
export const TYPES: OpportunityType[] = ['scholarship', 'internship', 'fellowship', 'grant'];
export const TYPE_LABEL: Record<OpportunityType, string> = { scholarship: 'Scholarship', internship: 'Internship', fellowship: 'Fellowship', grant: 'Grant' };

const KIND = /\b(scholarships?|bursar(?:y|ies)|internships?|fellowships?|grants?|awards?)\b/i;
const RELEVANT = /\b(nigeria|nigerian|nigerians|undergraduates?|universit(?:y|ies)|[1-5]00\s?l(?:evel)?|students?)\b/i;
const POSTGRAD = /\b(masters?|msc|m\.sc|mba|ph\.?d|doctoral|postgraduate|post-graduate|postdoc(?:toral)?)\b/i;
const UNDERGRAD = /\b(undergraduates?|bachelors?|b\.?sc|first degree|[1-5]00\s?l(?:evel)?)\b/i;
const NATION = '(?:us|u\\.s\\.|american|uk|u\\.k\\.|british|canadian|australian|eu|european|german|french|indian|chinese|south african|ghanaian|kenyan)';
const FOREIGN_ONLY = new RegExp(`\\b(?:${NATION}\\s+(?:citizens?|residents?|nationals?)\\s+only|only\\s+(?:open\\s+to\\s+|for\\s+)?${NATION}\\s+(?:citizens?|residents?|nationals?)|must\\s+be\\s+an?\\s+${NATION}\\s+(?:citizen|resident|national))\\b`, 'i');
const FEE = /\b(?:processing|application|registration|form|screening)\s+fees?\b|\bpay\s+(?:₦|n\s?\d|ngn|\$|naira)|\bpay\s+to\s+apply\b/i;
const NO_FEE = /\b(?:no|free\s+of|without\s+(?:any\s+)?)\s*(?:processing|application|registration|form)?\s*(?:fees?|charges?)\b|\bfree\s+to\s+apply\b|\bdo(?:es)?\s+not\s+(?:charge|ask)/i;

export type Verdict = { keep: boolean; type: OpportunityType; reason: string };

export function typeOf(text: string): OpportunityType {
  const t = text.toLowerCase();
  if (/\binternships?\b/.test(t)) return 'internship';
  if (/\bgrants?\b/.test(t) && !/\bscholarships?\b/.test(t)) return 'grant';
  if (/\bfellowships?\b/.test(t) && !/\bscholarships?\b/.test(t)) return 'fellowship';
  return 'scholarship';
}

export function classify(title: string, text = ''): Verdict {
  const all = `${title} ${text}`;
  const type = typeOf(all);
  if (!KIND.test(all)) return { keep: false, type, reason: 'not a scholarship, internship, fellowship or grant' };
  if (!RELEVANT.test(all)) return { keep: false, type, reason: 'not for Nigerian undergraduates' };
  if (POSTGRAD.test(all) && !UNDERGRAD.test(all)) return { keep: false, type, reason: 'postgraduate only' };
  if (FOREIGN_ONLY.test(all) && !/\bnigeri/i.test(all.replace(FOREIGN_ONLY, ''))) return { keep: false, type, reason: 'for citizens of another country only' };
  if (FEE.test(all) && !NO_FEE.test(all)) return { keep: false, type, reason: 'asks for a fee to apply' };
  return { keep: true, type, reason: 'looks relevant' };
}
