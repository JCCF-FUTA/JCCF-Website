import type { StructureResolver } from 'sanity/structure';
import { MovedNote } from './components/MovedNote';

/** Studio sidebar: settings singletons first, then content in the order admins use it most. */
export const structure: StructureResolver = (S) =>
  S.list()
    .title('JCCF FUTA')
    .items([
      S.listItem().title('Site settings (live, featured, contacts)').id('siteSettings')
        .child(S.document().schemaType('siteSettings').documentId('siteSettings')),
      S.listItem().title('Give settings (owners only)').id('giveSettings')
        .child(S.document().schemaType('giveSettings').documentId('giveSettings')),
      S.divider(),
      S.documentTypeListItem('programme').title('Programmes (and their recaps and photos)'),
      S.documentTypeListItem('sermon').title('Sermons (audio, notes)'),
      S.documentTypeListItem('post').title('Blog (news, devotionals, articles, testimonies)'),
      S.documentTypeListItem('fellowship').title('Fellowships'),
      S.listItem().title('Join JCCF guide (fellowship registration)').id('joinGuide')
        .child(S.document().schemaType('joinGuide').documentId('joinGuide')),
      S.divider(),
      // Executive generations and Office order moved to the admin's contact lists (Dec 2026). Their documents
      // were deleted from the dataset (scripts/delete-old-leadership.mjs); only this note is listed.
      S.listItem().title('Leadership: now managed in Admin → Contact lists').id('leadershipMoved')
        .child(S.component(MovedNote).title('Leadership moved')),
      S.documentTypeListItem('leader').title('Staff advisers and patrons (and older leader entries)'),
      S.documentTypeListItem('unit').title('Units'),
      // Gallery albums were replaced by photos on each past programme (Dec 2026). Kept, not deleted; hidden here.
    ]);
