/**
 * The words in the automatic emails. Pure. Every reminder offset has its own subject and line, so nine
 * reminders for one programme never read the same. Scripture is the King James Version (public domain).
 */
import { longDay, weekdayName, type Day } from './dates';

export type Verse = { text: string; ref: string };

/** Subject and opening line for a reminder `offset` days before `title` on `day`. */
export function reminderCopy(offset: number, title: string, day: Day): { subject: string; line: string; countdown: string; unit: string } {
  const when = longDay(day);
  switch (offset) {
    case 50: return { subject: `Save the date: ${title}, ${when}`, line: `${title} is on ${when}. Put it in your calendar now, before the semester fills up.`, countdown: '50', unit: 'days to go' };
    case 40: return { subject: `40 days to ${title}`, line: `Forty days from today. Start praying for the programme, and for the people you'll bring.`, countdown: '40', unit: 'days to go' };
    case 30: return { subject: `One month to ${title}`, line: `A month from today. If your fellowship is planning to come together, now is the time to say so.`, countdown: '30', unit: 'days to go' };
    case 21: return { subject: `Three weeks to ${title}: who will you invite?`, line: `Three weeks away. Think of one person who should be there with you, and ask them this week.`, countdown: '21', unit: 'days to go' };
    case 14: return { subject: `Two weeks to ${title}`, line: `Two weeks from today. Plan your time around it: lectures, tests and travel.`, countdown: '14', unit: 'days to go' };
    case 7: return { subject: `${title} is one week away`, line: `This time next week. Keep the date free and bring someone along.`, countdown: '7', unit: 'days to go' };
    case 3: return { subject: `${title} is this ${weekdayName(day)}`, line: `Three days to go. Remind the people you invited.`, countdown: '3', unit: 'days to go' };
    case 2: return { subject: `The day after tomorrow: ${title}`, line: `Two days to go. Pray for the ministers and everyone serving.`, countdown: '2', unit: 'days to go' };
    case 0: return { subject: `Today: ${title}`, line: `It's today. Here is everything you need to get there.`, countdown: 'Today', unit: '' };
    default: return { subject: `${offset} days to ${title}`, line: `${title} is on ${when}.`, countdown: String(offset), unit: 'days to go' };
  }
}

export const recapCopy = (title: string) => ({
  subject: `Missed ${title}? Watch it again`,
  line: `Thank you to everyone who came. If you missed it, or want to hear it again, it's here.`,
});

/** At least eight, each with its own verse. Who gets which turns over every year (birthdayMessage). */
export const BIRTHDAY_MESSAGES: { line: string; verse: Verse }[] = [
  { line: 'Happy birthday from all of us in the JCCF FUTA Household. We thank God for your life and for the year ahead of you.', verse: { text: 'The LORD bless thee, and keep thee: the LORD make his face shine upon thee, and be gracious unto thee.', ref: 'Numbers 6:24–25' } },
  { line: 'Today we celebrate you. May this new year of your life be full of answered prayers.', verse: { text: 'Grant thee according to thine own heart, and fulfil all thy counsel.', ref: 'Psalm 20:4' } },
  { line: 'Happy birthday. God is not finished with you; the best of this year is still ahead.', verse: { text: 'For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.', ref: 'Jeremiah 29:11' } },
  { line: 'Another year of God’s faithfulness. We pray for wisdom in every decision you make this year.', verse: { text: 'So teach us to number our days, that we may apply our hearts unto wisdom.', ref: 'Psalm 90:12' } },
  { line: 'Happy birthday. May your light shine brighter this year than ever before.', verse: { text: 'But the path of the just is as the shining light, that shineth more and more unto the perfect day.', ref: 'Proverbs 4:18' } },
  { line: 'We celebrate you today. May you know God’s joy in every season of this new year.', verse: { text: 'Thou wilt shew me the path of life: in thy presence is fulness of joy; at thy right hand there are pleasures for evermore.', ref: 'Psalm 16:11' } },
  { line: 'Happy birthday. The good work God began in you, He will finish.', verse: { text: 'Being confident of this very thing, that he which hath begun a good work in you will perform it until the day of Jesus Christ.', ref: 'Philippians 1:6' } },
  { line: 'A new year of life. May it be crowned with God’s goodness from the first day to the last.', verse: { text: 'Thou crownest the year with thy goodness; and thy paths drop fatness.', ref: 'Psalm 65:11' } },
  { line: 'Happy birthday. Whatever this year asks of you, may you have strength for it.', verse: { text: 'But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.', ref: 'Isaiah 40:31' } },
  { line: 'Today the Household celebrates you. We pray for your health, your studies and your walk with God.', verse: { text: 'Beloved, I wish above all things that thou mayest prosper and be in health, even as thy soul prospereth.', ref: '3 John 1:2' } },
];

