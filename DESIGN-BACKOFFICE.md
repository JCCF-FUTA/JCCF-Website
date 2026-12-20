# JCCF FUTA back office: design system

> **Read this file before changing anything under `app/backoffice` or `components/backoffice`.**
>
> The public website follows [DESIGN.md](DESIGN.md) and [ANTI-SLOP.md](ANTI-SLOP.md). The back office (`/backoffice`) has its own look, set out here. If this file and a habit disagree, follow this file. If something isn't covered, extend the system in the same spirit and add it here.

You can see every component in both themes at **`/backoffice/_design`** (admins only, not indexed).

---

## 1. Who uses it

- **The Household executives and the PRO.** These are students who serve for one session and then hand over. Most use a phone between lectures. Some use a laptop on Saturdays to write the week's message.
- **Their jobs:** answer the inbox, approve testimonies and opportunities, add sermons and programmes, send messages, keep the contact lists right, and hand over in June and July.
- **What they need from the screen:** what needs them today, one obvious next step, and no fear of breaking something. Nothing is really deleted, and every delete can be undone for 30 days.

## 2. Principles

1. **Calm by default, red only for what matters.** White cards sit on a warm grey ground. There is **one red highlight per screen**: on Home, the most urgent number. Red is never decoration.
2. **Big numbers, plain words.** A figure always says what it counts ("3 unread messages · 1 prayer request"). A percentage never appears without its count ("12 of 40 opened (30%)").
3. **One main action per section.** That is the ink pill. Everything else is an outline pill, a text button or an item in the ⋯ menu.
4. **Phones first.** Every screen works at 360px with no sideways scroll, and every target is at least 44×44.
5. **Nothing is lost.** Deletes are soft, confirmed, and can be restored for 30 days. Destructive actions live last in a ⋯ menu.
6. **Private stays private.** Prayer request and counselling text appear only in Inbox: never on Home, in the bell, in search or in an email.

## 3. Tokens

All values live in **`app/backoffice/backoffice.css`**, scoped to `[data-bo]`, with the dark theme on `[data-bo][data-theme="dark"]`. It is the **only** file under `app/backoffice` or `components/backoffice` allowed to hold raw colour values.

**How the classes exist.** Tailwind builds utilities from one entry file, `app/globals.css`. A second Tailwind entry would duplicate every utility, so the class names are declared in `globals.css` (`@theme inline`, pointing at `var(--bo-…)`), and the values sit only in `backoffice.css`. That file is imported only by `app/backoffice/layout.tsx`. On public pages the variables don't exist, so the classes do nothing and the public site is unchanged.

**Bridge.** Inside `[data-bo]`, the public Material colour names (`--md-sys-color-*`) point at the back office tokens. Shared public components (icons, form fields, the image picker) follow the back office theme without changes. Back office code itself uses the `bo-*` names only.

**Light islands.** Logo tiles and email previews show what the public or the inbox will see, so they stay light in dark mode. Wrap them in `data-bo="" data-theme="light"` and use `bg-bo-surface`.

### Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | `#F1F0EF` | `#111010` | The warm grey ground behind cards |
| `surface` | `#FFFFFF` | `#1B1A1A` | Cards, side nav, menus, dialogs |
| `surface-muted` | `#F6F5F4` | `#242222` | Inputs, table headers, inner panels, hover |
| `ink` | `#1A1717` | `#F3EFED` | Text; the primary pill; the active tab and rail item |
| `ink-muted` | `#675F5C` | `#B5ADAA` | Secondary text, labels, icons at rest |
| `on-ink` | `#FFFFFF` | `#1A1717` | Text and icons on `ink` |
| `line` | `#E6E1DF` | `#343030` | Card borders, dividers (decorative) |
| `line-strong` | `#8F8784` | `#7C7471` | Input borders and outline pills (3:1 or better) |
| `brand` | `#C0161F` | `#F0565B` | The one red highlight; badges; the active dot |
| `brand-strong` | `#9A1118` | `#FF7C80` | Red text and links; text buttons |
| `on-brand` | `#FFFFFF` | `#1C0909` | Text on `brand` |
| `brand-tint` | `#FDE9E8` | `#3A1B1C` | The active nav item; the phone bar's active pill |
| `brand-stripe` | `#EBA9AC` | `#6E2B2E` | The StripeBar hatch: pending or future values only |
| `success` / `success-tint` | `#1B7A43` / `#E3F3E9` | `#52C78E` / `#15301F` | Sent, live, on |
| `warning` / `warning-tint` | `#9A5800` / `#FFF0D9` | `#F4B451` / `#33260F` | Scheduled, closing soon, test mode |
| `danger` / `danger-tint` | `#B42318` / `#FDE7E4` | `#FB7A70` / `#3A1714` | Failed, delete |
| `info` / `info-tint` | `#1D5DA6` / `#E6EEF9` | `#7DB4F2` / `#142437` | Draft, notes |
| `focus` | `#1D5DA6` | `#7DB4F2` | The focus ring (2px, 2px offset), everywhere |

Classes: `bg-bo-surface`, `text-bo-ink`, `border-bo-line`, `bg-bo-brand-tint` and so on.

**Contrast, checked for both themes:**
- Every text pair above is 4.5:1 or better. The lowest is `success` on `success-tint` in light, at 4.67:1.
- Borders and icons that carry meaning are 3:1 or better. The lowest is `line-strong` on `surface-muted` in light, at 3.23:1.
- `line` is decorative only. Never use it as the only edge of a control.

### Type

The font is Plus Jakarta Sans (400/500/600), self-hosted with `next/font/local`; Google font downloads fail on the build machine. Tables use `tabular-nums` (set in `backoffice.css`).

| Class | Size / line | Weight | Use |
|---|---|---|---|
| `text-bo-display` | 34 / 40, −0.02em | 600 | Home greeting only |
| `text-bo-title-lg` | 22 / 28 | 600 | Page titles, card titles |
| `text-bo-title` | 17 / 24 | 600 | Sub-sections, item titles |
| `text-bo-section` | 11 / 16, 0.08em, uppercase | 600 | Nav section headers, small group labels |
| `text-bo-number-xl` | 40 / 44, −0.02em | 600 | StatCard figures |
| `text-bo-number-lg` | 28 / 32 | 600 | Figures inside cards ("3 of 8") |
| `text-bo-body` | 15 / 22 | 400 | Body text (the back office default) |
| `text-bo-body-strong` | 15 / 22 | 600 | Row titles, emphasis |
| `text-bo-nav` | 14 / 20 | 500 | Nav items, buttons, tabs |
| `text-bo-small` | 13 / 18 | 400 | Meta lines, hints |
| `text-bo-caption` | 12 / 16 | 500 | Chips, badges: **the smallest size allowed** |

The back office body is 15px and its targets 44px. The public site's 16px and 48px (ANTI-SLOP B) apply to the public site only.

### Spacing, radius, shadow, sizes

- **Spacing:** the 4px scale, from 4 to 40 (`gap-1` … `gap-10`). Pages use padding 32 and gap 24; phones use padding 16–20 and gap 16.
- **Radius:**
  - `rounded-bo-sm` (8): menu items, small tiles.
  - `rounded-bo-md` (12): inputs, notices.
  - `rounded-bo-lg` (18): StatCards, menus, flyouts.
  - `rounded-bo-xl` (24): cards, tables, sheets.
  - `rounded-bo-shell` (32): the laptop frame.
  - `rounded-bo-pill` (999): buttons, chips, nav items.
- **Shadow:**
  - `shadow-bo-card` is `0 1px 2px rgba(26,23,23,.04)` (none in dark).
  - `shadow-bo-pop` is for things that float (menus, flyouts, dialogs, the Preview button): `0 12px 32px rgba(26,23,23,.14)`, or `rgba(0,0,0,.5)` in dark.
  - No other shadows.
