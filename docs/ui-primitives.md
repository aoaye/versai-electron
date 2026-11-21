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
