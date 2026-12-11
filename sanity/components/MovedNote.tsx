/**
 * Shown in Studio where "Executive generations" and "Office order" used to be. Their documents are kept
 * (nothing was deleted); the Leadership page now reads the contact lists in the admin.
 */
export function MovedNote() {
  return (
    <div style={{ padding: 24, maxWidth: 560, fontSize: 16, lineHeight: 1.6 }}>
      <h2 style={{ margin: '0 0 12px', fontSize: 20 }}>Now managed in Admin → Contact lists</h2>
      <p style={{ margin: '0 0 12px' }}>
        The Household Executives, their offices and photos, and the Unit Assistants are kept in the admin:
        open <a href="/backoffice/contacts/household-executives">Admin → Contact lists → Household Executives</a>.
        The Leadership page shows the current generation from there.
      </p>
      <p style={{ margin: 0, color: '#5c5150' }}>
        The old executive generations and office order are still stored here, unchanged, but nothing on the website reads them any more.
      </p>
    </div>
  );
}