- **Sizes:**
  - `w-bo-nav` (256) is the side nav; `w-bo-rail` (76) is the folded rail.
  - `h-bo-topbar` (72) is the top bar.
  - `min-h-11` (44) is the touch target.
  - `max-w-bo-content` (1360) is the content width.

**Motion:** `bo-ease` gives 160ms with `cubic-bezier(0.2, 0, 0, 1)`. Use it for nav folding, chevrons and hovers. Add `motion-reduce:transition-none` to anything that moves.

**The check:** `npm run lint` runs `scripts/check-backoffice-tokens.mjs`, then `tsc`. The token check fails on:
- raw hex colours
- the public `text-on-surface…` and `bg-primary…` classes
- Tailwind's own `rounded-*` and `shadow-*`
- arbitrary `rounded-[…]` and `shadow-[…]`
- `bg-white` and `bg-black`

A line can opt out with `// tokens-ok: <reason>`, and the reason must be real. (The repo has no ESLint; adding it needs new packages, which needs asking first.)

## 4. Layout

### The shell (1024px and up)

- The ground is `bg`. **From 1280px** the back office sits in a `surface` frame with `rounded-bo-shell` and a 24px margin. The content area inside it is `bg` again, with `rounded-bo-xl`. Below 1280 there is no frame.
- **Side nav** on the left (below).
- **Top bar**, 72px, left to right:
  - The page title, or a breadcrumb on detail pages.
  - The search pill. It opens `/backoffice/search`: programmes, sermons, people, messages and opportunities, never Inbox.
  - The bell, whose badge is Inbox plus testimonies to review. It opens the Needs you list, loaded fresh from `/backoffice/needs`.
  - A **Live** chip, only while the banner is on.
  - The theme switch.
  - The profile chip: name, email, and a menu with Settings, View the website, Theme and Sign out.
- **Content:** up to 1360px, padding 32, gap 24.
- Theme notices (preview, test mode) sit at the top of the content as `Notice`s.

### The side nav

- **Always visible:** Home, then Inbox with its badge.
- **Sections:**
  - CONTENT and COMMUNICATION: open by default.
  - PEOPLE and SETTINGS: folded by default.
  - ADVANCED and SYSTEM: folded by default, and admins only. Non-admins never see them.
  - The map lives in `app/backoffice/nav.ts`, and a test checks that every link opens a real page.
- **Bottom:** View the website, then Fold menu.
- **Section headers** are `<button aria-expanded aria-controls>` with a chevron that rotates. Folded items are `inert`, so Tab skips them.
- **Open sections** are saved in localStorage `bo.nav.open` as an array of section ids. It is read after mount, never on the server. **The current page's section always opens.**
- **Items** are pill links, at least 44px tall, in `nav` type. The active item gets a `brand-tint` background, a 6px `brand` dot and `aria-current="page"`. Badges use the `caption` type.
- **Fold to the rail (76px):**
  - Fold with the Fold button or the `[` key, which is ignored while typing. The state is saved in `bo.nav.rail`.
  - Between 768 and 1023px the nav is always the rail.
  - The rail has 48px round buttons. The active one is an `ink` circle with an `on-ink` icon.
  - Section icons open a flyout (`shadow-bo-pop`): ↑/↓/Home/End move, Esc closes and returns focus, and a click outside closes it.
  - Every rail button has an `aria-label` and a tooltip on hover and focus.
- **No flash on load.** A tiny inline script in the back office layout sets `data-theme`, `data-theme-pref` and `data-nav-rail` on the `[data-bo]` root before paint. The `bo-rail:` variant does the rest in CSS.

### Home

The order below is also the phone order. On laptops it uses a 12-column grid.

1. **PageHeader** (span 12).
   - Title: "Good morning, {first name}", by Lagos time of day.
   - Line: "{n} things need you today. {Next programme} starts in {d} days."
   - Actions: New message (primary); Add sermon, New programme and Add opportunity (secondary). They form a 2×2 grid on phones.
