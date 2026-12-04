import { Extension, mergeAttributes, Node } from '@tiptap/react';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { NAME_TOKEN } from '@/lib/newsletter/personalise';

/**
 * The editor's blocks. Each maps 1:1 to a block in lib/newsletter/render.tsx, which is the only thing
 * that turns them into email HTML. Inside the editor they show as simple previews; select one and use
 * "Edit" in the toolbar to change it.
 */

/** Red pill button: label + URL */
export const EmailButton = Node.create({
  name: 'emailButton',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ label: { default: '' }, url: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-email-button]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div', mergeAttributes(HTMLAttributes, { 'data-email-button': '', class: 'nl-block nl-button' }),
    ['span', { class: 'nl-pill' }, node.attrs.label || 'Button'],
    ['span', { class: 'nl-meta' }, node.attrs.url || 'no link yet'],
  ],
});

/** Verse + reference: red bar, pale red background */
export const Scripture = Node.create({
  name: 'scripture',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ text: { default: '' }, reference: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-scripture]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div', mergeAttributes(HTMLAttributes, { 'data-scripture': '', class: 'nl-block nl-scripture' }),
    ['p', { class: 'nl-verse' }, `“${node.attrs.text || 'Verse'}”`],
    ['p', { class: 'nl-meta' }, node.attrs.reference || 'Reference'],
  ],
});

/** Fixed block: one line about giving + "Give to the Household" button to /give */
export const GiveBlock = Node.create({
  name: 'giveBlock',
  group: 'block',
  atom: true,
  draggable: true,
  parseHTML: () => [{ tag: 'div[data-give]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'div', mergeAttributes(HTMLAttributes, { 'data-give': '', class: 'nl-block nl-button' }),
    ['span', { class: 'nl-meta' }, 'Your giving funds combined programmes, welfare and outreach on campus.'],
    ['span', { class: 'nl-pill' }, 'Give to the Household'],
  ],
});

/** A programme from Sanity: date block, title, "date · time · venue", "See details →" */
export const ProgrammeCardNode = Node.create({
  name: 'programmeCard',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ slug: { default: '' }, title: { default: '' }, day: { default: '' }, month: { default: '' }, line: { default: '' }, url: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-programme-card]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div', mergeAttributes(HTMLAttributes, { 'data-programme-card': '', class: 'nl-block nl-card' }),
    ['span', { class: 'nl-date' }, ['span', { class: 'nl-date-day' }, node.attrs.day], ['span', { class: 'nl-date-month' }, node.attrs.month]],
    ['span', { class: 'nl-card-text' }, ['strong', {}, node.attrs.title || 'Programme'], ['span', { class: 'nl-meta' }, node.attrs.line], ['span', { class: 'nl-card-link' }, 'See details →']],
  ],
});

/** A sermon: YouTube thumbnail, title, preacher · length, "Listen to audio" when there is audio */
export const SermonCardNode = Node.create({
  name: 'sermonCard',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ title: { default: '' }, preacher: { default: '' }, duration: { default: '' }, youtubeId: { default: '' }, url: { default: '' }, audioUrl: { default: '' } }),
  parseHTML: () => [{ tag: 'div[data-sermon-card]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div', mergeAttributes(HTMLAttributes, { 'data-sermon-card': '', class: 'nl-block nl-card nl-sermon' }),
    node.attrs.youtubeId
      ? ['img', { src: `https://i.ytimg.com/vi/${encodeURIComponent(node.attrs.youtubeId)}/mqdefault.jpg`, alt: '', class: 'nl-thumb' }]
      : ['span', { class: 'nl-thumb' }],
    ['span', { class: 'nl-card-text' },
      ['strong', {}, node.attrs.title || 'Sermon'],
      ['span', { class: 'nl-meta' }, [node.attrs.preacher, node.attrs.duration].filter(Boolean).join(' · ') || ' '],
      ['span', { class: 'nl-card-link' }, node.attrs.audioUrl ? '▶ Watch · Listen to audio' : '▶ Watch']],
  ],
});

/** Cloudinary image, alt text required, optional link */
export const EmailImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), href: { default: null } };
  },
}).configure({ inline: false, allowBase64: false, HTMLAttributes: { class: 'nl-image' } });

/** Shows [First name] / [Full name] as a tag, so writers can see it was recognised. Text stays plain text. */
export const NameTokens = Extension.create({
  name: 'nameTokens',
  addProseMirrorPlugins: () => [new Plugin({
    props: {
      decorations(state) {
        const found: Decoration[] = [];
        state.doc.descendants((node, pos) => {
          if (!node.isText || !node.text) return;
          for (const m of node.text.matchAll(NAME_TOKEN)) {
            found.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: 'nl-name-token' }));
          }
        });
        return DecorationSet.create(state.doc, found);
      },
    },
  })],
});

export const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    code: false,
    codeBlock: false,
    strike: false,
    link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['mailto', 'tel'], HTMLAttributes: { rel: null, target: null } },
  }),
  EmailImage,
  EmailButton,
  Scripture,
  GiveBlock,
  ProgrammeCardNode,
  SermonCardNode,
  NameTokens,
];
