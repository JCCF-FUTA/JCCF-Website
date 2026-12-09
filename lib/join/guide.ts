import type { PortableTextBlock } from 'next-sanity';

/**
 * "Register a fellowship with JCCF" (/join-jccf). Pure: shared by the page, the Studio seed script and tests.
 *
 * The seed below is taken ONLY from the reviewed JCCF constitution (2024): membership, terms of membership,
 * the registration appendix, the committee on registration and the obligations of member fellowships.
 * Written in plain words: no article or section numbers, and nothing about money owed to the Household.
 *
 * Fields the constitution doesn't cover (the yearly registration with the University, where to hand in the
 * letter, this semester's dates, how renewal works) exist in Studio but start empty. The page hides each
 * one until an executive fills it in.
 */
export const ILLUSTRATIONS = ['book', 'checklist', 'letter', 'meeting', 'calendar', 'review', 'stamp', 'handshake'] as const;
export type IllustrationName = (typeof ILLUSTRATIONS)[number];
export const ILLUSTRATION_LABELS: Record<IllustrationName, string> = {
  book: 'Open book', checklist: 'Checklist', letter: 'Letter and envelope', meeting: 'Meeting table',
  calendar: 'Calendar', review: 'Document under a magnifying glass', stamp: 'Approval stamp', handshake: 'Handshake',
};

export type JoinStep = { _key: string; title: string; body: PortableTextBlock[]; illustration: IllustrationName; documents?: string[] };
export type JoinRequirementGroup = { _key: string; title: string; items: string[] };
export type JoinFaq = { _key: string; question: string; answer: string };
export type JoinGuide = {
  intro: string;
  requirements: JoinRequirementGroup[];
  /** One line under "How to register", e.g. when registration runs */
  timing?: string;
  steps: JoinStep[];
  faq: JoinFaq[];
  /** Not in the constitution: empty until an executive writes it */
  applicationWindow?: string;
  whereToApply?: string;
  universityRegistration?: PortableTextBlock[];
  renewal?: PortableTextBlock[];
};

let n = 0;
const key = (p: string) => `${p}${(n++).toString(36)}`;
const span = (text: string) => ({ _type: 'span', _key: key('s'), text, marks: [] as string[] });
const para = (text: string): PortableTextBlock => ({ _type: 'block', _key: key('b'), style: 'normal', markDefs: [], children: [span(text)] });
const bullet = (text: string): PortableTextBlock =>
  ({ _type: 'block', _key: key('b'), style: 'normal', listItem: 'bullet', level: 1, markDefs: [], children: [span(text)] }) as PortableTextBlock;

