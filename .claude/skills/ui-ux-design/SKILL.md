---
name: ui-ux-design
description: Use when creating or modifying HTML templates and SCSS/CSS for Angular components, global styles, design tokens or theme packs. Enforces the token-driven slate-and-orange design language (flat panels, one dark hero per page, workouts drawn as profiles), visual hierarchy, spacing rhythm, responsive layout down to 320px, accessibility and interaction patterns.
paths:
  - "frontend/src/**/*.html"
  - "frontend/src/**/*.scss"
  - "frontend/src/**/*.css"
---

# UI/UX Design Standards

## Overview

The look borrows from a race road book: near-neutral slate surfaces (a trace of petrol, never blue), one signal orange, big figures, and training drawn as a stage profile. Every UI element must feel intentional, consistent, and accessible. Design for the smallest screen first in your head, then implement desktop-first with `max-width` breakpoints.

The look is driven **entirely by CSS custom properties**: the canonical token surface is
`frontend/src/styles/_tokens.scss`, theme packs in `styles/themes/` only override tokens (read
`styles/THEMING.md` before touching them), and `styles.scss` layers the global utility classes.
Component CSS consumes tokens and never re-declares colours: Stylelint
(`stylelint-declaration-strict-value`) rejects raw colour values in colour, background, border,
fill, stroke and shadow properties — `npm run lint:styles` must stay clean. The accent colour is
whatever the active theme says (`--accent-color`), so never assume "orange".

**Signature elements**, use them before inventing something new:

- **One dark panel per page** (`.ui-hero`): the thing the page is about (today's workout, the main goal, form, a session, a workout, a plan). It carries light-on-dark token values in both schemes, so its children need no override. Tokens derived in `:host` of a component keep the page's values: derive them on the hero element.
- **Training as a profile**: a week, a plan or a workout is drawn (`dashboard-week-strip`, `.plan-shape`, `app-workout-chart-bar`), not only listed.
- **A 2px `--text-color` rule** opens a list or board (`.month__title`, compliance lists); rows below are split by hairlines.
- **Big condensed figures** (`--font-figures`) with a small plain label.

The ride screen (`live-session/`, "Ride with grandma") is a world of its own, the same in every theme and
scheme: ink, paper and lamplight, titles in Averia Serif Libre, its own pictures behind them. Its values
are in `styles/_ride-tokens.scss`: a change to `_tokens.scss` or a theme pack must not alter it, and new
tokens it uses go there.

## Reuse the global classes

Never redefine these in component CSS; component styles hold layout (grid, flex, position) and
component-unique elements only.

| Class | Purpose |
|---|---|
| `.glass`, `.card` | Panel / standard card (bg + radius [+ padding]) |
| `.ui-hero`, `.ui-figures`, `.ui-panel`, `.ui-list`, `.ui-seg`, `.ui-meta`, `.ui-tag`, `.ui-fold` (`styles/_patterns.scss`) | Dark lead panel, row of figures, panel, hairline list, segmented control, meta line, tag, folded section |
| `.page`, `.page-header`, `.page-title`, `.page-subtitle` | Page container and header typography |
| `.section-label` | Group title (sentence case, `--label-*` tokens) |
| `.empty-state`, `.skeleton` | Empty content, shimmer placeholder |
| `.stat-value` / `.stat-label` | Big number + small label |
| `.btn-primary`, `.btn-ghost`, `.btn-ghost-neutral`, `.btn-danger`, `.btn-info`, `.btn-success`, `.premium-button` | Button variants (`styles/_buttons.scss`, mixin `btn-colors($prefix)`, `%btn-base`) |
| `.btn-spinner` | Spinner inside a busy button |
| `.desktop-only` / `.mobile-only`, `.icon-inline`, `.table-scroll-wrapper` | Responsive helpers |
| `.modal-*` (`styles/_modal.scss`) | Dialog content helpers |

Token families: colours and tints (`--accent-*`, `--success-*`, `--danger-*`, `--info-*`, `--text-color`,
`--text-muted`, `--text-dim`), surfaces (`--bg-color`, `--surface-*`, `--glass-*`), overlays
(`--overlay-3` … `--overlay-30`), spacing (`--space-xs` … `--space-3xl`), type (`--text-xs` … `--text-2xl`,
`--leading-*`), radius (`--radius-sm` … `--radius-xl`, `--radius-pill`), shadows (`--shadow-*`), layout
(`--page-padding`, `--sidebar-width`, `--app-content-height`, `--card-padding`), workout blocks
(`--block-*`) and metrics (`--metric-*`, `--chart-*`).

## Page Frame & Shared Patterns

Every page is `.page > .page-header (.page-header__text: .section-label? h1.page-title .page-subtitle?) + .page-header__actions`.
The frame puts the actions on the title line on every page and keeps the title and one short button on the same row on phones.
Do not override its gaps, alignment or title size in component CSS.

- **Eyebrow** (`.section-label` above the title): only for a fact the title lacks (today's date). Never repeat the menu group.
- **Subtitle**: one line, about 70 characters, only when it says something the title does not.
- **Actions**: one `.btn-primary`; other actions `.btn-ghost-neutral` or a menu. Period pickers may go here (they wrap under the title on phones).

Shared blocks live in `styles/_patterns.scss` (prefix `ui-`). Use them before writing component CSS:

| Need | Use |
|------|-----|
| Section on the page background | `.ui-panel` + `.ui-panel__head`, `.ui-panel__link` |
| 2–5 exclusive choices applied at once (period, view, unit) | `<app-segmented [options] [value] label="KEY" (valueChange)>` (`components/shared/segmented/`): radio semantics, arrow keys, scrolls sideways on phones. `[fill]="true"` for full width. Raw `.ui-seg` / `.ui-seg__btn` only when the segments are links or need custom content |
| Sections of a page, more than 5 choices | `.ui-tabs` / `.ui-tab` |
| Several figures | `<dl class="ui-figures">` with `<div><dt>` label, `<dd>` value; `<dl class="ui-stats">` + `.ui-stat` when a figure carries a note |
| A suggestion or notice with its action | `.ui-callout` (`--accent`, `--danger`, `--success`) + `__title`, `__body`, `__actions` |
| Rows of items | `.ui-list` > `.ui-row` (`__body`, `__title`, `__meta`, `__aside`); make the row an `a`/`button` when it opens something |
| Status / category | `.ui-tag` (`--accent`, `--success`, `--danger`, `--info`) |
| Optional details | `<details class="ui-fold">` |
| More than 2 actions | `.ui-menu` in a CDK overlay |
| Unsaved changes on a page | `.ui-save-bar` + `__text`, undo, one primary "Save"; `.ui-save-bar--done` confirms. Text the user typed also needs `confirmLeaveGuard` on the route |
| Nothing to show | `<app-empty-state>`; `[level]="2"` when it stands alone under the page title, `[bare]="true"` inside a panel |
| A load failed | `<app-load-error (retry)="load()">` (same `level`/`bare`): never the empty state, never an endless skeleton. `utils/loadable.util.ts` keeps `phase$` (loading, failed, ready) for you |
| One line of a panel failed | `<app-load-error line>`; the request takes `context: pageShowsFailure()` (`error.interceptor.ts`) so no toast repeats it |
| A figure with a sign | `{{ n \| signed }}` / `formatSigned()`: "+5", "−3" with the real minus sign |
| A new route | `title: 'PAGE_TITLES.…'` (a translation key): browser tab, and announced when the page opens |
| A list or buttons that change when used (Join → Leave, a deleted row, greyed out while saving) | `appKeepFocus` on their container, so the keyboard focus is not lost. Dialogs give the focus back themselves (`returnFocus()`) |
| Taking something back | `ErrorToastService.showWithAction(…, { undo: true })`: Ctrl/⌘+Z works too |
| Leaving the page after a dialog closed and a request answered | `await modals.whenSettled()` (`ModalStackService`) before navigating; `ConfirmDialogService.ask()` already does |
| How long something lasts | `{{ seconds \| duration }}` / `formatDuration()`: "45 min", "1h 05m", "2h". No local formatter; recordings keep the clock (`formatTimeHMS`), intervals their own notation |
| A sport's colour | `sportColor(sport)` / `var(--sport-*)`, `sportCanvasColor()` on a canvas: same in every pack, never a success/danger/accent colour |
| A dialog opened by the user | `@defer (on immediate)` with `@error { <app-open-failed> }`: a bare `@defer` waits for an idle browser and the tap seems dead |

Dates and times: `utils/date.utils.ts` (`formatDayHeader`, `formatTimeOfDay`, `formatDayTime`, `formatWeekRange`) or the pipes `day` (`'year'`, `'long'`, `'full'`, `'date'`, `'dateYear'`), `timeOfDay`, `dayTime`, `weekRange` (`components/shared/format/when.pipes.ts`). Never a hand-written pattern such as `'MMM d, HH:mm'`: the order and the 12/24 h clock follow the language.

Text in a status, sport or block colour: `var(--accent-text)`, `var(--success-text)`…, or `color-mix(in srgb, <colour> var(--text-tint-mix), var(--text-tint-target))`. The raw colour is for fills and fails AA in the light themes. On a tint of its own colour a `-text` token is close to the limit: mix in some `--text-color`. Never dim text with `opacity`: use `--text-muted` or `--text-dim`, which pass AA in all 9 packs, dark and light. Text on a fill: `--on-accent-color`, `--on-sport`, `--on-series`, never `--bg-color`.

Colours with one meaning everywhere: `--metric-fitness`/`-fatigue`/`-form` (form charts and figures), `--intensity-easy`/`-moderate`/`-hard`, `--series-1` to `-4` (compared sessions), `--accent-line` (an accent line on a chart). All reach 3:1 on the surfaces of every pack.

## App Shell & Navigation

- Navigation is a **left sidebar** (desktop, collapsible to a 68px rail) and a **bottom tab bar + drawer** (mobile ≤768px), rendered by `components/layout/app-nav/`. There is no top bar.
- Every destination is declared once in `app-nav/nav-config.ts`; the sidebar, mobile tabs and the ⌘K command palette all read from it. Secondary/account pages go in `ACCOUNT_ITEMS` (user menu + palette), not the sidebar.
- Account actions (settings, memberships, connected apps, theme, language, logout) live in the sidebar user menu — never add more icon buttons to page headers for them.
- Full-height pages size themselves with `var(--app-content-height)`; never `calc(100vh - 64px)`.

## Copy & Casing

- **Sentence case** for all copy: titles, buttons, tabs, menu items ("Create workout", not "CREATE WORKOUT"). No `text-transform: uppercase` and no positive letter-spacing, labels included.
- Keep acronyms and brands as-is (FTP, TSS, CTL, Strava, Garmin).
- No gradient-filled text for titles — solid `--text-color`; use `--accent-color` on at most one highlighted word.

## Visual Hierarchy

Every screen must have a clear reading order. Users scan in an F-pattern: top-left first, then across, then down.

### Hierarchy Levels

| Level | Purpose | Styling |
|-------|---------|---------|
| **1. Page title** | What page am I on? | `.page-title` (`--font-display`, `--page-title-size`) |
| **2. Section label** | What group is this? | `.section-label` (`--label-size`, `--label-weight`, `--label-color`) |
| **3. Card title** | What is this item? | 13-15px, weight 700, `--text-color` |
| **4. Body text** | Details and descriptions | `--text-sm`, weight 400-500, `--text-color` |
| **5. Meta/secondary** | Supporting info | `--text-xs` to `--text-sm`, `--text-muted` |
| **6. Tertiary** | Timestamps, counts, hints | `--text-xs`, `--text-dim` |

### Rules

- **Max 3 hierarchy levels visible at once** in any card or section
- **One primary action per card** — if a card has multiple actions, one must be visually dominant
- **Section labels always precede their content** — never orphan a label at the bottom of a scroll area
- **Accent color (`--accent-color`) is for primary actions and key data only** — overusing it kills hierarchy

## Spacing Rhythm

Use the spacing scale consistently. Never use arbitrary pixel values.

| Token | Value | Use for |
|-------|-------|---------|
| `--space-xs` | 4px | Inline gaps, tight padding |
| `--space-sm` | 8px | Between related elements, card internal gaps |
| `--space-md` | 16px | Between cards, section padding |
| `--space-lg` | 24px | Between sections |
| `--space-xl` | 32px | Major section breaks |
| `--space-2xl` | 48px | Page-level vertical rhythm |

### Rules

- **Related items: `--space-sm`** (elements within a card)
- **Sibling items: `--space-md`** (cards in a grid)
- **Sections: `--space-lg` to `--space-xl`** (between distinct groups)
- **Consistent internal padding:** cards use `--card-padding` (16px desktop, 12px mobile)
- **Never mix spacing scales** — if one gap is 8px, neighbors should be 8 or 16, not 10 or 14

## Card Design

Cards are flat panels on the page background. Content inside a panel sits on it directly: split it with hairlines, never with a second level of filled tiles.

### Anatomy

```
┌─────────────────────────────────┐
│ [pill/badge]          [actions] │  ← top row: type + controls
│                                 │
│ [icon] TITLE                    │  ← identity: what is this
│ meta · meta · meta              │  ← supporting context
│                                 │
│ Duration │ TSS                  │  ← data: label, then a big figure
│ 45m      │ 120                  │     split by hairlines, no tiles
│                                 │
│ ─── footer / action bar ─────  │  ← action: what can I do
└─────────────────────────────────┘
```

### Rules

- **One accent color per card** — use `--card-color` CSS variable pattern for theming (border, pills, actions all derive from one color)
- **No coloured left accent borders** (`border-left: 3px …`, side bars via `::before`) — prohibited, reads as AI slop. Show type/status with a tag, an icon or the text itself
- **Background** — `var(--card-bg)` (`.ui-panel`, `.glass`); no blur, glow or gradient mesh
- **No borders or shadows on resting cards** — the page/panel contrast separates them
- **Hover** — a `--surface-hover` fill
- **Status as a compact tag** — a tinted `Going` / `Waitlist` / `Cancelled` tag, never a coloured card edge

## Color Usage

### One Color Per Semantic Meaning

| Color | Meaning | Use for |
|-------|---------|---------|
| `--accent-color` (theme accent) | Primary / brand / scheduled | Planned workouts, primary CTAs, club identity |
| `--success-color` (green) | Positive / done / active | Completed workouts, attending status, confirmations |
| `--danger-color` (red) | Negative / destructive / warning | Errors, cancellations, delete actions, full capacity |
| `--info-color` (blue) | Informational / neutral | Standalone sessions, info badges, links |
| `--text-muted` (gray) | Secondary / disabled | Inactive states, hints, timestamps |

### Rules

- **Never use raw hex values** — always reference CSS variables
- **Tints for backgrounds:** `color-mix(in srgb, var(--color) 8-15%, transparent)` for subtle backgrounds
- **Borders from tints:** `color-mix(in srgb, var(--color) 25%, transparent)` for borders
- **Max 2 colors per card** — the accent color + neutral text. No rainbow cards.
- **Coloured text uses the `-text` token** (`--accent-text`, `--success-text`, `--danger-text`, `--info-text`): the plain `-color` tokens are too light on white. `-color` is for fills, borders and icons
- **White text on dark bg, dark text on light bg** — the theme variables handle this automatically

## Typography

### Rules

- **Fonts come from tokens only**: `--font-body` (Archivo) for text, `--font-display` (Archivo Wide) for page titles and hero figures, `--font-figures` (Archivo Narrow, tabular) for numbers in panels and tables, `--font-mono` only for code, URLs and invite codes. Never write a `font-family` literal or load another font.
- **Weight scale:** 400 (body), 500 (emphasis), 600 (subheadings), 700 (headings), 800 (display/metrics)
- **No uppercase styling and no positive letter-spacing**, tags and labels included
- **Nothing under 12px** (`--text-xs`)
- **Line-height:** 1.2 for headings, 1.4-1.5 for body text
- **Truncation:** use `text-overflow: ellipsis` + `white-space: nowrap` + `overflow: hidden` for all titles in constrained layouts. Never let text wrap and break card height.

## Responsive Design

### Breakpoints (desktop-first)

```css
/* Tablets & large phones */
@media (max-width: 768px) { ... }

/* Small phones */
@media (max-width: 480px) { ... }
```

### Rules

- **Flex-wrap for card grids** — use `display: flex; flex-wrap: wrap; gap` with `min-width` on items, not CSS Grid with fixed columns
- **Stack on mobile** — multi-column layouts become single column at 768px
- **Touch targets: `--touch-target-min` (44px)** — every button and interactive element on touch layouts
- **No horizontal scroll** — ever. If content overflows, truncate or wrap.
- **Hide non-essential actions on mobile** — use `.desktop-only` class. Show only the primary action.
- **Test at 320px width** — this is the minimum viable viewport. `npm run e2e:smoke` checks every page at desktop and mobile widths for horizontal overflow
- **Game HUD** (`grandma-game/ui/`) uses container queries on the `game` container and must fit 320×568 and 568×320

### Common Patterns

```css
/* Flex-wrap card grid — cards grow to fill, wrap on small screens */
.grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-md);
}
.grid-item {
  flex: 1 1 200px;  /* grow, shrink, min 200px before wrapping */
  min-width: 200px;
  max-width: 400px;
}

/* Stack on mobile */
@media (max-width: 600px) {
  .grid-item {
    flex: 1 1 100%;
    max-width: none;
  }
}
```

## Interaction Patterns

### Buttons

- **Primary action:** `.btn-primary` (filled accent) — one per section/card
- **View switchers** (week/month, time/TSS/distance): `<app-segmented>`, never an accent-filled pill or a per-page copy
- **Secondary action:** `.btn-ghost-neutral` (transparent, neutral hover)
- **Destructive action:** `.btn-ghost` (transparent, red hover) or `.btn-danger`; `.btn-danger--solid` only for the confirm button of a confirmation dialog
- **On/off setting saved at once:** `<input type="checkbox" role="switch" class="ui-switch" />` in a `<label class="ui-row">`; put it back if the save fails
- **Loading state:** add `.btn-spinner` element inside, disable button
- **Never stack more than 2 buttons side by side** — use a dropdown for 3+

### Action Visibility

- **Always visible:** primary action (join, save, submit)
- **Hover-to-reveal:** secondary actions (delete, reschedule, duplicate) — use `opacity: 0` on `.card-actions`, `opacity: 1` on parent `:hover`
- **On mobile:** all actions always visible (no hover state on touch)

```css
@media (hover: hover) {
  .card-actions { opacity: 0; pointer-events: none; }
  .card:hover .card-actions { opacity: 1; pointer-events: auto; }
}
```

### Modals

**Every dialog uses `<app-modal-shell>`** (`components/shared/modal-shell/`). Never hand-roll a backdrop,
panel, close button, focus trap or Escape listener. The shell already provides: centred card on desktop;
**bottom sheet with swipe-down-to-close on phones** (or `mobile="fullscreen"` for long forms/pickers);
the phone/browser **back button closes the dialog**; Escape closes only the top dialog; page scroll lock;
focus trap + restore; safe-area and on-screen-keyboard handling; enter/exit animations; teleport to `<body>`.

```html
<app-modal-shell #modal [title]="'X.TITLE' | translate" size="md" [dismissible]="!saving()" (closed)="close()">
  <div class="modal-form">…fields (.modal-field)…</div>
  <div modal-footer>
    <button type="button" class="btn-ghost-neutral" (click)="modal.dismiss()">{{ 'COMMON.CANCEL' | translate }}</button>
    <button type="button" class="btn-primary" (click)="save()">{{ 'X.SAVE' | translate }}</button>
  </div>
</app-modal-shell>
```

- **Sizes:** `sm` confirmations, `md` forms (default), `lg`/`xl` rich content. Long forms, pickers, wizards → `mobile="fullscreen"`.
- **Footer (`[modal-footer]`) holds the actions** and stays visible; the shell lays it out (don't restyle it).
  Primary action last, labelled with its verb; destructive action first, then `<span class="modal-footer-spacer">`.
- **Cancel** buttons call `modal.dismiss()` (animated); while saving set `[dismissible]="false"`.
- **Content helpers** (`styles/_modal.scss`): `.modal-form`, `.modal-stack`, `.modal-field`, `.modal-hint`,
  `.modal-section(-title)`, `.modal-notice--danger|accent|success|info`, `.modal-option`.
- Slots: `[modal-header]` (tabs/segmented control under the title), `[modal-header-actions]`.
- **Confirmations:** never `window.confirm()` — `await inject(ConfirmDialogService).ask({ message, danger: true })`.
- Mark the first field `cdkFocusInitial` (desktop only; touch devices don't auto-focus, so the keyboard doesn't pop).
- **Save stays enabled**: pressed with something missing, it says so under the field (`.modal-error` + `aria-invalid`)
  and focuses it. **A failed save** shows `<app-save-error [error]="saveError()" />` last in the body and keeps every value
  (it scrolls into view and removes the interceptor's toast).
- **Typed values are not lost**: `[unsaved]="dirty()"`, or `unsaved="typed"` to let the shell compare the fields. Closing
  (Escape, backdrop, swipe, back button, ✕) then asks first; `modal.dismiss()` returns `false` while it asks.
- **`@defer`red dialogs** need `@error { <app-open-failed (closed)="open.set(false)" /> }`, else a failed download opens nothing.
- Lightweight non-dialog overlays (drawers, palettes) use `(appCloseOnEscape)`, which shares the shell's Escape stack;
  add `closeOnBack` when it covers the page (back button closes it, page scroll lock, focus returns to the opener).

### Dropdowns

- **Position: absolute** relative to trigger button
- **z-index: 100+** to escape card `overflow`
- **Click outside to close** — register document listener on open, remove on close
- **Solid background** with shadow: `var(--surface-color)` + `var(--shadow-md)`

## Empty States

Every list or data section must handle the empty case.

```html
@if (items.length === 0) {
  <app-empty-state glyph="calendar" [title]="'X.EMPTY_TITLE' | translate" [caption]="'X.EMPTY_CAPTION' | translate">
    <button type="button" class="btn-primary" (click)="create()">{{ 'X.CREATE' | translate }}</button>
  </app-empty-state>
}
```

- `glyph` is an icon of the Koval set (never an emoji); `[bare]="true"` drops the surface inside a panel, dialog or menu
- **Encouraging copy** — "No workouts yet" not "Error: no data"; the caption says what will appear here or how to fill it
- **Offer the next step** — a button that does it, not a sentence that describes it

## Loading States

- **Skeleton screens** for initial data load (use `.skeleton` class)
- **Inline spinner** for button actions (use `.btn-spinner`)
- **Never show a blank screen** — always show structure while loading
- **Disable interactive elements** during async operations

## Accessibility

### Required

- **All images:** `alt` attribute (empty `alt=""` for decorative)
- **All buttons:** text content or `aria-label`
- **All inputs:** associated `<label>` or `aria-label`
- **All modals:** rendered through `<app-modal-shell>`, which provides `role="dialog"`, `aria-modal` and the label from `[title]` — don't hand-roll them
- **Status messages:** `role="alert"` for errors, `role="status"` for confirmations
- **Color is not the only indicator** — always pair color with text, icon, or shape
- **Focus visible:** never remove `:focus-visible` outlines without replacing them

### Keyboard Navigation

- `Tab` moves between interactive elements
- `Enter` / `Space` activates buttons and links
- `Escape` closes modals and dropdowns
- Arrow keys navigate within tab groups or lists (when applicable)

## Anti-Patterns

| Don't | Do Instead |
|-------|-----------|
| Hardcode colors (`#ff9d00`) | Use CSS variables (`var(--accent-color)`); add a token in `_tokens.scss` if none fits |
| Custom button styles per component | Use `.btn-primary`, `.btn-ghost`, etc. |
| Fixed pixel widths on containers | Use `flex`, `max-width`, percentage |
| `overflow: hidden` on cards with dropdowns | Use `overflow: visible` when cards contain menus |
| Multiple accent colors in one card | One `--card-color` drives all accents |
| Deep nesting (>3 levels of divs) | Flatten structure, use flex/grid |
| Pixel-based font sizes | Use `--text-*` variables or rem |
| Animations longer than 200ms | Keep transitions 100-200ms for snappy feel |
| Large click targets without feedback | Add `:hover` and `:active` states |
| Text that wraps unpredictably | Truncate with ellipsis in constrained layouts |