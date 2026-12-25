import 'server-only';
import { Fragment } from 'react';
import { C, clean, DISPLAY, PillButton, renderElement, Shell, TEXT, Wordmark, type Rendered } from '@/lib/newsletter/render';
import { SITE } from '@/lib/site';
import type { Verse } from './copy';
import { dayMonthYear, lagosDayOf, lagosTime, longDay } from './dates';
import { calendarUrl, mapsUrl, programmeUrl } from './links';
import type { AutoProgramme } from './types';
import type { DigestContent, DigestItem } from '@/lib/scholarships/digest';
import { SAFETY } from '@/lib/scholarships/browse';
import { TYPE_LABEL } from '@/lib/scholarships/filter';
import { openingLabel } from '@/lib/scholarships/watchlist';

/**
 * The automatic emails, in the newsletter's look (lib/newsletter/render.tsx: same colours, fonts, wordmark
 * and 600px table layout). No attachments. Every email to members ends with "Manage your emails" and
 * "Unsubscribe"; nothing here ever holds prayer-request or counselling text.
 *
 * Per-person values are placeholders the sender fills before the email leaves (brevo-send.ts):
 *   {{params.greeting}}         "Dear Tolu" (lib/newsletter/greeting.ts)
 *   {{params.manage_url}}       their "Manage your emails" page
 *   {{params.unsubscribe_url}}  the same page, at "Unsubscribe from everything"
 * Anything typed by a person (titles, notes, messages) goes through clean(), so it can't add placeholders.
 */
export const GREETING_PARAM = '{{params.greeting}}';
export const MANAGE_PARAM = '{{params.manage_url}}';
export const UNSUBSCRIBE_ALL_PARAM = '{{params.unsubscribe_url}}';

/** Section content for one programme, in the order the combined email shows them. */
export type Section =
  | { kind: 'reminder'; p: AutoProgramme; offset: number; countdown: string; unit: string; line: string }
  | { kind: 'recap'; p: AutoProgramme; line: string }
  | { kind: 'greeting'; title: string; line: string; verse?: Verse; programmes: AutoProgramme[] };

/** "Saturday 1 May, 5:00 PM", or the date and "time to be announced". */
export const whenText = (p: AutoProgramme) => {
  const day = longDay(lagosDayOf(p.start));
  return p.allDay ? `${day} (time to be announced)` : `${day}, ${lagosTime(p.start)}`;
};

const gap = (h: number) => <tr><td style={{ height: h, fontSize: 0, lineHeight: 0 }}>&nbsp;</td></tr>;
const para = (children: React.ReactNode, extra: React.CSSProperties = {}) => (
  <tr><td style={{ padding: '0 28px 16px', fontFamily: TEXT, fontSize: 16, lineHeight: '26px', color: C.ink, ...extra }}>{children}</td></tr>
);
const link = (href: string, label: string) => <a href={href} style={{ color: C.red, textDecoration: 'underline', fontWeight: 700 }}>{label}</a>;

function Header({ label }: { label: string }) {
  return (
    <tr><td style={{ background: C.dark, padding: '22px 28px' }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}><tbody><tr>
        <td><Wordmark size={22} color={C.white} /></td>
        <td align="right" style={{ fontFamily: TEXT, fontSize: 12, lineHeight: '16px', color: C.grey }}>{label}</td>
      </tr></tbody></table>
    </td></tr>
  );
}

/** Test mode: who it would have gone to. */
function TestNote({ note }: { note?: string }) {
  if (!note) return null;
  return (
    <tr><td style={{ padding: '20px 28px 0' }}>
      <div style={{ background: C.pale, border: `1px solid ${C.line}`, borderRadius: 12, padding: '12px 16px', fontFamily: TEXT, fontSize: 14, lineHeight: '21px', color: C.ink }}>
        <strong>Test mode.</strong> {clean(note)}
      </div>
    </td></tr>
  );
}