export const JOIN_GUIDE_SEED: JoinGuide = {
  intro:
    'Any student Christian fellowship or Christian group at FUTA that shares our faith can apply to become part of the Household. Here is who can apply, each step of the registration, and what your fellowship commits to once it is registered.',
  requirements: [
    {
      _key: 'req-fellowship',
      title: 'Your fellowship',
      items: [
        'Is a student Christian fellowship or Christian group on campus, of like passion and faith, that believes, teaches and abides by all the tenets of the Holy Bible.',
        'Is a structured fellowship that plans to continue, not a temporary group such as classmates or friends praying together.',
        'Has a vision and doctrine that believe, teach and abide by the entire tenets of the Holy Bible.',
        'Has been in operation for at least two years.',
        'Has an approved constitution or binding working document.',
        'Has staff advisers on campus who identify with it.',
        'Has a reasonable source of funds that does not burden or take advantage of its members.',
        'If it belongs to a wider association or fellowship: that body has a good reputation, and your governing body has approved the application.',
      ],
    },
    {
      _key: 'req-leader',
      title: 'Your pioneer leader',
      items: [
        'Is genuinely saved, full of the Holy Spirit and of wisdom.',
        'Believes, understands and embraces the vision of the Household.',
        'Is of honest report, with proven leadership capacity.',
        'Has a CGPA of at least 3.5.',
        'Has spent at least two academic sessions in the University.',
      ],
    },
  ],
  timing: 'Registration begins and ends within the first five to eight weeks of a new semester. After that, applications wait for the next semester.',
  steps: [
    {
      _key: 'step-read',
      title: 'Read the JCCF constitution',
      illustration: 'book',
      body: [para('Read the whole constitution carefully, especially the Household’s vision and mission, its doctrine, membership, and Household programmes: the committee will talk with you about them.')],
    },
    {
      _key: 'step-qualify',
      title: 'Check that you qualify',
      illustration: 'checklist',
      body: [para('Go through the requirements for your fellowship and for its pioneer leader. The registration committee checks each one, including whether your fellowship is a lasting, structured body.')],
    },
    {
      _key: 'step-letter',
      title: 'Write to the Committee of Presidents',
      illustration: 'letter',
      body: [para('The head of your fellowship writes an application letter to the Joint Christian Campus Fellowship Committee of Presidents (JCCFCOP), sent through the Household President.')],
      documents: ['An application letter from your fellowship’s head, addressed to the JCCFCOP through the Household President'],
    },
    {
      _key: 'step-first-meeting',
      title: 'Meet the registration committee',
      illustration: 'meeting',
      body: [
        para('Your leaders meet members of the Household Committee on Registration informally and explain your fellowship’s vision, mission and doctrines. Bring the documents below.'),
        para('Within two weeks, the committee decides whether to give you the registration form, or to advise you to pray and seek direction elsewhere.'),
      ],
      documents: ['A copy of your fellowship’s constitution or binding working document', 'A copy of your fellowship’s doctrines'],
    },
    {
      _key: 'step-form',
      title: 'Fill in the registration form within three weeks',
      illustration: 'calendar',
      body: [
        para('Fill in the form accurately and return it within three weeks of collecting it. Forms are given only to fellowships that qualify: each one is numbered, signed by the committee, and has your fellowship’s name written on it by the committee.'),
        para('A form kept past the three weeks means waiting for the next collection period. False information on a form ends the application.'),
      ],
      documents: ['The registration form, filled in accurately'],
    },
    {
      _key: 'step-interview',
      title: 'Review and formal interview',
      illustration: 'review',
      body: [
        para('The committee prays over and studies your form and documents, checks your fellowship’s reputation, and then meets your leaders for a formal interview to know them and their depth in God.'),
        para('If you can’t attend a scheduled meeting, reply within 24 hours. Missing a meeting without an excuse ends the application.'),
      ],
    },
    {
      _key: 'step-decision',
      title: 'Decision by the Committee of Presidents',
      illustration: 'stamp',
      body: [para('The registration committee presents its report to the JCCFCOP, which approves or declines your fellowship and formally tells you the Household’s decision.')],
    },
    {
      _key: 'step-commit',
      title: 'Take your place in the Household',
      illustration: 'handshake',
      body: [
        para('Once registered, your fellowship commits to:'),
        bullet('Your president, pastor or coordinator attending every meeting of the JCCFCOP (heads of Christian groups attend the meetings of group leaders the JCCFCOP calls).'),
        bullet('Sending notice at least 24 hours ahead when your head can’t attend. With the Household President’s approval, your vice president stands in, or your general secretary if neither can.'),
        bullet('Encouraging all your members to take part in every Household programme.'),
        bullet('Holding no fellowship meeting during Household programmes: for combined programmes, suspending your own activities and making people and resources available as the JCCFCOP asks.'),
        bullet('Planning your own programmes around the Household calendar.'),
        bullet('Abiding by the Household constitution, and renewing your registration every tenure of the Household Executive.'),
      ],
    },
  ],
  faq: [
    {
      _key: 'faq-when',
      question: 'When can we apply?',
      answer: 'Registration begins and ends within the first five to eight weeks of a new semester. A fellowship that applies later is considered in the next semester.',
    },
    {
      _key: 'faq-small',
      question: 'Can a small prayer group register?',
      answer: 'Registration is for structured fellowships that plan to continue and have been in operation for at least two years. The committee checks whether a group is temporary, such as classmates or friends praying together, or a lasting fellowship.',
    },
    {
      _key: 'faq-stop',
      question: 'What can stop an application?',
      answer: 'Doctrines that don’t conform to Scripture, questionable integrity, false information on the form, keeping the form past its three weeks, or missing a scheduled meeting without an excuse. Where there was a past scandal, the committee looks for genuine repentance.',
    },
    {
      _key: 'faq-identity',
      question: 'Does our fellowship stop being itself?',
      answer: 'No. The Household’s emphasis is not merging fellowships into one, but oneness of purpose. Your fellowship keeps its own meetings, suspends them only during Household programmes, and follows the Household constitution on Household matters.',
    },
    {
      _key: 'faq-renew',
      question: 'Do we have to renew our registration?',
      answer: 'Yes. Every registered fellowship renews its membership every tenure of the Household Executive.',
    },
    {
      _key: 'faq-believe',
      question: 'What does JCCF believe?',
      answer: 'The Household’s statement of faith has twelve points, from the Trinity and the authority of the Bible to salvation by grace through faith and the baptism of the Holy Spirit. Read them on the About page.',
    },
  ],
};

/** Every document a fellowship needs across the steps, in step order, each once (the "What you'll need" card). */
export const documentsNeeded = (g: Pick<JoinGuide, 'steps'>) => [...new Set(g.steps.flatMap((s) => s.documents ?? []).filter(Boolean))];

/** Plain text of every visible string, for checks that the page never mentions what it shouldn't. */
export function guideText(g: JoinGuide): string {
  const blocks = (b?: PortableTextBlock[]) => (b ?? []).map((x) => ((x as { children?: { text?: string }[] }).children ?? []).map((c) => c.text ?? '').join('')).join('\n');
  return [
    g.intro, g.timing, g.applicationWindow, g.whereToApply,
    ...g.requirements.flatMap((r) => [r.title, ...r.items]),
    ...g.steps.flatMap((s) => [s.title, blocks(s.body), ...(s.documents ?? [])]),
    ...g.faq.flatMap((f) => [f.question, f.answer]),
    blocks(g.universityRegistration), blocks(g.renewal),
  ].filter(Boolean).join('\n');
}
