import { mergeAttributes, Node } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';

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

/** Cloudinary image, alt text required, optional link */
export const EmailImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), href: { default: null } };
  },
}).configure({ inline: false, allowBase64: false, HTMLAttributes: { class: 'nl-image' } });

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
];