2. **LiveSwitch** (span 12).
3. **Four StatCards:** Inbox, To approve, Subscribers, Opportunities live. The brand card goes to Inbox if anything is waiting, otherwise to To approve if it is above 0, otherwise to none. Each arrow opens its list.
4. **NeedsYouList** (span 8). Beside it:
   - **Next programme:** dates, sermon slots filled out of total as a StripeBar, Open, Announce it.
   - **Handing over?:** "3 of 8", plus Open checklist. Shown 1 June to 31 July, or after a new session starts.
5. **Area cards** (span 4 each):
   - **Content:** the latest 3 programmes or sermons, Add sermon, Open content.
   - **Messages:** last sent (sent to N, opened count and %), drafts, "300 left today", New message.
   - **People:** new subscribers this month, "CoP 24/26 · CoGS 24/26", next birthday (first name and day only), Open people.
6. **Opportunities strip** (span 12): the next 3 deadlines, plus "Review suggestions (n)".

Services stays out of Home. It lives under System.

### Phones (under 768px)

- **Bottom bar:**
  - Items: Home, Inbox, Content, Messages and More.
  - Style: `surface` background with a `line` top border. The active icon sits on a `brand-tint` pill. Inbox shows its badge.
  - Height: 64px plus the safe area.
- **More** opens a bottom sheet with PEOPLE, SETTINGS, ADVANCED and SYSTEM as foldable sections, then View the website, Theme and Sign out.
- **Top bar:** the logo and page name (or Back to the parent on a detail page), a search icon that opens full-screen search, and the avatar.
- **Tabs:** under 1024px, each place's pages show as pill tabs above the page. Inbox shows them at every width.
- **Cards** stack with gap 16 and padding 20. Tables become cards under 640px. Sticky save bars sit above the bottom bar. Nothing scrolls sideways at 360px.

## 5. Components

All of these live in `components/backoffice/ui/` (import from `@/components/backoffice/ui`). `app/backoffice/ui.tsx` and `form-kit.tsx` are thin wrappers that older pages still import.

Older pages still use `state-layer` for hover. It is a `currentColor` overlay from the public theme, so it follows the tokens in both themes. New code uses the components below, or `hover:bg-bo-surface-muted`.

| Component | Variants and rules |
|---|---|
| **Button** | `primary` (ink pill: the one main action), `secondary` (outline), `brand` (red: only where this file allows red), `on-brand`, `text`, `icon` (round, needs `aria-label`), `danger` (outline), `danger-text` (inside a ⋯ menu), `danger-solid` (the confirm itself). At least 44px tall. `pending` shows a spinner. `href` makes it a link. |
| **Card** | White, `rounded-bo-xl`, 1px `line`, `shadow-bo-card`, padding 20 (24 from 768px). An optional title (`title-lg`) and actions. Never a card inside a card: use `muted` for an inner panel. |
| **StatCard** | Label, `number-xl` figure, a line saying what it means, an optional change chip, and a round arrow that opens the list. **`brand` at most once per screen.** A null value shows "–". |
| **StatusChip** | `success`, `warning`, `info`, `danger`, `muted`, `brand`, with a dot. `pulse` only while something is live. `plain` drops the fill. |
| **NeedsYouList** | A chip, the title, how long it has waited and one secondary pill per row. 8 rows, then "Show n more". Empty: "Nothing needs you. Thank you." Prayer and counselling rows never carry what was written. |
| **DataTable** | Search plus filter pills on top. The header row is `surface-muted`. **6 columns at most.** A ⋯ row menu holds the secondary actions, with Delete last, confirmed and soft. Cards under 640px. Rows without actions have no menu. |
| **LiveSwitch** | Off: a plain card with the ink pill "We're live now". It is calm on purpose, because Home's red belongs to the most urgent number. On: `success-tint` with a pulsing dot and "End live banner". It uses `aria-pressed`. The stream title and link sit under Details. |
| **PageHeader** | The page's one `<h1>`: `display` on Home, `title-lg` elsewhere. One muted line, then actions. Breadcrumbs on detail pages. |
| **Tabs** | Pill links; the current one is the ink pill. **5 at most**: anything more becomes sections on the page (see Opportunities). They scroll inside their own row on phones. |
| **EmptyState** | A dashed `line` box, what the empty list means, and the one next step. |
| **ConfirmDialog / ConfirmButton** | A native `<dialog>`. Cancel has focus first; the confirm is `danger-solid`. ConfirmButton wraps a form's submit button: without JavaScript it submits directly. |
| **Drawer** | A native `<dialog>`: `bottom` (the phone sheet), `right` (filters), `full` (phone search, composer preview). Esc closes it and focus stays inside. |
| **Toast** | `role="status"`, gone after 6 seconds, above the phone bar. For "Saved." and similar. |
| **StripeBar** | Progress where the filled part is `ink` and the rest is the `brand-stripe` hatch. Always labelled in words; the bar is `aria-hidden`. |
| **Notice** | `info`, `warn`, `error` (`role="alert"`), `success` (`role="status"`). A tinted panel with ink text; the icon carries the tone. |
| **RowMenu** | The ⋯ menu: ↑/↓ move, Esc closes and returns focus. |
| **Field / FieldGroup / inputClass** | Labels above, hints below. Inputs are `surface-muted` with a `line-strong` border, 44px tall, and turn `surface` on focus. |