/** A steady number from a string (a contact's id), so each person has their own starting message. */
export function seedOf(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** This year's message for a person: moves on one each year, so it's never the same two years running. */
export const birthdayIndex = (personId: string, year: number) => (seedOf(personId) + year) % BIRTHDAY_MESSAGES.length;
export const birthdayMessage = (personId: string, year: number) => BIRTHDAY_MESSAGES[birthdayIndex(personId, year)];

export const HOLIDAY_COPY: Record<string, { subject: string; line: string; verse: Verse }> = {
  'good-friday': { subject: 'Good Friday: by His stripes', line: 'Today we remember the cross, and the love that held Him there.', verse: { text: 'But he was wounded for our transgressions, he was bruised for our iniquities: the chastisement of our peace was upon him; and with his stripes we are healed.', ref: 'Isaiah 53:5' } },
  easter: { subject: 'Happy Easter: He is risen', line: 'The tomb is empty. Happy Easter from the JCCF FUTA Household.', verse: { text: 'He is not here, but is risen.', ref: 'Luke 24:6' } },
  ascension: { subject: 'Ascension Day', line: 'Today we remember Jesus taken up into heaven, and His promise to return.', verse: { text: 'This same Jesus, which is taken up from you into heaven, shall so come in like manner as ye have seen him go into heaven.', ref: 'Acts 1:11' } },
  pentecost: { subject: 'Happy Pentecost', line: 'The Holy Spirit came, and the church was never the same. May He fill you afresh today.', verse: { text: 'And they were all filled with the Holy Ghost.', ref: 'Acts 2:4' } },
  independence: { subject: 'Happy Independence Day', line: 'Happy Independence Day. Today we pray for Nigeria: for peace, for justice and for those who lead.', verse: { text: 'Blessed is the nation whose God is the LORD.', ref: 'Psalm 33:12' } },
  christmas: { subject: 'Merry Christmas from JCCF FUTA', line: 'Merry Christmas. Unto us a Saviour is born. We pray this season fills your home with His peace.', verse: { text: 'For unto you is born this day in the city of David a Saviour, which is Christ the Lord.', ref: 'Luke 2:11' } },
  'boxing-day': { subject: 'Happy Boxing Day from JCCF FUTA', line: 'We hope you are enjoying the Christmas season. May the peace of Christ stay with you and your household.', verse: { text: 'Glory to God in the highest, and on earth peace, good will toward men.', ref: 'Luke 2:14' } },
};

export const NEW_YEAR_COPY = (year: number) => ({
  subject: `Happy new year ${year}`,
  line: `Happy new year from the JCCF FUTA Household. Thank you for walking with us through ${year - 1}. Here is what's coming up this month.`,
  verse: { text: 'It is of the LORD’s mercies that we are not consumed, because his compassions fail not. They are new every morning: great is thy faithfulness.', ref: 'Lamentations 3:22–23' } as Verse,
});

export const NEW_MONTH_DEFAULT = (month: string) =>
  `Happy new month. Welcome to ${month}. We pray it brings you rest where you need rest, and strength where you need strength. Here is what's coming up.`;

/**
 * The Saturday email's opening, a different one each week. Every version says "JCCF is all of us" and
 * names the fellowship.
 */
export const GS_OPENINGS: ((f: string) => string)[] = [
  (f) => `JCCF isn't the Household Executives. JCCF is all of us: ${f} and every fellowship on campus. These are our programmes, and your members should hear about them from you.`,
  (f) => `A reminder we keep coming back to: JCCF isn't the Household Executives. JCCF is all of us, ${f} included. When you announce these, you're announcing your own programmes.`,
  (f) => `When ${f} announces a JCCF programme, it isn't passing on someone else's news. JCCF isn't the Household Executives. JCCF is all of us.`,
  (f) => `JCCF is all of us: the Household Executives, ${f}, and every member sitting in your meetings this week. Here is what's coming up for all of us.`,
  (f) => `The Household is only as strong as its fellowships. JCCF isn't the Household Executives. JCCF is all of us, and ${f} is part of that.`,
  (f) => `Thank you for being ${f}'s voice for the Household. JCCF isn't the Household Executives. JCCF is all of us. Here is this week's list.`,
];
export const gsOpening = (fellowship: string, weekIndex: number) => GS_OPENINGS[((weekIndex % GS_OPENINGS.length) + GS_OPENINGS.length) % GS_OPENINGS.length](fellowship);
export const GS_CLOSING = 'Thank you for carrying the Household’s news to your members.';
export const gsSubject = (fellowship: string) => `JCCF programmes for the next 3 weeks: please announce in ${fellowship}`;