function SignOff() {
  return (
    <tr><td style={{ padding: '8px 28px 32px', fontFamily: TEXT, fontSize: 15, lineHeight: '23px', color: C.ink }}>
      <div style={{ borderTop: `1px solid ${C.rule}`, paddingTop: 24 }}>
        In His service,<br /><strong>The Household Executive</strong><br />
        <span style={{ color: C.muted }}>Joint Christian Campus Fellowship, FUTA</span>
      </div>
    </td></tr>
  );
}

function Footer({ why }: { why: string }) {
  return (
    <tr><td style={{ background: C.dark, padding: 28, fontFamily: TEXT, fontSize: 13, lineHeight: '20px', color: C.grey }}>
      <Wordmark size={18} color={C.white} />
      <div style={{ paddingTop: 8 }}>{SITE.fullName}, {SITE.institution}</div>
      <div style={{ paddingTop: 16, color: C.footGrey }}>
        {why}{' '}
        <a href={MANAGE_PARAM} style={{ color: C.white, textDecoration: 'underline' }}>Manage your emails</a>
        {' · '}
        <a href={UNSUBSCRIBE_ALL_PARAM} style={{ color: C.unsubOnDark, textDecoration: 'underline' }}>Unsubscribe</a>
      </div>
    </td></tr>
  );
}

const WHY_MEMBER = 'You’re getting this because you subscribed to JCCF FUTA emails or are on one of the Household’s contact lists.';

function Frame({ label, preheader, testNote, why = WHY_MEMBER, children, greet = true }: { label: string; preheader: string; testNote?: string; why?: string; children: React.ReactNode; greet?: boolean }) {
  return (
    <Shell preheader={preheader} bg={C.white}>
      <Header label={label} />
      <TestNote note={testNote} />
      {gap(28)}
      {greet && para(<>{GREETING_PARAM},</>)}
      {children}
      <SignOff />
      <Footer why={why} />
    </Shell>
  );
}

/** Time, venue (with directions), meeting points, livestream, the reminder note. */
function Details({ p, dday }: { p: AutoProgramme; dday: boolean }) {
  const rows: [string, React.ReactNode][] = [['When', clean(whenText(p))]];
  if (p.venue) rows.push(['Venue', <>{clean(p.venue)}{dday && <><br />{link(mapsUrl(p.venue), 'Directions')}</>}</>]);
  if (dday && p.meetingPoints?.length) {
    rows.push(['Meet at', <>{p.meetingPoints.map((m, i) => <span key={i}>{i > 0 && <br />}{clean(m)} · {link(mapsUrl(m), 'Directions')}</span>)}</>]);
  }
  if (dday && p.livestreamUrl) rows.push(['Live', link(p.livestreamUrl, 'Watch the livestream')]);
  if (p.theme) rows.push(['Theme', clean(p.theme)]);
  return (
    <tr><td style={{ padding: '0 28px 8px' }}>
      <table role="presentation" cellPadding={0} cellSpacing={0} border={0} style={{ fontFamily: TEXT, fontSize: 16, lineHeight: '24px', color: C.ink }}>
        <tbody>{rows.map(([k, v]) => (
          <tr key={k}><td valign="top" style={{ padding: '4px 16px 4px 0', color: C.muted, width: 72 }}>{k}</td><td style={{ padding: '4px 0' }}>{v}</td></tr>
        ))}</tbody>
      </table>
    </td></tr>
  );
}

function ReminderBlock({ s }: { s: Extract<Section, { kind: 'reminder' }> }) {
  const dday = s.offset === 0;
  return (
    <>
      <tr><td style={{ padding: '0 28px 6px' }}>
        <div style={{ fontFamily: DISPLAY, fontSize: dday ? 64 : 88, lineHeight: dday ? '66px' : '86px', color: C.red, textTransform: 'uppercase' }}>{s.countdown}</div>
        {s.unit && <div style={{ fontFamily: TEXT, fontSize: 13, lineHeight: '18px', letterSpacing: '1.5px', color: C.muted, textTransform: 'uppercase', fontWeight: 700 }}>{s.unit}</div>}
        <div style={{ fontFamily: DISPLAY, fontSize: 30, lineHeight: '34px', color: C.ink, textTransform: 'uppercase', paddingTop: 12 }}>{clean(s.p.title)}</div>
      </td></tr>
      {gap(12)}
      {para(clean(s.line))}
      <Details p={s.p} dday={dday} />
      {s.p.reminderNote && para(<em>{clean(s.p.reminderNote)}</em>)}
      <tr><td style={{ padding: '8px 28px 12px' }}><PillButton label="Add to Google Calendar" href={calendarUrl(s.p)} tone="light" /></td></tr>
      {para(link(programmeUrl(s.p), 'See the programme on the website'), { fontSize: 14 })}
    </>
  );
}