**Page patterns:**
- **List pages:** PageHeader, the primary pill, filter pills, then a DataTable (cards on phones).
- **Detail pages:** breadcrumb (in the top bar), title, then content cards. Destructive actions go in a ⋯ menu with a ConfirmDialog.
- **Composer:** two columns, with form cards on the left and a sticky preview on the right. Under 1200px it is one column, with the preview behind a "Preview" button.
- **Sign in:** the `bg` ground with one centred card: the logo, "Sign in to the JCCF FUTA back office", and Google as the primary pill.

## 6. Content voice

- Plain, warm and short. Write to an executive between lectures.
- **No exclamation marks, no "Oops", no "Successfully".** Write "Saved." and "Deleted. You can restore it from Recently deleted for 30 days."
- Say what happened and what to do next: "That didn't work. The file has no email column."
- Numbers come with their meaning: "3 unread messages", "12 of 40 opened (30%)".
- Names: first names on Home ("Good morning, Tolu"; "Next birthday: Adaeze"). Never ages or years.
- Use sentence case everywhere. The only uppercase is the `section` label style.

## 7. Accessibility

- The whole nav works by keyboard: Tab through items, Enter or Space on section headers, flyouts with arrow keys and Esc, `[` to fold.
- The focus ring is always visible: 2px `focus`, 2px offset (set once in `backoffice.css`).
- Use real `<button>`s and `<a>`s. Every icon-only button has an `aria-label`. The current page carries `aria-current="page"`.
- Targets are at least 44×44.
- Contrast is 4.5:1 for text and 3:1 for borders and icons, in both themes (figures in §3).
- Every chart or progress bar has its numbers in text next to it.
- Nothing clips at 200% zoom or at 360px wide. Long names wrap with `break-words`.
- Movement respects `prefers-reduced-motion`.

## 8. Do and don't

| Do | Don't |
|---|---|
| Use the components in `components/backoffice/ui` | Hand-roll another button, card or table |
| Use `bo-*` tokens | Use raw hex, `rounded-lg`, `shadow-md`, `bg-white` or the public `text-on-surface…` classes |
| Keep one red highlight per screen | Paint cards, headers or icons red for decoration |
| Put Delete last in a ⋯ menu, confirmed and soft | Use a red delete button next to Save |
| Show "12 of 40 (30%)" | Show "30%" alone |
| Keep tabs to 5 at most; split the rest into sections | Add a sixth tab or a third menu level |
| Keep prayer and counselling text in Inbox | Show it on Home, in the bell, in search or in an email |
| Test at 360px and in dark mode | Assume a laptop in light mode |
| Add new tokens to `backoffice.css` and this file | Add a one-off value in a component |
