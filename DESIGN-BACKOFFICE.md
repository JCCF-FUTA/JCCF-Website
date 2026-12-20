**Read this file before changing anything under `app/backoffice` or `components/backoffice`.**

# JCCF FUTA back office

## Who uses the back office

Executives manage JCCF FUTA programmes, sermons, testimonies, opportunities, fellowships, messages and people. Administrators also manage advanced and system settings. Prayer requests and counselling text stay inside Inbox.

## Principles

- Home is the starting point for daily work and shows the next useful action.
- Keep the existing routes, permissions, redirects and feature behavior.
- Use JCCF red for one prominent highlight per screen. Keep the rest quiet and readable.
- Prefer clear labels, real content and direct actions over decoration.
- Scope every visual rule to `[data-bo]`; public pages use their own design system.
- Store display preferences in localStorage. Do not add a database migration for them.

## Tokens

All colour values live in `app/backoffice/backoffice.css`; use their Tailwind `bo-*` names in components. Dark values follow the same token name under `[data-bo][data-theme="dark"]`.

| Token | Light | Dark | Usage |
|---|---|---|---|
| bg | #F1F0EF | #111010 | Page ground |
| surface | #FFFFFF | #1B1A1A | Cards, nav, top bar |
| surface-muted | #F6F5F4 | #242222 | Headers, inner panels, resting inputs |
| ink | #1A1717 | #F3EFED | Main text and primary pill |
| ink-muted | #675F5C | #B5ADAA | Secondary text |
| on-ink | #FFFFFF | #1A1717 | Primary pill text |
| line | #E6E1DF | #343030 | Borders and row rules |
| line-strong | #8F8784 | #7C7471 | Inputs and secondary buttons |
| brand | #C0161F | #F0565B | Single highlight, active dot, badges |
| brand-strong | #9A1118 | #FF7C80 | Brand hover and links |
| on-brand | #FFFFFF | #1C0909 | Text on brand |
| brand-tint | #FDE9E8 | #3A1B1C | Active nav, selected rows and Prayer chip |
| brand-stripe | #EBA9AC | #6E2B2E | Pending/future hatch |
| success / success-tint | #1B7A43 / #E3F3E9 | #52C78E / #15301F | Live, done and sent |
| warning / warning-tint | #9A5800 / #FFF0D9 | #F4B451 / #33260F | Waiting, draft and closing soon |
| danger / danger-tint | #B42318 / #FDE7E4 | #FB7A70 / #3A1714 | Failed, bounced and delete confirmation |
| info / info-tint | #1D5DA6 / #E6EEF9 | #7DB4F2 / #142437 | Gaps, scheduled and tips |
| focus | #1D5DA6 | #7DB4F2 | 2px focus ring with 2px offset |

Type uses Plus Jakarta Sans, weights 400/500/600: display 34/40/600 with −0.02em; title-lg 22/28/600; title 17/24/600; section label 11/16/600 with 0.08em uppercase tracking; number-xl 40/44/600 with −0.02em; number-lg 28/32/600; body 15/22/400; body-strong 15/22/600; nav 14/20/500; small 13/18/400; caption 12/16/500 (minimum). Tables use tabular numerals.

Spacing uses 4, 8, 12, 16, 20, 24, 32 and 40px. Radii are sm 8px, md 12px, lg 18px, xl 24px, shell 32px and pill 999px. Card shadow is `0 1px 2px rgba(26,23,23,.04)` (none in dark); pop shadow is `0 12px 32px rgba(26,23,23,.14)` (dark: `0 12px 32px rgba(0,0,0,.5)`). Sizes: nav 256px, rail 76px, topbar 72px, touch target 44px, content max 1360px.

## Layout

- **Shell:** warm grey ground; from 1280px, a white frame with 32px radius and 24px margin. The side nav sits beside the content.
- **Side nav:** Home and Inbox stay visible. Content and Communication start open; People, Settings, Advanced and admin-only System start folded. Users can fold sections and fold the nav to a 76px icon rail. Persist section state in `bo.nav.open` and rail state in `bo.nav.rail`. Always open the current page's section. Use the same Material Symbols icon for an area throughout.
- **Home:** Lagos-time greeting and next action; live switch; four statistics; Needs you; next programme and in-season handover; Content, Messages and People summaries; upcoming opportunities. No Services panel.
- **Phones:** below 768px, use the Home, Inbox, Content, Messages and More bottom bar. More opens the remaining foldable sections. Stack cards with 16px gaps and 20px padding; tables become cards under 640px. Search opens full-screen.
- **Content:** maximum width 1360px, 32px desktop padding and 24px card gaps. Keep the page usable at 200% zoom and 360px width.

## Components

Use typed components from `components/backoffice/ui/`, with their documented variants and token classes only.

- **Button:** primary ink pill; secondary outlined pill; brand red pill only for the live switch and Home highlight; text brand link; icon round button with `aria-label`. Minimum height 44px and visible focus ring.
- **Card:** surface, 1px line, xl radius, card shadow; 24px desktop and 20px phone padding. Optional title-lg header and right-side actions.
- **StatCard:** nav label, number-xl figure, muted small meaning line; optional change chip and round arrow link. Brand variant is limited to one per screen. Never show a percentage without its count.
- **StatusChip:** dot and word; success for Completed/Live/Sent, warning for Pending/Waiting, info for Scheduled, muted for Draft/Hidden and danger for Failed/Bounced. Tables can use the plain no-fill variant.
- **NeedsYouList:** type chip, body-strong title, small age, one secondary pill. Empty copy: “Nothing needs you. Thank you.”
- **DataTable:** search and filter pills; muted header, line rules, at most six columns. Row menu puts Delete last; delete always confirms and soft deletes. At widths below 640px, render rows as cards.
- **LiveSwitch:** off uses a brand card and “We're live now” white pill; on uses success tint, green dot and “End live banner” primary pill. Expose `aria-pressed`; disclose stream link and title.
- **PageHeader:** display title on Home, title-lg elsewhere, one muted line and right-side actions. Breadcrumbs appear on detail pages only.
- **Tabs:** pill tabs with active ink pill; no more than five. More choices become page sections.
- **EmptyState, ConfirmDialog, Drawer and Toast:** tokens only; floating layers use pop shadow. Dialogs trap focus and close with Escape.
- **StripeBar:** labelled progress bar/segment using the brand-stripe hatch for pending or future values.
- **Fields and notices:** use the shared back office field and notice components with token colours and explicit labels.

## Content voice

Use plain, kind copy. Avoid exclamation marks, “Oops” and “Successfully”. Action labels say what happens. Do not show prayer request or counselling text outside Inbox. Never show emails, phones or birthdays on public pages.

## Accessibility

Use real links and buttons, label icon-only controls, and provide text summaries for charts. All controls have at least 44×44px targets. Show a 2px focus ring with 2px offset. Support keyboard navigation, Escape for dialogs/flyouts, reduced motion and 200% zoom. Keep text contrast at least 4.5:1 and borders/icons at least 3:1.

## Do and don't

- Do use the `bo-*` Tailwind tokens and this stylesheet's scoped variables.
- Do keep theme and nav preferences in localStorage, and set theme before paint.
- Do keep routes, permission checks, redirects and behavior working.
- Don't add raw colours, pixel radii or ad-hoc shadows to back office components.
- Don't add a second back office stylesheet or change the public website for this redesign.
- Don't show private Inbox content elsewhere or add secrets to client code.
- Don't add migrations for display preferences.
