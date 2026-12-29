# Decision: an app's own screens use the composed tree, with their own components and typed events

Status: accepted, 2026-12-29, under Ari's standing authority to build it. It extends [Ouro's composed-UI tree](2026-11-14-composed-ui-own-tree.md) and [an app's own components](2026-11-20-local-composed-components.md). What an agent may put on a person's screen doesn't change.

## Why

Ari, 2026-12-28, asked for one app on iPhone, Android and the web from "the composed tree stuff", then: "should be shared source of truth :) nothing by hand no effort duplicated!!!" and, about parts such as sheets, "yes must all be native".

The tree was made for cards an agent composes. A whole app screen needs more: tabs, a page header, long lists, sheets, a confirm question, a toast. It also needs a part to say what a person did to it. Today only `ActionButton` and `ViewButton` can be pressed, and a field only writes to the card's own data.

Adding those to `COMPONENTS` would hand them to every agent. A card that can draw a tab bar, or a confirm question in the app's own look, can pretend to be the app.

## Decision

1. **A second list, `SCREEN_COMPONENTS`, in its own module, `src/screen.mts`.** `COMPONENTS` stays as it is, and so do `componentsFor`, every catalog and every conformance case. `screenCatalog(local)` makes the catalog a screen is checked with: `COMPONENTS`, `SCREEN_COMPONENTS` and the app's own components.
2. **Only code that ships inside the app may use it.** A catalog from an actions file, A2UI, MCP Apps or Fluid never contains a screen component, and `localComponentProblems` refuses their names, so an app can't add one to an agent's catalog by accident. A renderer draws a screen through a separate entry point. An agent's card inside a screen keeps its own catalog and is drawn by today's renderer; the two trees are never joined.
3. **A screen component declares its events.** Its spec adds `events`: a name, a description and the value sent with it (none, text, a list of texts, true or false, or a number). A kit sends `{ id, event, value? }`, where `id` is the node's. `screenEventProblems(catalog, tree, event)` refuses an event whose node isn't in the tree the app drew last, whose component doesn't declare it, or whose value is the wrong kind. So a press on a row that has just gone does nothing.
4. **Events go to the app's own code and nowhere else.** They aren't actions and carry no consent class. Consent classes are there because the sender of a card may be dishonest about its buttons, and an app doesn't lie to itself. A screen has no `ActionButton`. When a press does something an agent may also do, the app runs the same declared action.
5. **What moves every frame stays in the part.** A turning wheel, a dragged sheet or typing is drawn by the kit. The app hears the result: the thing picked, the sheet closed, the text after a pause and again when the person leaves the field.
6. **An app's own part may send events too, on a screen.** It declares them as in 3, and each kit gets a way to register one. In an agent's card an app's own part still can't.
7. **A part is finished when web, Apple and Android all draw it and pass its cases.** Ari, 2026-12-28: "whole point of ouro hx is to have the component libs be native and have parity from day 1". Each has a component spec with cases, like every other HX component. Until all three pass, the part is a preview. Changing one follows the same rule as adding one: the spec and its cases change first, and it's a preview again until all three pass them. Its Windows issue is opened from the same spec at the same time, and nobody waits for it.
8. **Previews can change.** `SCREEN_COMPONENTS`, `screenCatalog` and the event shape are a preview until an app has shipped with them on iPhone, Android and the web. Until then they can change without the 60 days' notice.

## What this changes

- Core: `src/screen.mts`, released as `dist/composed/ouro-screen.mts`, with its cases in `standard/hx/composed/screens/`. The list starts with `Button`, whose spec is there, and grows one part at a time as each spec lands.
- Web, Apple and Android: an entry point that draws a screen, sends its events and registers the app's own parts.
- Nothing for an app that only shows agents' cards.

## Prior art

Read on 2026-12-29.

| Find | Verdict | Why |
| --- | --- | --- |
| [Redwood](https://github.com/cashapp/redwood) | **Borrow** (the shape) | Its README describes a design system declared once, a display of it per platform, and shared code that returns elements of it: the shape used here. "This project is no longer under active development." The [host's record](2026-12-29-app-host.md) covers why, and what we test because of it. |
| [Crux](https://github.com/redbadger/crux) | **Borrow** (events as data) | The shell sends the shared core an `Event`, a plain value from a declared list. Crux leaves each screen to be written by hand per platform; here the screen is shared too. |
| Ouro Fluid's `fluidCatalog` ([record](2026-12-14-ouro-fluid.md)) | **Adopt** | It already adds `ViewButton` to a catalog for one use without giving it to every agent. `screenCatalog` does the same for screens. |
