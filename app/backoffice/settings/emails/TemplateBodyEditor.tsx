'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import { useEffect, useMemo, useState } from 'react';
import { Toolbar } from '@/app/backoffice/newsletters/editor/CampaignEditor';
import { extensions } from '@/app/backoffice/newsletters/editor/extensions';
import { emailTemplateHtml, escapeEmailHtml, fillEmailTemplate } from '@/lib/email-templates/variables';

const docFromText = (text: string): JSONContent => ({ type: 'doc', content: text.split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) });
const textFromDoc = (doc: unknown): string => {
  if (!doc || typeof doc !== 'object') return '';
  const n = doc as { text?: string; content?: unknown[]; type?: string; attrs?: Record<string, unknown> };
  if (typeof n.text === 'string') return n.text;
  if (n.type === 'emailButton') return String(n.attrs?.label ?? '');
  return (n.content ?? []).map(textFromDoc).join(n.type === 'doc' ? '\n' : '');
};
const sampleValues: Record<string, string> = { first_name: 'Ada', sender_name: 'Ada', programme: 'Household Night', year: '2026', date_without_year: '24 December', count_changed: '2', list_items: 'Example opportunity', review_link: 'https://jccffuta.org/backoffice/opportunities', unsubscribe_link: 'https://jccffuta.org/unsubscribe' };

export function TemplateBodyEditor({ value, initialDoc, variables }: { value: string; initialDoc?: unknown; variables: readonly string[] }) {
  const initial = (initialDoc && typeof initialDoc === 'object' && (initialDoc as { type?: string }).type === 'doc' ? initialDoc : docFromText(value)) as JSONContent;
  const [json, setJson] = useState(() => JSON.stringify(initial));
  const [delayedJson, setDelayedJson] = useState(() => JSON.stringify(initial));
  const editor = useEditor({
    extensions,
    content: initial,
    immediatelyRender: false,
    editorProps: { attributes: { class: 'min-h-56 rounded-bo-md border border-bo-line bg-bo-surface p-4 text-bo-body outline-none', 'aria-label': 'Automatic email message', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: e }) => setJson(JSON.stringify(e.getJSON())),
  });
  useEffect(() => {
    const timer = window.setTimeout(() => setDelayedJson(json), 350);
    return () => window.clearTimeout(timer);
  }, [json]);

  const html = useMemo(() => {
    let doc: unknown;
    try { doc = JSON.parse(delayedJson); } catch { doc = docFromText(value); }
    const rendered = emailTemplateHtml({ doc });
    const safeSamples = Object.fromEntries(Object.entries(sampleValues).map(([key, sample]) => [key, escapeEmailHtml(sample).replace(/\n/g, '<br>')]));
    const content = fillEmailTemplate(rendered, safeSamples);
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${content}</body></html>`;
  }, [delayedJson, value]);

  const c = () => editor?.chain().focus();
  const variable = (name: string) => c()?.insertContent(`{{${name}}}`).run();
  return <div className="flex flex-col gap-3">
    {editor && <Toolbar editor={editor} template="newsletter" canUpload showNameMenu={false} />}
    {!!variables.length && <div className="flex flex-wrap items-center gap-2"><span className="text-bo-small text-bo-ink-muted">Variables</span>{variables.map((name) => <button key={name} type="button" onClick={() => variable(name)} className="min-h-9 rounded-bo-pill border border-bo-line px-3 font-mono text-bo-small">{'{{'}{name}{'}}'}</button>)}</div>}
    <EditorContent editor={editor} />
    <input type="hidden" name="text" value={json} />
    <section aria-label="Preview" className="rounded-bo-md border border-bo-line bg-bo-surface-muted p-3">
      <div className="mb-3"><h3 className="text-bo-small font-semibold">Live preview</h3><p className="text-bo-small text-bo-ink-muted">Sample values only. Updates shortly after editing.</p></div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        <div className="shrink-0"><p className="mb-1 text-bo-caption font-semibold">Desktop · 600 px</p><iframe title="Desktop email preview" srcDoc={html} sandbox="allow-same-origin" className="h-[460px] w-[600px] border border-bo-line bg-bo-surface" /></div>
        <div className="shrink-0"><p className="mb-1 text-bo-caption font-semibold">Phone · 390 px</p><iframe title="Phone email preview" srcDoc={html} sandbox="allow-same-origin" className="h-[460px] w-[390px] border border-bo-line bg-bo-surface" /></div>
      </div>
    </section>
  </div>;
}
