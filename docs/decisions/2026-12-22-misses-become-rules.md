# Decision: what a person catches by eye becomes a rule

Status: accepted, 2026-12-22. The web rules are in `ourostack/ouro-ui`, the Apple one in `ourostack/ouro-ui-apple`.

## Why

The missing margins on poopalz.org/45 ([page margins](2026-12-22-page-margins.md)) were one of about forty misses Ari had spotted on a screen before any check did. A list of them, set beside the rules that already ran, left a few that nothing would catch. This record says which became rules, and which did not.

## Decision

Six rules join Ouro check, and one of its rules grows.

1. **`covered-control`**: a control that no scroll brings out from under a fixed or sticky bar. It is tested only at the page's start and end, because in between a scroll clears it.
2. **`blank-row`**: a list row that keeps its height and draws nothing, beside rows with words.
3. **`heading-like-item`**: a heading in a navigation drawn exactly as the links under it.
4. **`heavy-image`**: a file over 300 KB with more than four times the pixels it is drawn with.
5. **`bad-icon`**: an icon that doesn't load or isn't square, or a home-screen icon with clear corners or art that just touches its edge. Art the edge crops passes: Poopalz's own icon crops both its pals.
6. **`moves-under-press`**: a checkbox, switch, radio or toggle button that is elsewhere once pressed.
7. **`leaked-value`** also finds an error shown by its own name, such as `CancellationError`. Ouro Feel has the same check for Apple apps, `wordsAreForPeople`.

## What stays out

- Wide screens left half empty, a card that needn't be one, and a checkbox that changes without motion. Each is right on some pages, so a rule would mostly find those.
- Text that vanishes after it is sent, and slow answers. They need the app's own steps, which Ouro Feel walks.

## Prior art

Read on 2026-12-22.

| Find | Verdict | Why |
|---|---|---|
| [WCAG 2.2, Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) | **Borrow** | It asks that a bar not hide the control with focus. `covered-control` asks the same for a control nobody has focused yet. |
| [Lighthouse, properly size images](https://developer.chrome.com/docs/lighthouse/performance/uses-responsive-images) | **Borrow** | It compares the drawn size with the file's at the screen's density. Its line is 4 KiB; ours is far higher, so a finding is always worth a new file. |
| [Cumulative Layout Shift](https://web.dev/articles/cls) | **Watch** | It leaves out shifts within 500 ms of a press, which is why a control that moves when pressed passed `layout-shift`. |
| [Maskable icons](https://web.dev/articles/maskable-icon) | **Borrow** | An icon has a safe zone, and its ground runs to every edge. |
