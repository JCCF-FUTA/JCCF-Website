'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import { Placeholder } from '@tiptap/extensions';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import {
  OFFICES, PREHEADER_WARN, SUBJECT_WARN, TEMPLATES,
  type Announcement, type Draft, type Hero, type Office, type Template,
} from '@/lib/newsletter/content';
import { hasWords } from '@/lib/newsletter/drafts';
import { ConfirmButton } from '../../ConfirmButton';
import { RowMenu } from '../../RowMenu';
import { Button } from '@/components/backoffice/ui/Button';
import { Drawer } from '@/components/backoffice/ui/Drawer';
import { createDraft, deleteDraft, saveDraft } from '../actions';
import { CopyWhatsApp } from '../CopyWhatsApp';
import { AttachFiles } from './AttachFiles';
import { BlockDialog, field, type DialogKind, type DialogValues } from './BlockDialog';
import { CardPicker, type PickerKind } from './CardPicker';
import { extensions } from './extensions';
import { uploadImage } from './upload';
import { saveAutomaticTemplateDraft } from '@/app/backoffice/settings/emails/actions';
import { PreviewPane } from './PreviewPane';
import { SendPanel, type ContactListOption, type SavedList } from './SendPanel';
import { AutomaticTestPanel } from '@/app/backoffice/messages/automatic/[key]/AutomaticTestPanel';

const AUTOSAVE_MS = 10_000;

export type SendState = {
  /** The saved draft's id; null until the first save of a new message. */
  id: string | null;
  draft: Draft;
  dirty: boolean;
  tested: boolean;
  /** Saves now; resolves to the draft's id, or false if it couldn't be saved. */
  save: () => Promise<string | false>;
  setAudience: (a: Draft['audience']) => void;
  markTested: () => void;
};

type Props = {
  /** The saved draft; null for a new message (not saved yet) or in preview mode. */
  id: string | null;
  /** Saving is possible (a database). False in preview mode. Defaults to whether there is an id. */
  canSave?: boolean;
  initial: Draft;
  initialTested: boolean;
  canUpload: boolean;
  /** Shown next to the save status (today's sending allowance) */
  headerExtra?: React.ReactNode;
  /** Fixed template editor for an automatic email. */
  automatic?: { key: string; name: string; when: string; audience: string; variables: readonly string[] };
  lists?: SavedList[];
  contactLists?: ContactListOption[];
  subscribers?: number;
  canSend?: boolean;
};

