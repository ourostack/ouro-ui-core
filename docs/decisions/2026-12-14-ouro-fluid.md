# Decision: Ouro Fluid, a surface's behaviour as data that core lowers to the composed tree, ahead of time or live

Status: accepted, 2026-12-14. It extends [Ouro's composed-UI tree](2026-11-14-composed-ui-own-tree.md), [fields in it](2026-11-17-composed-fields.md), [its updates](2026-11-18-composed-tree-updates.md) and [an app's own components](2026-11-20-local-composed-components.md), and keeps their rules: every button that reaches the app is a declared action with its consent class, a sender can't change what it does, and every tree passes `validateTree`.

## Why

The composed tree says what a surface shows, not what it does. An agent could show a recipe's step and send an update to show the next one, but a person couldn't move to the next step, glance at the ingredients and come back, filter a list, pick an item and drill into it, or have a timer keep counting, unless an app wrote that interaction for that view, in code, before it shipped. So two things an app should be able to do weren't possible:

- **Rearrange, or invent, an interface after it ships.** A new interaction meant a new release of the app. An agent could only choose among views someone had already written.
- **Keep the person's place while the interface changes.** A tree replaced from scratch starts over: the step, the search, the timer and where the person was go with it.

Lean reading: the job is the person's (cooking, reading, deciding), so the measure is that they keep their place and the new interaction works the moment it arrives, and that nothing the platform can't do slips through as a silent no-op.

## Decision

