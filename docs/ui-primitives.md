# VersAI UI Primitives Reference

All workspace, modal, and settings UI must compose from `src/renderer/src/components/ui/` (`@/components/ui`) instead of writing raw HTML controls or inventing one-off chrome (`border`, `shadow`, `rounded`, `h-*`).

## Standardized Primitives & Allowed Variants

| Primitive                  | Variants                                                                                            | Sizes                          | Notes                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `Button`                   | `primary`, `secondary`, `ai`, `ghost`, `danger`, `warning`                                          | `xs`, `sm`, `md`, `lg`, `icon` | No heavy drop-shadows; use `xs` (`h-6`) in compact toolbars.                                          |
| `SplitButton`              | `primary`, `secondary`, `danger`, `warning`                                                         | `xs`, `sm`, `md`               | Composes `Button` + `Dropdown` with a hairline divider (`Action \| ▾`).                               |
| `Input`                    | —                                                                                                   | `xs`, `sm`, `md`               | Crisp `border-border-subtle`, zero heavy shadow.                                                      |
| `SearchInput`              | —                                                                                                   | `xs`, `sm`, `md`               | Wraps `Input` with leading icon, optional `×` clear button, and optional `shortcut` `<kbd>` badge.    |
| `Select` (`SelectTrigger`) | —                                                                                                   | `xs`, `sm`, `md`               | Uses `FLOATING_SURFACE_CLASSES` for `SelectContent`; no trigger shadow.                               |
| `Dropdown`                 | item `variant`: `default`, `danger`                                                                 | —                              | Uses `FLOATING_SURFACE_CLASSES` (`border-border-subtle bg-background-elevated rounded-md shadow-md`). |
| `Popover`                  | `align`: `left`, `right`                                                                            | —                              | Uses `FLOATING_SURFACE_CLASSES`; handles outside-click and `Escape`.                                  |
| `SegmentedControl`         | `fullWidth` (default `false`), `iconOnly` (default `false`)                                         | `xs`, `sm`                     | Content-fit options by default; active state uses `action-primary` blue.                              |
| `ToolbarGroup`             | `divided` (default `false`)                                                                         | —                              | Compact pill container with optional `ToolbarGroupDivider` hairline dividers.                         |
| `Banner`                   | `info`, `warning`, `danger`, `success`                                                              | —                              | Uses `--banner-*-{bg,border,fg}` WCAG AA tokens for both light & dark themes.                         |
| `Badge`                    | `default`, `secondary`, `destructive`, `outline`, `info`, `warning`, `success`, `danger`, `neutral` | `xs`, `sm`                     | Flat semantic pills; no heavy drop-shadow.                                                            |
| `Switch`                   | —                                                                                                   | —                              | Flat track with subtle `shadow-xs` thumb.                                                             |
| `InfoTooltip`              | `side`: `top`, `bottom`, `left`, `right`                                                            | —                              | Accessible `(i)` disclosure button with `role="tooltip"` and `aria-describedby`.                      |

## Rules for Contributors

1. **Never use raw `<button>`, `<input>`, `<select>`, or `<textarea>`** outside `src/renderer/src/components/ui/**` (enforced by ESLint `no-restricted-syntax`).
2. **Never override floating surface borders/shadows inline** on `SelectContent`, `Dropdown`, or `Popover` — rely on `FLOATING_SURFACE_CLASSES`.
3. **Never use `text-action-warning` directly on light-mode surfaces** — use `<Banner variant="warning">` or `bg-banner-warning-bg text-banner-warning-fg`.

## Text overflow and narrow panes

- Let buttons fit their labels. Use `wrapLabel` on a shared Button in a constrained card or settings row and let the parent grow vertically. Avoid fixed heights or no-wrap overrides on those buttons. Keep touch targets and the operator’s chosen text size.
- Reflow grids at the pane width. Wrap card names, settings descriptions, warnings and error details. Allow long unbroken names to break inside the available space.
- Keep primary actions visible. Wrap toolbar groups when height allows. In a fixed-height toolbar, move secondary actions to an accessible More menu as the workspace header does. Give compact actions an unambiguous name, keyboard access and a full accessible label.
- Reserve ellipses for variable content such as filenames and song titles in fixed-height lists. Keep the complete value available through a tooltip and accessible name. Never rely on a tooltip to explain a clipped primary action.
- Exercise the restored layout at 1024 × 768 with Large text and Spacious spacing. Check both sides of each container breakpoint, long names and keyboard navigation. Test individual control bounds, label clipping and overlap as well as overall page width.

See the [Library restart](../tests/e2e/operator-appearance.test.ts), [settings](../tests/e2e/settings-navigation.test.ts), [theme gallery](../tests/e2e/theme-gallery.test.ts) and [header](../tests/e2e/workspace-viewport.test.ts) regressions.

## Editor layout and scrolling

- Use `.editor-frame` for the available height. Keep the document actions outside the scrolling content and group actions like Cancel and Save so they wrap together. Use `.editor-tools` for wrapping controls.
- Give each independent column one vertical scroll owner with `.editor-pane`. Let lists and inspector sections grow inside it. An editable text field can scroll independently. Avoid wrapping a scrolling pane in another scrolling dialog body.
- Fit the stage to the remaining rectangle. Keep selection tools in the inspector and allow operators to hide sidebars. When a split leaves too little room for either side, switch between views at the pane width and preserve draft state.
- At very short heights, let the whole form scroll if a pinned toolbar would hide the content. Verify keyboard access to the last control.
- Use `expectEditorLayout` in Electron tests to flag nested scrolling and horizontal overflow. Also inspect screenshots for clipped values, unbalanced wrapping and unusably small previews. Check output safety during editing.