/** Writing a campaign: template, subject, the template's own fields, and the message body. */
export function CampaignEditor({
  id: savedIdProp,
  canSave: canSaveProp,
  initial,
  initialTested,
  canUpload,
  headerExtra,
  automatic,
  lists = [],
  contactLists = [],
  subscribers = 0,
  canSend = false,
}: Props) {
  const router = useRouter();
  const canSave = canSaveProp ?? !!savedIdProp;
  // A new message has no id until its first save creates the draft.
  const [id, setId] = useState<string | null>(savedIdProp);
  const [draft, setDraft] = useState<Draft>(initial);
  const [dirty, setDirty] = useState(false);
  const [tested, setTested] = useState(initialTested);
  // Under 1200px the preview opens in a full-screen sheet instead of the sticky column.
  const [previewOpen, setPreviewOpen] = useState(false);
  const [save, setSave] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; at?: string; error?: string }>({ state: 'idle' });
  const draftRef = useRef(draft);
  const version = useRef(0);

  const update = useCallback((fn: (d: Draft) => Draft) => {
    setDraft((d) => {
      const next = fn(d);
      draftRef.current = next;
      return next;
    });
    version.current++;
    setDirty(true);
    setTested(false);
  }, []);

  const creating = useRef(false);
  const doSave = useCallback(async (manual = false): Promise<string | false> => {
    if (!canSave) return false;
    const v = version.current;
    const body = JSON.parse(JSON.stringify(draftRef.current)) as Draft;
    if (automatic) {
      setSave({ state: 'saving' });
      const res = await saveAutomaticTemplateDraft(automatic.key, body, manual);
      if (!res.ok) { setSave({ state: 'error', error: res.error }); return false; }
      if (version.current === v) setDirty(false);
      setSave({ state: 'saved', at: res.savedAt });
      if (manual) router.refresh();
      return automatic.key;
    }
    if (!id) {
      // The first save creates the draft (once, even if autosave and the button race).
      if (creating.current) return false;
      creating.current = true;
      setSave({ state: 'saving' });
      const res = await createDraft(body, manual);
      creating.current = false;
      if (!res.ok) { setSave({ state: 'error', error: res.error }); return false; }
      setId(res.id);
      // Same page, its own address now (no reload, so the editor keeps its place).
      window.history.replaceState(null, '', `/backoffice/newsletters/${res.id}`);
      if (version.current === v) setDirty(false);
      setSave({ state: 'saved', at: res.savedAt });
      return res.id;
    }
    setSave({ state: 'saving' });
    const res = await saveDraft(id, body);
    if (!res.ok) { setSave({ state: 'error', error: res.error }); return false; }
    if (version.current === v) { setDirty(false); setTested(res.tested); }
    setSave({ state: 'saved', at: res.savedAt });
    return id;
  }, [id, canSave, automatic, router]);

  // Autosave every 10 seconds while there are unsaved changes. A new message waits for a subject or message.
  const worthSaving = !!id || hasWords(draft);
  useEffect(() => {
    if (!canSave || !dirty || !worthSaving) return;
    const t = setTimeout(() => doSave(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [canSave, dirty, worthSaving, draft, doSave]);

  // Warn before leaving with unsaved changes (a new message only once there's something worth keeping).
  useEffect(() => {
    if (!dirty || !canSave || !worthSaving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, canSave, worthSaving]);

  const editor = useEditor({
    extensions: [...extensions, Placeholder.configure({ placeholder: 'Write your message. Start with “Dear Household,”' })],
    content: initial.content.doc,
    immediatelyRender: false,
    editorProps: { attributes: { class: 'text-bo-ink', 'aria-label': 'Message', 'aria-multiline': 'true', role: 'textbox' } },
    onUpdate: ({ editor: e }) => {
      const doc = JSON.parse(JSON.stringify(e.getJSON())); // plain JSON only, so it can go to server actions
      update((d) => ({ ...d, content: { ...d.content, doc } }));
    },
  });

  const t = draft.template;
  const setHero = (k: keyof Hero, v: string) => update((d) => ({ ...d, content: { ...d.content, hero: { ...d.content.hero!, [k]: v } } }));
  const setAnn = (k: keyof Announcement, v: string) => update((d) => ({ ...d, content: { ...d.content, announcement: { ...d.content.announcement!, [k]: v } } }));
  const [filling, setFilling] = useState(false);
  const sendState: SendState = {
    id,
    draft,
    dirty,
    tested,
    save: () => doSave(true),
    // Who it goes to doesn't change the email, so it doesn't need a new test.
    setAudience: (audience) => {
      version.current++;
      setDraft((d) => (draftRef.current = { ...d, audience }));
      setDirty(true);
    },
    markTested: () => setTested(true),
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 medium:flex-row medium:items-end medium:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-bo-title-lg font-semibold break-words">{automatic?.name ?? (draft.subject.trim() || 'Untitled message')}</h1>
          {automatic && <><p className="text-bo-small text-bo-ink-muted"><code>{automatic.key}</code> · {automatic.when}</p><a href="/backoffice/automations" className="text-bo-small font-semibold text-bo-brand-strong underline">Back to Automatic &amp; sending</a></>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {headerExtra}
          {!automatic && <CopyWhatsApp draft={draft} />}
          <SaveStatus canSave={canSave} saved={!!id} dirty={dirty} save={save} />
          {canSave && (
            <button type="button" onClick={() => doSave(true)} disabled={(!dirty && !!id) || save.state === 'saving'}
              className="state-layer inline-flex h-12 items-center gap-1.5 rounded-bo-pill border border-bo-line bg-bo-surface px-4 text-bo-nav font-semibold disabled:opacity-50">
              <Icon name="drafts" size={20} /> Save draft
            </button>
          )}
          {id && !automatic && (
            <RowMenu label="More for this draft">
              <form action={deleteDraft.bind(null, id)}>
                <ConfirmButton question="Delete this draft? You can restore it from Recently deleted for 30 days." icon="delete" variant="danger-text">Delete draft</ConfirmButton>
              </form>
            </RowMenu>
          )}
        </div>
      </div>

      <div className="grid gap-6 large:grid-cols-2 large:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {!automatic && <Section title="Template">
            <div role="radiogroup" aria-label="Template" className="grid gap-2 medium:grid-cols-3">
              {(Object.keys(TEMPLATES) as Template[]).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={t === k} onClick={() => update((d) => ({ ...d, template: k }))}
                  className={cn('state-layer flex flex-col items-start gap-1 rounded-bo-md border p-3 text-left',
                    t === k ? 'border-2 border-bo-ink bg-bo-brand-tint/40 p-[11px]' : 'border-bo-line bg-bo-surface')}>
                  <span className="text-bo-nav font-semibold">{TEMPLATES[k].label}</span>
                  <span className="text-bo-small text-bo-ink-muted">{TEMPLATES[k].hint}</span>
                </button>
              ))}
            </div>
          </Section>}

          <Section title="Subject and preview text">
            <Counted label="Subject" hint="[First name] works here too." value={draft.subject} warnAt={SUBJECT_WARN} warn="Long subjects get cut off on phones."
              onChange={(v) => update((d) => ({ ...d, subject: v }))} max={200} />
            <Counted label="Preview text" hint="Shown after the subject in the inbox. Don’t repeat the subject." value={draft.preheader} warnAt={PREHEADER_WARN}
              warn="Most inboxes show about 90 characters." onChange={(v) => update((d) => ({ ...d, preheader: v }))} max={300} />
          </Section>

          {t === 'newsletter' && (
            <Section title="Top of the email" intro="Optional. Leave the headline empty to start straight with the message.">
              <div className="grid gap-4 medium:grid-cols-2">
                <TextField label="Headline" value={draft.content.hero!.headline} onChange={(v) => setHero('headline', v)} max={60} placeholder="A new session," />
                <TextField label="Second line, in red" value={draft.content.hero!.highlight} onChange={(v) => setHero('highlight', v)} max={40} placeholder="one Household" />
              </div>
              <TextField label="One line under it" value={draft.content.hero!.subline} onChange={(v) => setHero('subline', v)} max={160} />
              <HeroImage hero={draft.content.hero!} canUpload={canUpload} onChange={(src, alt) => { setHero('imageUrl', src); setHero('imageAlt', alt); }} />
            </Section>
          )}

          {t === 'announcement' && (
            <Section title="The programme" intro="Big and clear: the date is the first thing people see.">
              <button type="button" onClick={() => setFilling(true)}
                className="state-layer inline-flex h-11 items-center gap-1.5 self-start rounded-bo-pill border border-bo-line bg-bo-surface px-4 text-bo-nav font-semibold">
                <Icon name="event" size={20} /> Fill from a programme
              </button>
              {filling && (
                <CardPicker kind="programme" title="Fill from a programme" onClose={() => setFilling(false)}
                  onPickProgramme={(p) => {
                    setFilling(false);
                    const f = p.fill;
                    update((d) => ({
                      ...d,
                      subject: d.subject.trim() ? d.subject : p.title,
                      preheader: d.preheader.trim() ? d.preheader : p.line,
                      content: {
                        ...d.content,
                        announcement: { ...d.content.announcement!, weekday: f.weekday, date: f.date, title: f.title, time: f.time, venue: f.venue, buttonLabel: f.buttonLabel, buttonUrl: f.buttonUrl },
                      },
                    }));
                  }} />
              )}
              <div className="grid gap-4 medium:grid-cols-2">
                <TextField label="Headline, first line" value={draft.content.announcement!.title} onChange={(v) => setAnn('title', v)} max={60} placeholder="Combined Sunday Service" />
                <TextField label="Headline, second line in red" value={draft.content.announcement!.highlight ?? ''} onChange={(v) => setAnn('highlight', v)} max={40} placeholder="One Household" />
              </div>
              <TextField label="Grey subtitle" value={draft.content.announcement!.subline ?? ''} onChange={(v) => setAnn('subline', v)} max={160} />
              <HeroImage hero={{ headline: '', highlight: '', subline: '', imageUrl: draft.content.announcement!.imageUrl ?? '', imageAlt: draft.content.announcement!.imageAlt ?? '' }} canUpload={canUpload}
                onChange={(src, alt) => { setAnn('imageUrl', src); setAnn('imageAlt', alt); }} />
              <div className="grid gap-4 medium:grid-cols-2">
                <TextField label="Day" value={draft.content.announcement!.weekday} onChange={(v) => setAnn('weekday', v)} max={20} placeholder="Sunday" />
                <TextField label="Date" value={draft.content.announcement!.date} onChange={(v) => setAnn('date', v)} max={30} placeholder="17 January" />
              </div>
              <div className="grid gap-4 medium:grid-cols-3">
                <TextField label="Time" value={draft.content.announcement!.time} onChange={(v) => setAnn('time', v)} max={30} placeholder="4:00 PM" />
                <TextField label="Venue" value={draft.content.announcement!.venue} onChange={(v) => setAnn('venue', v)} max={60} />
                <TextField label="Live" value={draft.content.announcement!.live} onChange={(v) => setAnn('live', v)} max={60} hint="Empty if it isn’t streamed." />
              </div>
              <div className="grid gap-4 medium:grid-cols-2">
                <TextField label="Button text" value={draft.content.announcement!.buttonLabel} onChange={(v) => setAnn('buttonLabel', v)} max={40} />
                <TextField label="Button goes to" value={draft.content.announcement!.buttonUrl} onChange={(v) => setAnn('buttonUrl', v)} max={300} />
              </div>
            </Section>
          )}

          <Section title={t === 'announcement' ? 'A few words about it' : 'Message'} intro={`${t === 'letter' ? 'A letter is text only: no photos or cards, so it reads like a real letter. ' : t === 'announcement' ? 'One short paragraph works best. ' : ''}Type [First name] or [Full name] (or use “Name”) to greet each person by name.`}>
            <div className="nl-editor overflow-hidden rounded-bo-md border border-bo-line-strong">
              {editor && <Toolbar editor={editor} template={t} canUpload={canUpload} variableTokens={automatic?.variables} />}
              <EditorContent editor={editor} />
            </div>
          </Section>

          <Section title="Signed by">
              <div className={cn('grid gap-4', t === 'letter' && 'medium:grid-cols-2')}>
                <label className="flex flex-col gap-1.5">
                  <span className="text-bo-nav font-semibold">Office</span>
                  <select value={draft.signatureOffice ?? 'Household Executive'} onChange={(e) => update((d) => ({ ...d, signatureOffice: e.target.value as Office }))} className={field}>
                    {OFFICES.map((o) => <option key={o} value={o}>{o === 'Household Executive' ? 'The Household Executive' : o}</option>)}
                  </select>
                </label>
                {t === 'letter' && (
                  <TextField label="Name" value={draft.content.signerName ?? ''} onChange={(v) => update((d) => ({ ...d, content: { ...d.content, signerName: v } }))} max={80} hint="The person signing, e.g. the President’s full name." />
                )}
              </div>
          </Section>

          <Section title="Attached files" intro="Optional. A memo, form or programme booklet people can download.">
            <AttachFiles files={draft.content.files ?? []} onChange={(files) => update((d) => ({ ...d, content: { ...d.content, files } }))} />
          </Section>

          {automatic && <Section title="Who gets it"><p className="text-bo-body text-bo-ink-muted">{automatic.audience}. The recipient list is set by the automatic email send path.</p></Section>}

          {automatic ? (
            <AutomaticTestPanel templateKey={automatic.key} enabled={canSave} state={sendState} />
          ) : (
            <SendPanel id={id} lists={lists} contactLists={contactLists} subscribers={subscribers} canSend={canSend && canSave} s={sendState} />
          )}
        </div>

        <div className="hidden min-w-0 large:sticky large:top-6 large:block"><PreviewPane draft={draft} /></div>
        <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 flex justify-end min-[48rem]:bottom-6 large:hidden">
          <Button type="button" icon="visibility" onClick={() => setPreviewOpen(true)} className="shadow-bo-pop">Preview</Button>
        </div>
        <Drawer open={previewOpen} onClose={() => setPreviewOpen(false)} title="Preview" side="full" className="large:hidden">
          {previewOpen && <PreviewPane draft={draft} />}
        </Drawer>
      </div>
    </div>
  );
}

function SaveStatus({ canSave, saved, dirty, save }: { canSave: boolean; saved: boolean; dirty: boolean; save: { state: string; at?: string; error?: string } }) {
  if (!canSave) return <span className="text-bo-body text-bo-ink-muted">Preview: nothing is saved</span>;
  if (!saved && save.state !== 'saving' && save.state !== 'error') return <span role="status" className="text-bo-body text-bo-ink-muted">Not saved yet. It saves once you write a subject or message.</span>;
  const time = save.at ? new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', timeStyle: 'short' }).format(new Date(save.at)) : '';
  return (
    <span role="status" className={cn('text-bo-body', save.state === 'error' ? 'text-bo-danger' : 'text-bo-ink-muted')}>
      {save.state === 'error' ? `Not saved: ${save.error}` : save.state === 'saving' ? 'Saving…' : dirty ? 'Unsaved changes' : time ? `Saved ${time}` : 'All changes saved'}
    </span>
  );
}

function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-bo-xl border border-bo-line bg-bo-surface p-5 medium:p-6">
      <div>
        <h2 className="text-bo-title font-semibold">{title}</h2>
        {intro && <p className="text-bo-body text-bo-ink-muted">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function TextField({ label, value, onChange, max, placeholder, hint }: { label: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-bo-nav font-semibold">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} placeholder={placeholder} className={field} />
      {hint && <span className="text-bo-small text-bo-ink-muted">{hint}</span>}
    </label>
  );
}

function Counted({ label, hint, value, warnAt, warn, onChange, max }: { label: string; hint?: string; value: string; warnAt: number; warn: string; onChange: (v: string) => void; max: number }) {
  const over = value.length > warnAt;
  const idHint = `${label.replace(/\s/g, '-').toLowerCase()}-count`;
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex justify-between gap-3 text-bo-nav font-semibold">
        {label}
        <span id={idHint} className={cn('font-normal tabular-nums', over ? 'text-bo-warning' : 'text-bo-ink-muted')}>{value.length}/{warnAt}</span>
      </span>
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} className={field} aria-describedby={idHint} />
      {over ? <span className="text-bo-small text-bo-warning">{warn}</span> : hint && <span className="text-bo-small text-bo-ink-muted">{hint}</span>}
    </label>
  );
}

