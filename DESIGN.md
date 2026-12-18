# Design system

Calyx's visual identity: **calm, warm, paper-like professional tool.** Muted
surfaces, one restrained accent, generous but efficient spacing, crisp
typography, and clear separation between navigation, list and reading pane.

## Principles

1. **Content first** — chrome recedes; the message list and reading pane carry the contrast.
2. **One accent** — selection, links, focus and primary actions share a single hue.
3. **Layered surfaces** — chrome/sidebar (darkest in light themes) → list → reader/elevated.
   Each zone is distinguishable by surface tone alone, with hairline borders as backup.
4. **Quiet motion** — 120–200 ms, ease-out, never decorative; fully disabled by *Reduce motion*.
5. **Accessible by construction** — every theme is unit-tested for WCAG contrast.

## Tokens

### Colour roles (`src/shared/themes.ts`)

| Role | Used for |
|---|---|
| `chrome` | Title bar, Proton header, sign-in background |
| `sidebar` | Folder navigation |
| `list` / `listUnread` | Message list / unread rows |
| `reader` | Reading pane, main surfaces |
| `elevated` | Menus, modals, composer, cards |
| `weak` / `strong` | Hover fills, chips / pressed states, avatars |
| `text`, `textWeak`, `textHint`, `textDisabled` | Text hierarchy |
| `border`, `borderWeak` | Separators |
| `accent`, `accentText` | Interaction colour and text on it |
| `danger`, `warning`, `success`, `info`, `star`, `markBg/markText` | Signals, favourites, search highlights |

Accent shades (`minor-1/2`, `major-1/2/3`) are derived with `color-mix(in oklab …)`
so a custom accent produces a complete, harmonious scale.

### Themes

| Theme | Mode | Character | Accent |
|---|---|---|---|
| **Linen** (default light) | light | warm paper, ivory reader | terracotta `#a64f2a` |
| **Porcelain** | light | neutral cool grey | quiet indigo `#3e58b0` |
| **Sage** | light | green-grey, botanical | forest `#3f7351` |
| **Dusk** (default dark) | dark | soft warm charcoal | sand `#d9a06a` |
| **Graphite** | dark | neutral near-black | cool blue `#7ea6f2` |
| **Evergreen** | dark | deep green-tinted | mint `#7cc9a0` |

Accent presets (Terracotta, Indigo, Teal, Forest, Plum, Slate, Amber) carry a
light and a dark variant; custom colours get an automatically chosen text colour.

Contrast requirements (enforced by `test/unit/core.test.mjs`): body text ≥ 7:1
on every surface, secondary text ≥ 4.5:1, accent text ≥ 4.5:1, accent vs
reader ≥ 3:1 (non-text UI).

### Typography

* Shell: **Inter** variable (bundled, OFL), features `cv11` + `ss03`, sizes
  11 / 12 / 13 / 14 / 16 / 20 / 26 px, weights 500–680, tabular numerals for counts and sizes.
* Proton page: Proton's self-hosted Inter (Proton's CSP forbids injected fonts) with the same feature settings.
* Interface scale 80–150 % (zoom of the Proton view) for overall text size.

### Spacing, shape, depth, motion

* 4 px grid: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 40.
* Radii: 6 (controls) · 8 (buttons, nav items) · 12 (cards, messages, composer) · 999 (pills).
* Shadows: three levels, tinted with the theme's shadow colour; stronger in dark themes.
* Motion: `cubic-bezier(0.2, 0, 0, 1)`, 120 ms (hover) / 200 ms (state).

### Density

| | Nav item height | List row padding (column / row layout) |
|---|---|---|
| Compact | 30 px | 7 / 4 px |
| Comfortable | 34 px | 12 / 7 px |
| Spacious | 38 px | 17 / 11 px |

## Mailbox presentation options

* **Selected message** — Tinted (accent wash + 3 px leading bar), Filled (solid accent), Outline (inset ring).
* **Unread** — Bold, Accent bar (bold + 3 px accent edge), Tinted (bold + faint accent wash).
* **Read** — Muted (secondary text colour) or Plain.
* **Reading width** — Narrow (46 rem), Comfortable (60 rem), Full.
* **Folder sidebar** — collapsible (Ctrl+Shift+B); on narrow windows Proton's own drawer is kept.
* Column/row reading-pane layout and conversation grouping remain Proton settings (server-synced).

## Components (shell)

Title bar · icon buttons · status chips · segmented controls · switches ·
theme cards with live miniature mailbox previews · accent swatches · settings
cards with rows · storage meter + legend · toasts · status screens (offline,
error, crashed). All are styled only through the tokens above
(`src/renderer/shell.css`) — no hard-coded colours outside the token block.

## Attachment viewer

Same tokens as the shell (theme follows the app, light/dark). Toolbar: file icon,
name and "type · size", page field, zoom − / % / + / fit, find, full screen,
*Open in app*, primary *Download*. A side list shows the other attachments of the
same e-mail (toggled with the paperclip). Notice bar for format limitations
(e.g. simplified PowerPoint). Unsupported and blocked files show a card with the
file facts, the reason and the available actions. Documents sit on the page
surface with a soft shadow; spreadsheets use a sticky header row/column and sheet tabs.

## Proton integration points

Only these Proton hooks are used. If Proton renames one, only the
corresponding refinement degrades; the token layer keeps working.

| Hook | Kind | Layer |
|---|---|---|
| `--background-*`, `--text-*`, `--border-*`, `--interaction-*`, `--primary*`, `--signal-*`, `--field-*`, `--focus-*`, `--shadow-*` | theme variables | tokens |
| `--optional-*` (sidebar, header, toolbar, navigation, email-item, message-view, field, mark, modal, canvas, promotion…) | theme variables | tokens |
| `.ui-standard`, `.ui-prominent`, `:root[data-ngc]` | theme scopes | tokens |
| `.sign-layout-bg`, `.sign-layout-container`, `.sign-layout` | sign-in layout | base |
| `.lumo-*`, `[data-testid^="lumo…"]`, `[data-testid^="mail-quick-settings:lumo"]` | AI entry points | base |
| `aside.sidebar` | navigation column | layout |
| `.navigation-link[aria-current]`, `.navigation-counter-item` | folders | refinements |
| `.item-container(.unread/.read/.item-is-selected)`, `.is-row`, `.item-senddate-*` | message list | refinements |
| `.message-container`, `.message-header` | reading pane | refinements |
| `.searchbox`, `.composer` | search, composer | refinements |

The runtime probe treats the mailbox as healthy while `aside.sidebar`,
`.navigation-link` and `.header` exist.

## Accessibility

Keyboard-reachable controls with visible focus rings (accent at 45 %), ARIA
roles on segmented controls/switches/radio cards, `aria-live` title and
toasts, reduce-motion support, contrast-tested themes, interface scaling.
