# Decision: an app's own screens use the composed tree, with their own components and typed events

Status: accepted, 2026-12-29, under Ari's standing authority to build it. It extends [Ouro's composed-UI tree](2026-11-14-composed-ui-own-tree.md) and [an app's own components](2026-11-20-local-composed-components.md), and makes one exception to the first: on an app's own screen, a button needn't be a declared action (4). What an agent may put on a person's screen doesn't change.

## Why

Ari, 2026-12-28, asked for one app on iPhone, Android and the web from "the composed tree stuff", then: "should be shared source of truth :) nothing by hand no effort duplicated!!!" and, about parts such as sheets, "yes must all be native".

The tree was made for cards an agent composes. A whole app screen needs more: tabs, a page header, long lists, sheets, a confirm question, a toast. It also needs a part to say what a person did to it. Today only `ActionButton` and `ViewButton` can be pressed, and a field only writes to the card's own data.

Adding those to `COMPONENTS` would hand them to every agent. A card that can draw a tab bar, or a confirm question in the app's own look, can pretend to be the app.

## Decision

1. **A second list, `SCREEN_COMPONENTS`, in its own module, `src/screen.mts`, and every name in it has a dot.** Ours start with `Screen.`, such as `Screen.Button`; the app's own parts start with `App.`, such as `App.Wheel`. `COMPONENTS` and every catalog stay as they are. A name in an agent's catalog holds only letters and digits (`localComponentProblems`), so no name an app uses today can clash, now or when the list grows.
2. **A dot in a name means "not for agents", and code checks it.** `agentCatalogProblems(catalog)` in `src/composed.mts` refuses a catalog with such a name. `mcpAppTreeResult`, `mcpAppTreeUpdateResult`, `treeUpdateProblems`, `applyTreeUpdate` and `compileFluid` call it, with a case each; `loadCatalog` refuses the name already. `screenCatalog(parts)` returns a type of its own, `ScreenCatalog`, which none of those accept. A kit draws screens through a separate entry point with its own map of renderers, and tests that its card renderer refuses `Screen.Button` even when the app has it registered for screens. Screens don't use `TreeUpdate`.
3. **An agent's card inside a screen is a reference, never nodes.** The part for it, `Screen.AgentCard`, holds only the card's id. The app hands the card to the host beside the tree, and today's renderer draws it with its own catalog, data, focus and presses. An app never puts nodes an agent sent into a screen's `children`: they would be checked as the app's own. The part is built when an app first needs it. Until then a screen can't show an agent's card.
4. **Events go to the app's own code and nowhere else.** The first record says every button is a declared action, because a card's sender is somebody else. Here the app is the sender, and a person pressing a button in it is already [the person's door](2026-12-13-press-origin.md). So a screen has no `ActionButton`. When a press does something an agent may also do, the app runs the same declared action through the person's door, with the press's origin, and asks first where it can't be undone.
5. **A component declares its events.** Its spec adds `events`: a name, a description and `value`, the fields sent with it. A field is text, a list of texts, true or false, or a number, so a reordered list can send `{ order, id, from, to }` and a sorted table `{ column, direction }`. A kit sends `{ id, event, value?, origin? }`. `id` is the node's, and `origin` is one of `PRESS_ORIGINS`, for the record only. A screen reader's action sends the same event as a finger. A test checks that a component's events here match its `component.spec.json`.
6. **An id means one thing.** Ids are unique in a tree, which `screenTreeProblems` checks. An id is never used again for something else: a row's id is its item's, and a button that comes to do something else gets a new id. Kits keep a part's focus, text and place by id, not by position.
7. **An event is checked against the newest tree when its turn comes.** `screenEventProblems(catalog, tree, event)` refuses it when the node has gone or is disabled, when its component doesn't declare the event, or when the value is wrong. The app has answered the event before by then. So the second tap on Send finds the button gone or disabled, and a press on a row that was just deleted does nothing.
8. **What moves every frame stays in the part.** A turning wheel or a dragged sheet is drawn by the kit, and the app hears the result: the thing picked, the sheet closed.
9. **What a person types is never lost or overwritten.** `TextField`, `Checkbox` and `Select` write to a card's data, which a screen doesn't have, so `screenCatalog` leaves them out and screens get their own.
   - The kit shows typing at once and numbers each edit. It sends `change { text, edit }` after a pause, and always before any other event, before the app goes away and when the field goes. `submit` carries the text too.
   - A tree gives a field `text` and the `edit` it answers. The field takes that text only when `edit` is its own latest and nobody is halfway through a composed character. Otherwise it keeps what the person typed.
   - A field that has gone may still send its last `change`, once. It's the one exception to 7.
10. **A part is finished when web, Apple and Android all draw it and pass its cases.** Ari, 2026-12-28: "whole point of ouro hx is to have the component libs be native and have parity from day 1". Each has a component spec with cases, like every other HX component. Until all three pass, the part is a preview. Changing one follows the same rule as adding one: the spec and its cases change first, and it's a preview again until all three pass them. Its Windows issue is opened from the same spec at the same time, and nobody waits for it.
11. **Previews can change.** `SCREEN_COMPONENTS`, `screenCatalog` and the event shape are a preview until an app has shipped with them on iPhone, Android and the web. Until then they can change without the 60 days' notice.

## What this changes

- Core: `src/screen.mts`, released as `dist/composed/ouro-screen.mts`, with its cases in `standard/hx/composed/screens/`; `agentCatalogProblems` and its callers; `AGENTS.md`, the README and the composed-UI guide. The list starts with `Screen.Button` and grows one part at a time as each spec lands.
- Web, Apple and Android: an entry point that draws a screen, sends its events and registers the app's own parts. On Apple and Android that is new: their loaders refuse every component that isn't HX's.
- Nothing for an app that only shows agents' cards.

## Prior art

Read on 2026-12-29.

| Find | Verdict | Why |
| --- | --- | --- |
| [Redwood](https://github.com/cashapp/redwood) | **Borrow** (the shape) | Its README describes a design system declared once, a display of it per platform, and shared code that returns elements of it: the shape used here. "This project is no longer under active development." The [host's record](2026-12-29-app-host.md) has what we test because of it. |
| [Crux](https://github.com/redbadger/crux) | **Borrow** (events as data) | The shell sends the shared core an `Event`, a plain value from a declared list. Crux leaves each screen to be written by hand per platform; here the screen is shared too. |
| [The Elm Architecture](https://guide.elm-lang.org/architecture/) | **Borrow** | "Update — a way to update your state based on messages". Fluid borrows it too. |
| React Native's [`TextInput`](https://github.com/facebook/react-native/blob/main/packages/react-native/Libraries/Components/TextInput/TextInput.js) | **Borrow** (numbered edits) | It has the same problem, typing that runs ahead of the app's answer, and sends a `mostRecentEventCount` with each update. |
| Phoenix LiveView's [form bindings](https://hexdocs.pm/phoenix_live_view/form-bindings.html) | **Borrow** (a field with an id keeps its text) | Forms with an id "recover input values automatically" after a reconnection. |
| Ouro Fluid's `fluidCatalog` ([record](2026-12-14-ouro-fluid.md)) | **Adopt** | It already adds `ViewButton` to a catalog for one use without giving it to every agent. |
