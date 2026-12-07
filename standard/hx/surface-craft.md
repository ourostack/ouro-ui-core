# Surface craft

A surface that holds a message or a status (an Alert, a toast, an update row, a prompt, an empty state) is calm, small and about its content. These rules apply to every such surface on every platform.

## The rules

- **Fit the content.** The box is the content plus its padding. A surface whose area is mostly blank, or a full-width or full-height container holding one line, is wrong. Size it to its content and let the app place it.
- **One band for a status.** A status with a title, an optional line and one action is one row: text first, the action trailing. It stacks only when less than 12rem is left beside the action. See [banner layout](banner-layout.md).
- **Quiet fill.** A faint tint with a hairline, never a flat mid-grey slab and never a heavy fill. Tone shows in a small accent (the icon, a tinted hairline), not in the whole surface.
- **A dot for a quiet status.** An inline band with a quiet tone (secondary, info, warning) marks the tone with a small dot, not a full-size icon. Keep the full icon for a real alert: an error with a description, or a blocking one. Destructive and warning tints stay a whisper.
- **Compact band.** Horizontal padding 12px, vertical 8px, a hairline border, a modest corner radius; the one action sits at the trailing edge, small.
- **One hierarchy.** A medium-weight title, then muted detail. At most one prominent action; others are quiet.
- **Facts on demand.** Details a person rarely needs (versions, channel, last checked) sit behind the status line, not in it.
- **A status is not a panel.** Never hold a status in a Sheet or a modal. A Sheet is for a task with content; a status lives in the page.

## How it is enforced

Ouro HX for web finds these in every story with Ouro Feel, in Chromium and WebKit: `stackedAction` for the lone action under text, and a container-fit measure for a box much larger than its content. CI fails on a finding, and there is no list of known surfaces.
