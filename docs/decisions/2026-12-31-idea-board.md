# Decision: one idea board, with the same words in every app

Status: accepted, 2026-12-31. [ourostack/ouro-ui#7360](https://github.com/ourostack/ouro-ui/issues/7360), after [ourostack/ouro-ui-apple#660](https://github.com/ourostack/ouro-ui-apple/issues/660).

## Why

The Apple kit released an idea board, and web apps need the same one. Two boards written side by side drift: one says how many people want an idea and the other doesn't, or one cuts an old idea from the list that the other keeps. Somebody who uses an app on a phone and on the web should read the same answer in both.

## Decision

What the kits share is a rule and its words, not a drawing. [`src/ideas.mts`](../../src/ideas.mts) reads the page of ideas an app gives the board and works out what each part says. [`ideas.cases.json`](../../standard/hx/ideas.cases.json) has every fixed sentence and the cases each kit passes. The [page](../../standard/hx/ideas.md) lists the screens and the rules.

The board has no component spec. A spec holds a control's parts, tokens and states, and the board is a screen made of controls that have theirs. What can differ between kits is what it says and which ideas it shows, and the cases cover that.

The rule makes no network call and stores nothing, so a kit can't send or keep anything by using it. Each kit calls the app's own service.

## Prior art

- Apple's [`OuroIdeas`](https://github.com/ourostack/ouro-ui-apple/blob/v1.27.0/Sources/OuroIdeas/IdeasPage.swift): **adopt** its words, states and order. The rule is a port of it, without its optional search of the whole board.
- [Turn](2026-12-29-ring-and-turn.md): **borrow** how a rule with no drawing is shared: an import-free module, a file of cases, and a comparison any kit can run.
- [UpdateSurface](2026-12-28-update-surface-spec.md): **borrow** saying what an agent can read and do beside what a person sees.
- Hosted feedback boards such as [Canny](https://canny.io/): **ignore.** They keep the ideas on their own service, and this board leaves them with the app.