function RecapBlock({ s }: { s: Extract<Section, { kind: 'recap' }> }) {
  return (
    <>
      <tr><td style={{ padding: '0 28px 12px', fontFamily: DISPLAY, fontSize: 30, lineHeight: '34px', color: C.ink, textTransform: 'uppercase' }}>{clean(s.p.title)}</td></tr>
      {para(clean(s.line))}
      {s.p.recordingUrl && <tr><td style={{ padding: '0 28px 16px' }}><PillButton label="Watch the recording" href={s.p.recordingUrl} tone="light" /></td></tr>}
      {!!s.p.sermons?.length && para(<>Sermons:<br />{s.p.sermons.map((x, i) => <span key={x.slug}>{i > 0 && <br />}{link(`${SITE.url}/sermons/${x.slug}`, clean(x.title))}</span>)}</>)}
      {para(link(programmeUrl(s.p), 'Photos and more on the website'), { fontSize: 14 })}
    </>
  );
}

/** A month's programmes, each with its date and an "Add to calendar" link. */
function ProgrammeList({ programmes, empty }: { programmes: AutoProgramme[]; empty: string }) {
  if (!programmes.length) return para(clean(empty), { color: C.muted });
  return (
    <>
      {programmes.map((p) => (
        <tr key={p.id}><td style={{ padding: '0 28px 16px', fontFamily: TEXT, fontSize: 16, lineHeight: '24px', color: C.ink }}>
          <div style={{ borderLeft: `3px solid ${C.red}`, paddingLeft: 14 }}>
            <strong>{clean(p.title)}</strong><br />
            <span style={{ color: C.muted }}>{clean(whenText(p))}{p.venue ? ` · ${clean(p.venue)}` : ''}</span><br />
            <span style={{ fontSize: 14 }}>{link(calendarUrl(p), 'Add to Google Calendar')} · {link(programmeUrl(p), 'Details')}</span>
          </div>
        </td></tr>
      ))}
    </>
  );
}

function GreetingBlock({ s }: { s: Extract<Section, { kind: 'greeting' }> }) {
  return (
    <>
      <tr><td style={{ padding: '0 28px 12px', fontFamily: DISPLAY, fontSize: 30, lineHeight: '34px', color: C.ink, textTransform: 'uppercase' }}>{clean(s.title)}</td></tr>
      {s.line.split(/\n{2,}/).map((t, i) => <Fragment key={i}>{para(clean(t.trim()))}</Fragment>)}
      {s.verse && para(<><em>“{clean(s.verse.text)}”</em><br /><span style={{ color: C.muted }}>{s.verse.ref} (KJV)</span></>)}
      {s.programmes.length > 0 && <ProgrammeList programmes={s.programmes} empty="" />}
    </>
  );
}

const rule = <tr><td style={{ padding: '8px 28px 24px' }}><div style={{ borderTop: `1px solid ${C.rule}`, fontSize: 0, lineHeight: 0 }}>&nbsp;</div></td></tr>;

