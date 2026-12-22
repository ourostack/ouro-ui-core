# Decision: a page gets its margins from the kit, and a check looks for the ones that are missing

Status: accepted, 2026-12-22. The code lives in web, `ourostack/ouro-ui`: the rule and the starter in [#6926](https://github.com/ourostack/ouro-ui/pull/6926) and [#6928](https://github.com/ourostack/ouro-ui/pull/6928).

## Why

Ari, 2026-12-22, with a phone screenshot of poopalz.org/45, whose text sat against the screen's left edge: "gotta improve the sites too - eg why no margins on this page? lol - and what are the other things that got missed?", then "don't fix ad hoc. fix the system :)" and "shift left! :)".

One element held two of the site's own classes. `.wrap` set the side padding, and `.page`, later in the file, set `padding: 3rem 0 4rem`, whose zero took it away. Ouro check ran on that page in CI and passed it, for three reasons:

- No rule measured the distance to the screen's edge. `off-screen` begins past the edge.
- The site was plain HTML, and Ouro HX's page layout was a React component, so the site wrote its own.
- The finding that said so, `off-theme`, was waived as "not built on Ouro HX", and nothing listed the waiver again.

## Decision

1. **The margin comes from the kit, and a page can't remove it by accident.** `ouro-page` gives plain HTML the column and margin PageShell draws: 20px on a phone, more on larger screens, and never less than the device's safe area. Its side padding is `!important`, so padding a page sets on the same element, the cause above, has no effect on it. A brand changes `--ouro-page-gutter` and `--ouro-page-column`.
2. **A site of plain pages starts from Ouro UI too.** `ouro-site` on `<body>` sets the type scale, the space between things, the header and the footer from the theme. `start.sh` makes such a site, with Ouro check already in its CI. A site writes its tokens and the pieces only it has.
3. **`edge-gutter` is the check behind it.** At phone and tablet widths, words nearer than 16px to the screen's edge, or a control nearer than 8px, are a finding; so is anything inside the safe area, when that is larger. Controls get less because toolbars and close buttons sit nearer the edge on purpose. What scrolls sideways, what is cut off, and rows and cells that run from edge to edge are left alone.
4. **A waiver stays in sight.** The report lists each waiver that hid a finding, its reason and how many it hid. "Not built on Ouro HX" describes the thing to fix. Nothing is blocked.
5. **The live pages are checked daily.** One list names the live sites, and a scheduled run keeps one issue a site open while it has findings. A site that nobody has changed for weeks still gets a run.

## What stays out

- A rule against hand-written side padding in source. The rendered distance is what a person sees, and a site may have a good reason for its padding.
- A margin rule for desktop widths. Full-bleed layouts are common there, and the column's centring gives the room.

## Prior art

Read on 2026-12-22.

| Find | Verdict | Why |
|---|---|---|
| [Apple's Human Interface Guidelines, Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | **Adopt** | The system gives standard margins and safe areas as guides an app lays out against, so an app doesn't invent them. `ouro-page` is that for a web page. |
| [Material Design, layout](https://m2.material.io/design/layout) | **Borrow** | A 16dp margin on the smallest screens: the threshold for words. |
| [CSS environment variables](https://drafts.csswg.org/css-env-1/#safe-area-insets) | **Adopt** | `env(safe-area-inset-left)` and `-right`, read both by the layout and by the check. |
| [Lighthouse's content-width audit](https://developer.chrome.com/docs/lighthouse/pwa/content-width) | **Ignore** | It compares the window's inner width with its outer width, so a page with no margins passes. |
| [rlint](https://github.com/yail259/rlint) | **Ignore** | Runs overflow, tap-target and text checks at a phone's size; its list has no margin check. |
| Ouro HX's PageShell | **Adopt** | The same column and margins, now as one class plain HTML can use. |
