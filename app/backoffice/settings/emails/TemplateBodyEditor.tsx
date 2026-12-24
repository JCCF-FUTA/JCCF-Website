'use client';

import { useEditor, EditorContent } from '@tiptap/react';
import { extensions } from '@/app/backoffice/newsletters/editor/extensions';
import { useEffect, useState } from 'react';

const docFromText = (text: string) => ({ type: 'doc', content: text.split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) });
const textFromDoc = (doc: unknown): string => {
  if (!doc || typeof doc !== 'object') return '';
  const n = doc as { text?: string; content?: unknown[]; type?: string };
  if (typeof n.text === 'string') return n.text;
  return (n.content ?? []).map(textFromDoc).join(n.type === 'doc' ? '\n' : '');
};
const sampleValues: Record<string, string> = { first_name: 'Alex', sender_name: 'Alex', programme: 'Household Night', year: '2026', date_without_year: '24 December', count_changed: '2', list_items: '• Example opportunity', review_link: 'jccffuta.org/backoffice/opportunities', unsubscribe_link: 'jccffuta.org/unsubscribe' };

export function TemplateBodyEditor({ value }: { value: string }) {
  const [json, setJson] = useState(() => JSON.stringify(docFromText(value)));
  const [preview, setPreview] = useState(value);
  const editor = useEditor({
    extensions,
    content: docFromText(value),
    immediatelyRender: false,
    editorProps: { attributes: { class: 'min-h-56 rounded-bo-md border border-bo-line bg-bo-surface p-4 text-bo-body outline-none', 'aria-label': 'Automatic email message', role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: e }) => {
      const doc = e.getJSON();
      setJson(JSON.stringify(doc));
      setPreview(textFromDoc(doc));
    },
  });
  useEffect(() => {
    if (!editor) return;
    const next = docFromText(value);
    if (textFromDoc(editor.getJSON()) !== value) editor.commands.setContent(next);
  }, [editor, value]);
  const display = preview.replace(/{{\s*([a-z0-9_]+)\s*}}/gi, (_token, name: string) => sampleValues[name] ?? '');
  return <div className="flex flex-col gap-3">
    <div className="flex flex-wrap gap-2 border-b border-bo-line pb-2" aria-label="Text formatting">
      <button type="button" onClick={() => editor?.chain().focus().toggleBold().run()} className="min-h-10 rounded-bo-sm border border-bo-line px-3 font-semibold">Bold</button>
      <button type="button" onClick={() => editor?.chain().focus().toggleItalic().run()} className="min-h-10 rounded-bo-sm border border-bo-line px-3 italic">Italic</button>
      <button type="button" onClick={() => editor?.chain().focus().toggleBulletList().run()} className="min-h-10 rounded-bo-sm border border-bo-line px-3">Bullet list</button>
      <button type="button" onClick={() => editor?.chain().focus().toggleOrderedList().run()} className="min-h-10 rounded-bo-sm border border-bo-line px-3">Numbered list</button>
    </div>
    <EditorContent editor={editor} />
    <input type="hidden" name="text" value={json} />
    <div className="rounded-bo-md bg-bo-surface-muted p-3"><p className="mb-1 text-bo-small font-semibold">Sample preview</p><p className="whitespace-pre-wrap text-bo-body">{display}</p></div>
  </div>;
}