/** The one automatic email a person gets for the day: day-of, reminders, recap, greeting, in that order. */
export function renderDaily({ sections, preheader, testNote }: { sections: Section[]; preheader: string; testNote?: string }): Promise<Rendered> {
  const greeting = sections.find((s) => s.kind === 'greeting');
  const month = greeting?.title.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}/)?.[0];
  const label = greeting
    ? `${greeting.title.includes('Holiday') ? 'Holiday greeting' : 'Greeting'}${month ? ` · ${month}` : ''}`
    : sections.length === 1
      ? sections[0].kind === 'reminder' ? (sections[0].offset === 0 ? 'Today' : 'Reminder') : sections[0].kind === 'recap' ? 'Recap' : 'From the Household'
      : 'From the Household';
  return renderElement(
    <Frame label={label} preheader={preheader} testNote={testNote}>
      {sections.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && rule}
          {s.kind === 'reminder' ? <ReminderBlock s={s} /> : s.kind === 'recap' ? <RecapBlock s={s} /> : <GreetingBlock s={s} />}
        </Fragment>
      ))}
    </Frame>,
  );
}

export function renderBirthday({ line, verse, testNote }: { line: string; verse: Verse; testNote?: string }): Promise<Rendered> {
  return renderElement(
    <Frame label="Happy birthday" preheader={line} testNote={testNote}>
      <tr><td style={{ padding: '0 28px 16px', fontFamily: DISPLAY, fontSize: 56, lineHeight: '58px', color: C.red, textTransform: 'uppercase' }}>Happy birthday</td></tr>
      {para(clean(line))}
      {para(<><em>“{clean(verse.text)}”</em><br /><span style={{ color: C.muted }}>{verse.ref} (KJV)</span></>)}
    </Frame>,
  );
}

export type GsAnnouncement = { title: string; body: string };

/** Saturday, to each current General Secretary: the next 3 weeks, announcements, the week's note. */
export function renderGsWeekly({ opening, programmes, announcements, note, closing, testNote }: { opening: string; programmes: AutoProgramme[]; announcements: GsAnnouncement[]; note: string; closing: string; testNote?: string }): Promise<Rendered> {
  return renderElement(
    <Frame label="For the General Secretaries" preheader="Programmes for the next 3 weeks, to announce in your fellowship." testNote={testNote}
      why="You’re getting this because you’re on the Committee of General Secretaries contact list.">
      {para(clean(opening))}
      <tr><td style={{ padding: '8px 28px 12px', fontFamily: DISPLAY, fontSize: 24, lineHeight: '28px', color: C.ink, textTransform: 'uppercase' }}>The next 3 weeks</td></tr>
      <ProgrammeList programmes={programmes} empty="No JCCF programmes in the next three weeks. We’ll write again next Saturday." />
      {announcements.length > 0 && (
        <>
          <tr><td style={{ padding: '8px 28px 12px', fontFamily: DISPLAY, fontSize: 24, lineHeight: '28px', color: C.ink, textTransform: 'uppercase' }}>Announcements</td></tr>
          {announcements.map((a, i) => <Fragment key={i}>{para(<><strong>{clean(a.title)}</strong>{a.body && <><br />{clean(a.body)}</>}</>)}</Fragment>)}
        </>
      )}
      {note.trim() && para(<><strong>This week:</strong> {clean(note.trim())}</>)}
      {para(clean(closing))}
    </Frame>,
  );
}