1. **A program is data (`FluidProgram` in `src/fluid.mts`).** `{ "fluid": 1, "start", "views", "state", "on", "reads"?, "rev"? }`. `state` holds typed cells by name: `text`, `flag`, `index` (a position in a list) and `timer`. Each of `views` is a column of compact blocks over the composed components (`card`, `row`, `heading`, `text`, `field`, `check`, `choose`, `button`, `action`, `part`, `for` and the rest, `FLUID_BLOCKS`), with `id`, `when` and `label` on any of them. Text reads values with `{…}` (`"Step {@step.n} of {@step.count}"`, `"{@timer.left|clock} left"`); a reference is a data pointer that may turn on a state (`/recipe/steps/@step/text`), a state (`@step`), a list's item (`./name`) or a press's value (`$value`). A `for` repeats its blocks over a list, with `where`, `sort`, `key`, `take` and `empty`: that is filtering, selecting and drilling in, in one block. `on` maps each event to steps (`set`, `toggle`, `next`, `prev`, `start`, `pause`, `stop`, `peek`, `back`, `go`, `FLUID_STEPS`), each with an optional `when`. There is no code in it and no template per view: one interpreter runs every program.
2. **The same lowering ahead of time and live.** `compileFluid(catalog, program)` checks a program against the app's catalog and lowers it, or gives every problem with its path and nothing that runs. An app runs it in its tests on the programs it ships; an installed app runs it on a program or a patch that arrives later, with no new release and no executable code. `renderFluid` gives the tree, checked with `validateTree`; `pressFluid` runs an event; `writeFluid` takes a field's answer.
3. **A surface's own controls never reach the app.** `button` renders as a new component, `ViewButton` (`VIEW_BUTTON` in `src/composed.mts`, beside `ACTION_BUTTON`): pressing it sends the program's event to `pressFluid`, never an action, so it needs no consent. `action` renders as an `ActionButton` whose label, consent, press and confirm sheet come from the catalog (`actionButtonProps`). A program can't name an action the catalog lacks, send a field the action doesn't take, give input to a person-only action, or bind a field outside its data. Every input value, written in the program or read from data as the button renders (and every read's input), is of its field's kind, and never an object holding `@path`, which the composed tree would read as a binding rather than a value; a reference that holds nothing leaves its field out. It carries no authority of its own: what it can press is what the app declared. `ViewButton` joins a catalog with a program (`fluidCatalog`), not HX's `COMPONENTS`, until Apple's tree view draws it, and an app can't take its name for a component of its own.
4. **State is kept by name, so a rearrangement keeps the person's place.** A run (`FluidRun`) is plain JSON: each state's value by name, and the stack of views the person went through. `patchFluid(program, patch)` edits views, states, events and reads by name and blocks by id (null removes), all or nothing; a block id the program lacks is a problem, never ignored. `carryRun` then keeps every value whose state keeps its name and type, so the step, the search and the timer survive a patch, and blocks keep their ids, so a renderer keeps focus and what the person typed. A patch names the revision it is to (`base`) when the program has one (`rev`), so a stale edit is refused rather than applied to a program that moved on, and a patch naming a revision is refused by a program that has none.
5. **Peek and back return the person to where they were.** `peek` records, on the view the person leaves, the control they pressed (`from`) and the topmost node they could see (`anchor`); `back` pops to it and gives both, so the renderer puts focus and scroll back. `$back` is the platform's own back (an edge swipe, a sheet's drag, Escape) and leaves a peek exactly as a `back` step does, so every kit maps its gesture to one press. A timer holds an absolute end (`{ endsAt }`), so it keeps counting through a peek, a patch and a relaunch, and `renderFluid` says when the tree next changes by itself (`wakeAt`). Every function takes the time from its caller (`now`), so a run replays the same on every kit. A press changes all or nothing: a step that can't do what it says (seconds that aren't a number above 0, which may come as text such as a press's `"60"`; a timer that would end later than a whole number of milliseconds holds exactly; an index that isn't a whole number; a peek past `FLUID_MAX_STACK` views) refuses the whole press with its path. `carryRun` turns anything a host kept into a run `runProblems` accepts. Cases say nothing about how a peek is presented: a sheet on one platform and a pushed view on another both pass.
6. **Nothing it can't do is skipped quietly.** An unknown block or modifier, two blocks in one, a component the catalog lacks, a step on the wrong kind of state, a view, event or state the program lacks, an item read outside a `for`, `$value` outside an event, a part's literal prop its spec doesn't allow, a `for`, `list`, `choose` or part's list read from text that isn't a reference, or over something that isn't a list (one over nothing yet is empty, as data still to arrive), a state, event, view or block named `constructor` or `prototype`, a write to a state that isn't there, a run a host kept that isn't well formed (`runProblems`) and a view that would render more than `FLUID_MAX_NODES` nodes are each a problem with its path, and nothing draws. Values compare by content, keys in any order, and repeated items keep distinct ids whatever their keys.
7. **The host keeps its doors.** A surface never fetches: `reads` names data the surface needs by one of the app's actions whose consent is `read`, and `fluidReads` gives the host each read with its input, which the host runs through its own door with its own authority. A `part` places one of the app's own components ([local components](2026-11-20-local-composed-components.md)), which the host draws, such as a live transcript, with its props checked against the catalog's spec; HX's components are blocks of their own.
8. **Admission without a runtime.** `standard/hx/fluid/program.schema.json` (JSON Schema 2020-12) admits a program, a patch, a run and a press by shape, and its `x-ouro-limits` give the limits a host checks before it parses deeper (`FLUID_MAX_BYTES`, `FLUID_MAX_DEPTH`, `FLUID_MAX_BLOCKS`, `FLUID_MAX_NODES`, `FLUID_MAX_STACK`). `FLUID_MAX_DEPTH` is 64, under the 128 levels a common JSON reader allows by default ([serde_json](https://docs.rs/serde_json/latest/serde_json/struct.Deserializer.html)), so a host's own parser refuses nothing that core accepts. `pnpm fluid:generate` builds the schema from `src/fluid.mts`'s tables, so it can't drift.
9. **A client that only applies updates can follow a run.** `updateBetween` gives the composed update (`TreeUpdate`) that turns one render into the next, including across a peek, so a renderer that runs no program can follow one kept elsewhere: it draws `ViewButton`, sends its press back and applies the update. A data key whose new value is null, which an update can't set apart from deleting, or the empty key, whose pointer names the whole data model, sends the whole data model; trees with different roots, or an id twice, are refused with a problem saying to send the tree whole.
10. **One engine for every platform.** `dist/composed/ouro-fluid.js` is the same source as one plain script (Node's type stripping over the composed module, its MCP Apps and A2UI adapters and Fluid, joined with no imports), setting `globalThis.OuroFluid`, for an engine that reads neither modules nor TypeScript, such as JavaScriptCore in an Apple app. It needs no Node or browser API; `test/fluid.test.mts` replays every case with it in a bare JavaScript context.
11. **Conformance.** `standard/hx/fluid/cases/` holds the cases. Each gives a catalog, synthetic data, a program and a script (a press, a write or a patch at a time); `expect` has the run, the tree, the surface's states, `wakeAt`, `focus` and `anchor` after each entry, or the problems. `pnpm fluid:generate` writes them with the reference runtime and `pnpm fluid:check` fails CI on drift. Every kit that runs Fluid replays them unchanged.

## How compact an edit is

An author says only what changed. Two benchmarks, kept apart, measure it on hand-written programs and synthetic data; neither is a model's output (`pnpm fluid:sizes`, and `test/fluid.test.mts` holds both trends and the panes each patch changes).

A local edit, giving one pane of a board a filter, is the same 234 bytes however many panes the board has, and changes that one pane:

| Panes | Authored patch | Program | Tree it changes | Patch / tree | Panes changed |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 234 B | 319 B | 1458 B | 16.0% | 1 |
| 2 | 234 B | 488 B | 2625 B | 8.9% | 1 |
| 4 | 234 B | 826 B | 4959 B | 4.7% | 1 |
| 8 | 234 B | 1502 B | 9627 B | 2.4% | 1 |
| 16 | 234 B | 2872 B | 19144 B | 1.2% | 1 |
| 32 | 234 B | 5624 B | 38248 B | 0.6% | 1 |

A broad edit, one shared decision (a count on every pane, and one filter for all of them), is the same 405 bytes and visibly changes every pane, because the board repeats one pane over its data with `for`:

| Panes | Authored patch | Program | Tree it changes | Patch / tree | Panes changed |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 405 B | 363 B | 1466 B | 27.6% | 1 |
| 2 | 405 B | 363 B | 2641 B | 15.3% | 2 |
| 4 | 405 B | 363 B | 4991 B | 8.1% | 4 |
| 8 | 405 B | 363 B | 9691 B | 4.2% | 8 |
| 16 | 405 B | 363 B | 19280 B | 2.1% | 16 |
| 32 | 405 B | 363 B | 38512 B | 1.1% | 32 |

## What this changes

- Core: `src/fluid.mts`, released as `dist/composed/ouro-fluid.mts`; `VIEW_BUTTON` in `src/composed.mts`; the schema and cases in `standard/hx/fluid/`; `pnpm fluid:generate`, `fluid:check` and `fluid:sizes`; the adopter guide, [docs/guides/fluid.md](../guides/fluid.md).
- Web: a `FluidSurface` that runs a program with `ComposedSurface`, draws `ViewButton` with HX's button, and puts focus and scroll back on `back`.
- Apple: the same engine through JavaScriptCore, with `ouro-fluid.js`, so every platform runs one behaviour engine; SwiftUI draws the tree, `ViewButton` and its presses, and replays the cases unchanged. Windows and Android follow when their composed renderers take programs.

## Prior art

Read on 2026-12-14.

| Find | Verdict | Why |
| --- | --- | --- |
| [The Elm Architecture](https://guide.elm-lang.org/architecture/) | **Borrow** | Model, update and view as pure functions: Fluid's run, `pressFluid` and `renderFluid`. Elm's update is code; Fluid's is steps a program names, so it can arrive after the app ships. |
| [SCXML](https://www.w3.org/TR/scxml/) and [XState](https://stately.ai/docs/xstate) | **Borrow** | Events, guarded transitions and state as data. A full statechart (parallel and history states, actions that run code) is more than a surface needs, and its actions would reopen the consent question; Fluid keeps steps that only change the surface's state. |
| [A2UI v1.0](https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md) | **Adopt** (data binding) | A component reads the data model through a pointer, and an update sets it. A2UI has no state a surface keeps for itself or events that change it, so a program lowers to Ouro's tree, which A2UI already reaches. |
| [Adaptive Cards templating](https://learn.microsoft.com/en-us/adaptive-cards/templating/language) | **Borrow** | Text with `${…}` references and repeating a template over a list. Fluid writes `{…}` to keep `$` for a press's value, and keys each repeated item so its ids stay put. |
| [JsonLogic](https://jsonlogic.com/) | **Borrow** | Conditions as JSON objects (`{"==": [a, b]}`) that every platform evaluates alike. Fluid keeps five operators, enough to filter and pick, and none that compute. |
| [Vega-Lite](https://vega.github.io/vega-lite/) | **Borrow** | A compact grammar compiled to a full specification. The same split between what an author writes and the tree a renderer draws is what keeps a patch small. |
| [SwiftUI NavigationStack](https://developer.apple.com/documentation/swiftui/navigationstack) and [Android SavedStateHandle](https://developer.android.com/topic/libraries/architecture/viewmodel/viewmodel-savedstate) | **Borrow** | Navigation as a stack of values and state kept by key, so a person returns to where they were after a change or a restart. Fluid's stack and values are plain JSON for the same reason. |
| [JSON Schema 2020-12](https://json-schema.org/draft/2020-12) | **Adopt** | A host in any language admits a program before a runtime sees it. |