function HeroImage({ hero, canUpload, onChange }: { hero: Hero; canUpload: boolean; onChange: (src: string, alt: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    try { onChange(await uploadImage(file), hero.imageAlt); } catch (err) { setError((err as Error).message); } finally { setBusy(false); e.target.value = ''; }
  }
  return (
    <div className="flex flex-col gap-3">
      <span className="text-bo-nav font-semibold">Photo under the headline <span className="font-normal text-bo-ink-muted">(optional)</span></span>
      {hero.imageUrl && (
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote Cloudinary preview in the admin only */}
          <img src={hero.imageUrl} alt="" className="h-20 w-36 rounded-bo-sm object-cover" />
          <button type="button" onClick={() => onChange('', '')} className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-danger"><Icon name="delete" size={20} /> Remove</button>
        </div>
      )}
      <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={onFile} disabled={!canUpload || busy} aria-label="Upload a photo for the top of the email"
        className="text-bo-body file:mr-3 file:h-11 file:rounded-bo-pill file:border file:border-bo-line file:bg-bo-surface file:px-4 file:font-semibold" />
      {busy && <p role="status" className="flex items-center gap-2 text-bo-body"><Icon name="progress_activity" size={20} className="animate-spin" /> Uploading…</p>}
      {!canUpload && <p className="text-bo-small text-bo-ink-muted">Photo uploads need Cloudinary keys (SETUP.md).</p>}
      {error && <p role="alert" className="text-bo-small text-bo-danger">{error}</p>}
      {hero.imageUrl && (
        <TextField label="Describe the photo" value={hero.imageAlt} onChange={(v) => onChange(hero.imageUrl, v)} max={200}
          hint={hero.imageAlt.trim() ? undefined : 'Required: read aloud to people using screen readers.'} />
      )}
    </div>
  );
}