/** Monday, to everyone who asked for it: new this week, closing soon, usually opens this month, the safety line. */
export function renderScholarshipDigest({ content, intro, testNote }: { content: DigestContent; intro?: string | null; testNote?: string }): Promise<Rendered> {
  const heading = (text: string) => <tr><td style={{ padding: '8px 28px 12px', fontFamily: DISPLAY, fontSize: 24, lineHeight: '28px', color: C.ink, textTransform: 'uppercase' }}>{text}</td></tr>;
  const item = (o: DigestItem, i: number) => (
    <tr key={i}><td style={{ padding: '0 28px 18px', fontFamily: TEXT, fontSize: 15, lineHeight: '23px', color: C.ink }}>
      <strong style={{ fontSize: 16 }}>{clean(o.title)}</strong><br />
      <span style={{ color: C.muted }}>{[TYPE_LABEL[o.type], o.sponsor, o.levels.includes('Any') ? 'Any level' : o.levels.join(', '), o.amount].filter(Boolean).map((x) => clean(String(x))).join(' · ')}</span><br />
      <span style={{ fontWeight: 700 }}>{o.rolling || !o.deadline ? 'Rolling: no fixed deadline' : `Closes ${dayMonthYear(o.deadline)}`}</span>
      {' · '}{link(o.official_url, 'Apply on the official site')}
    </td></tr>
  );
  const preheader = content.fresh.length ? `New this week: ${content.fresh.map((o) => o.title).slice(0, 2).join(', ')}` : `Closing soon: ${content.closing.map((o) => o.title).slice(0, 2).join(', ')}`;
  return renderElement(
    <Frame label="Scholarships" preheader={clean(preheader)} testNote={testNote} why="You’re getting this because you asked for new scholarships every Monday.">
      {para(clean(intro?.trim() || 'Here are this week’s scholarships, internships, fellowships and grants for FUTA students, checked by the executives.'))}
      {content.fresh.length > 0 && <>{heading('New this week')}{content.fresh.map(item)}</>}
      {content.closing.length > 0 && <>{heading('Closing soon')}{content.closing.map(item)}</>}
      {content.opening.length > 0 && (
        <>
          {heading('Usually opens this month')}
          {content.opening.map((w, i) => <Fragment key={i}>{para(<><strong>{clean(w.name)}</strong><br /><span style={{ color: C.muted }}>Usually opens in {clean(openingLabel(w.usual_opening))}. Not open yet: watch the {w.official_url ? link(w.official_url, 'official site') : 'official site'}.</span></>, { fontSize: 15, lineHeight: '23px' })}</Fragment>)}
        </>
      )}
      <tr><td style={{ padding: '4px 28px 20px' }}>
        <div style={{ background: C.pale, border: `1px solid ${C.line}`, borderRadius: 12, padding: '12px 16px', fontFamily: TEXT, fontSize: 14, lineHeight: '21px', color: C.ink }}>
          <strong>Stay safe.</strong> {SAFETY}
        </div>
      </td></tr>
      <tr><td style={{ padding: '0 28px 24px' }}><PillButton label="See them all on the website" href={`${SITE.url}/scholarships`} tone="light" /></td></tr>
    </Frame>,
  );
}

export type DigestPerson = { name: string; lists: string; fellowship: string; phone: string; email: boolean };

/** For the executives (sendNotification): today's birthdays, including people without an email, and tomorrow's. */
export function renderDigest({ day, today, tomorrow }: { day: string; today: DigestPerson[]; tomorrow: DigestPerson[] }): Promise<Rendered> {
  const table = (rows: DigestPerson[]) => (
    <tr><td style={{ padding: '0 28px 16px' }}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ fontFamily: TEXT, fontSize: 14, lineHeight: '20px', color: C.ink }}>
        <tbody>{rows.map((r, i) => (
          <tr key={i}><td style={{ padding: '8px 0', borderBottom: `1px solid ${C.rule}` }}>
            <strong>{clean(r.name)}</strong>{r.email ? '' : ' (no email: call or text)'}<br />
            <span style={{ color: C.muted }}>{[r.lists, r.fellowship, r.phone].filter(Boolean).map(clean).join(' · ') || 'No other details'}</span>
          </td></tr>
        ))}</tbody>
      </table>
    </td></tr>
  );
  return renderElement(
    <Shell preheader={`${today.length} birthday${today.length === 1 ? '' : 's'} today`} bg={C.white}>
      <Header label="For the executives" />
      {gap(24)}
      <tr><td style={{ padding: '0 28px 12px', fontFamily: DISPLAY, fontSize: 30, lineHeight: '34px', color: C.ink, textTransform: 'uppercase' }}>Birthdays · {clean(dayMonthYear(day))}</td></tr>
      {today.length ? table(today) : para('No birthdays today.', { color: C.muted })}
      {tomorrow.length > 0 && <>{para(<strong>Tomorrow</strong>, { paddingBottom: 4 })}{table(tomorrow)}</>}
      {para(<>People with an email get a birthday email from the Household at 7 AM. {link(`${SITE.url}/backoffice/birthdays`, 'All birthdays')}</>, { fontSize: 14, color: C.muted })}
    </Shell>,
  );
}