// ───────────── Toolbar ─────────────

type Dialog = { kind: DialogKind; initial: DialogValues; editing: boolean } | null;
const BLOCK_KIND: Record<string, DialogKind> = { emailButton: 'button', scripture: 'scripture', image: 'image' };
const CARD_KIND: Record<string, PickerKind> = { programmeCard: 'programme', sermonCard: 'sermon' };

export function Toolbar({ editor, template, canUpload, showNameMenu = true, variableTokens }: { editor: Editor; template: Template; canUpload: boolean; showNameMenu?: boolean; variableTokens?: readonly string[] }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [picker, setPicker] = useState<{ kind: PickerKind; editing: boolean } | null>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const sel = e.state.selection;
      const node = sel instanceof NodeSelection ? sel.node : null;
      return {
        h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
        bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'),
        bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), quote: e.isActive('blockquote'),
        link: e.isActive('link'), canUndo: e.can().undo(), canRedo: e.can().redo(),
        block: node && (BLOCK_KIND[node.type.name] || CARD_KIND[node.type.name] || node.type.name === 'giveBlock') ? { type: node.type.name, attrs: node.attrs } : null,
      };
    },
  });
  const c = () => editor.chain().focus();
  // New blocks go after a selected block instead of replacing it.
  const insertBlock = (content: Record<string, unknown>) => {
    const sel = editor.state.selection;
    return sel instanceof NodeSelection ? c().insertContentAt(sel.to, content).run() : c().insertContent(content).run();
  };
  const rich = template === 'newsletter';
  const headings = template !== 'announcement';

  function openLink() {
    const href = editor.getAttributes('link').href as string | undefined;
    setDialog({ kind: 'link', initial: { href: href ?? '' }, editing: !!href });
  }
  function editBlock() {
    if (!s.block) return;
    if (CARD_KIND[s.block.type]) { setPicker({ kind: CARD_KIND[s.block.type], editing: true }); return; }
    const kind = BLOCK_KIND[s.block.type];
    if (!kind) return;
    setDialog({ kind, initial: Object.fromEntries(Object.entries(s.block.attrs).map(([k, v]) => [k, v == null ? '' : String(v)])), editing: true });
  }
  function onSave(v: DialogValues) {
    const d = dialog!;
    setDialog(null);
    if (d.kind === 'link') {
      if (editor.state.selection.empty && !editor.isActive('link')) c().insertContent({ type: 'text', text: v.href, marks: [{ type: 'link', attrs: { href: v.href } }] }).run();
      else c().extendMarkRange('link').setLink({ href: v.href }).run();
      return;
    }
    const attrs = d.kind === 'button' ? { label: v.label, url: v.url }
      : d.kind === 'scripture' ? { text: v.text, reference: v.reference }
      : { src: v.src, alt: v.alt, href: v.href || null };
    const type = d.kind === 'button' ? 'emailButton' : d.kind;
    if (d.editing) c().updateAttributes(type, attrs).run();
    else insertBlock({ type, attrs });
  }
  function onPickCard(type: 'programmeCard' | 'sermonCard', attrs: Record<string, string>) {
    const editing = picker?.editing;
    setPicker(null);
    if (editing) c().updateAttributes(type, attrs).run();
    else insertBlock({ type, attrs });
  }
  function onRemove() {
    const d = dialog!;
    setDialog(null);
    if (d.kind === 'link') c().extendMarkRange('link').unsetLink().run();
    else c().deleteSelection().run();
  }

  return (
    <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-bo-line bg-bo-surface-muted p-1.5">
      {headings && (<>
        <Tool icon="format_h2" label="Heading" active={s.h2} onClick={() => c().toggleHeading({ level: 2 }).run()} />
        <Tool icon="format_h3" label="Small heading" active={s.h3} onClick={() => c().toggleHeading({ level: 3 }).run()} />
        <Sep />
      </>)}
      <Tool icon="format_bold" label="Bold" active={s.bold} onClick={() => c().toggleBold().run()} />
      <Tool icon="format_italic" label="Italic" active={s.italic} onClick={() => c().toggleItalic().run()} />
      <Tool icon="format_underlined" label="Underline" active={s.underline} onClick={() => c().toggleUnderline().run()} />
      <Tool icon="link" label={s.link ? 'Edit link' : 'Link'} active={s.link} onClick={openLink} />
      {showNameMenu && <NameMenu onInsert={(token) => c().insertContent(token).run()} />}
      {variableTokens?.map((token) => <button key={token} type="button" title={`Insert {{${token}}}`} onClick={() => c().insertContent(`{{${token}}}`).run()}
        className="state-layer inline-flex min-h-11 items-center rounded-bo-sm px-2 font-mono text-bo-caption font-semibold text-bo-ink">{'{{'}{token}{'}}'}</button>)}
      <Sep />
      <Tool icon="format_list_bulleted" label="Bulleted list" active={s.bullet} onClick={() => c().toggleBulletList().run()} />
      <Tool icon="format_list_numbered" label="Numbered list" active={s.ordered} onClick={() => c().toggleOrderedList().run()} />
      {headings && <Tool icon="format_quote" label="Quote" active={s.quote} onClick={() => c().toggleBlockquote().run()} />}
      {headings && <Tool icon="horizontal_rule" label="Divider" onClick={() => c().setHorizontalRule().run()} />}
      {rich && (<>
        <Sep />
        <Tool icon="image" label="Photo" onClick={() => setDialog({ kind: 'image', initial: {}, editing: false })} />
        <Tool icon="buttons_alt" label="Button" onClick={() => setDialog({ kind: 'button', initial: {}, editing: false })} />
        <Tool icon="menu_book" label="Scripture" onClick={() => setDialog({ kind: 'scripture', initial: {}, editing: false })} />
        <Tool icon="volunteer_activism" label="Give button" onClick={() => insertBlock({ type: 'giveBlock' })} />
        <Tool icon="event" label="Programme" onClick={() => setPicker({ kind: 'programme', editing: false })} />
        <Tool icon="play_circle" label="Sermon" onClick={() => setPicker({ kind: 'sermon', editing: false })} />
      </>)}
      <Sep />
      <Tool icon="undo" label="Undo" disabled={!s.canUndo} onClick={() => c().undo().run()} />
      <Tool icon="redo" label="Redo" disabled={!s.canRedo} onClick={() => c().redo().run()} />
      {s.block && (
        <div className="ml-auto flex gap-1">
          {(BLOCK_KIND[s.block.type] || CARD_KIND[s.block.type]) && (
            <button type="button" onClick={editBlock} className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill bg-bo-ink px-3 text-bo-nav font-semibold text-bo-on-ink">
              <Icon name="edit" size={20} /> {CARD_KIND[s.block.type] ? 'Choose another' : 'Edit block'}
            </button>
          )}
          <button type="button" onClick={() => c().deleteSelection().run()} className="state-layer inline-flex h-11 items-center gap-1 rounded-bo-pill px-3 text-bo-nav font-semibold text-bo-danger">
            <Icon name="delete" size={20} /> Remove
          </button>
        </div>
      )}
      {picker && (
        <CardPicker kind={picker.kind} title={`${picker.editing ? 'Choose another' : 'Add a'} ${picker.kind}`} onClose={() => setPicker(null)}
          onPickProgramme={({ slug, title, day, month, line, url }) => onPickCard('programmeCard', { slug, title, day, month, line, url })}
          onPickSermon={({ title, preacher, duration, youtubeId, url, audioUrl }) => onPickCard('sermonCard', { title, preacher, duration, youtubeId, url, audioUrl })} />
      )}
      {dialog && (
        <BlockDialog kind={dialog.kind} initial={dialog.initial} editing={dialog.editing} canUpload={canUpload}
          onSave={onSave} onRemove={onRemove} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function Tool({ icon, label, active, disabled, onClick }: { icon: string; label: string; active?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={active ?? undefined}
      className={cn('state-layer inline-flex size-11 items-center justify-center rounded-bo-sm disabled:opacity-40', active ? 'bg-bo-brand-tint text-bo-ink' : 'text-bo-ink')}>
      <Icon name={icon} size={20} />
    </button>
  );
}

/** "Name": puts [First name] or [Full name] at the cursor. Each person sees their own name. */
function NameMenu({ onInsert }: { onInsert: (token: string) => void }) {
  // Fixed to the viewport, so the editor's rounded-bo-sm (clipped) frame doesn't cut it off. Closes on scroll.
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const close = () => setAt(null);
  useEffect(() => {
    if (!at) return;
    window.addEventListener('scroll', close, { capture: true, once: true });
    window.addEventListener('resize', close, { once: true });
    return () => { window.removeEventListener('scroll', close, { capture: true }); window.removeEventListener('resize', close); };
  }, [at]);
  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    if (at) return close();
    const r = e.currentTarget.getBoundingClientRect();
    setAt({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 264)) });
  }
  const pick = (token: string) => { close(); onInsert(token); };
  return (
    <div onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && at) { e.stopPropagation(); close(); } }}>
      <button type="button" onClick={toggle} aria-expanded={!!at} aria-haspopup="true" title="Add the reader’s name"
        className={cn('state-layer inline-flex h-11 items-center gap-1 rounded-bo-sm px-2 text-bo-nav font-semibold', at ? 'bg-bo-brand-tint text-bo-ink' : 'text-bo-ink')}>
        <Icon name="person" size={20} /> Name
      </button>
      {at && (
        <div style={at} className="fixed z-30 flex w-64 flex-col rounded-bo-md border border-bo-line bg-bo-surface p-1 shadow-bo-pop">
          {([['[First name]', 'First name', 'Dear Tolu,'], ['[Full name]', 'Full name', 'Dear Tolu Adeyemi,']] as const).map(([token, label, eg]) => (
            <button key={token} type="button" onClick={() => pick(token)} className="state-layer flex min-h-12 flex-col items-start justify-center rounded-bo-sm px-3 text-left">
              <span className="text-bo-nav font-semibold">{label}</span>
              <span className="text-bo-small text-bo-ink-muted">e.g. “{eg}”</span>
            </button>
          ))}
          <p className="border-t border-bo-line px-3 py-2 text-bo-small text-bo-ink-muted">People without a name on file see “friend”.</p>
        </div>
      )}
    </div>
  );
}

const Sep = () => <span aria-hidden className="mx-1 h-6 w-px bg-bo-line" />;
