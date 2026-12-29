# Ouro Fluid: a surface's behaviour as data

Ouro Fluid lets an app, or an agent working for its person, say what a surface holds, shows and does as data, and have core lower it to Ouro's composed tree ([the decision](../decisions/2026-12-14-ouro-fluid.md)). The same program is checked when the app builds and runs live in the installed app, and a patch to it, such as a rearrangement or a new interaction, takes effect at once and keeps the person's place.

## A program

A cook mode with a step, a timer and a peek at the ingredients (the full program is the conformance case [`cook-peek-resume.json`](../../standard/hx/fluid/cases/cook-peek-resume.json)):

```json
{
  "fluid": 1,
  "start": "cook",
  "state": { "step": { "index": "/recipe/steps" }, "timer": { "timer": null }, "query": { "text": "" } },
  "views": {
    "cook": [
      { "badge": "Step {@step.n} of {@step.count}", "id": "position" },
      { "text": "{/recipe/steps/@step/text}", "id": "instruction" },
      { "badge": "{@timer.left|clock} left", "when": "@timer.running", "id": "timer" },
      { "row": [
        { "button": "Next step", "on": "next", "primary": true, "when": "!@step.last", "id": "next" },
        { "button": "Ingredients", "on": "peekIngredients", "id": "peek-ingredients" }
      ] }
    ],
    "ingredients": [
      { "field": "Find an ingredient", "bind": "@query" },
      { "for": "/recipe/ingredients", "where": { "has": ["./name", "@query"] }, "key": "./name",
        "each": [{ "text": "{./amount} {./name}" }] },
      { "button": "Back to step {@step.n}", "on": "back" }
    ]
  },
  "on": {
    "next": [{ "next": "step" }, { "stop": "timer" }],
    "peekIngredients": [{ "peek": "ingredients" }],
    "back": [{ "back": true }]
  }
}
```

- **State** is typed and named: `{"text": ""}`, `{"flag": false}`, `{"index": "/a/list"}` and `{"timer": null}`. Read it as `@name`; an index also as `@step.n`, `.count`, `.first` and `.last`, and a timer as `@timer.left`, `.running`, `.paused` and `.done`.
- **Blocks** are the composed components in short: `card`, `column`, `row`, `heading`, `text`, `badge`, `image`, `list`, `terms`, `separator`, `alert`, `field`, `check`, `choose`, `button` (a `ViewButton`), `action` (an `ActionButton`, labelled by your catalog), `part` (one of your own components) and `for`. Every block takes `id`, `when` and `label`. Give an id to any block a patch may change or a person may return to.
- **Events** are steps: `set`, `toggle`, `next`, `prev`, `start`, `pause`, `stop`, `peek`, `back` and `go`, each with an optional `when`.

## Check it when you build

Vendor `ouro-fluid.mts` beside `ouro-composed.mts` from a core release, or, for an engine that reads no modules (JavaScriptCore in an Apple app), `ouro-fluid.js`, one plain script that sets `globalThis.OuroFluid`. Pin the release asset's SHA-256: its first line names the release, so a build from a branch has other bytes. Pass values in as JSON the engine parsed. Where the engine has no `structuredClone`, the script copies values through JSON, which reads `-0` as `0`; a program's values are JSON, so give no `-0` where a platform's result must match another's. Lower every program you ship in your tests:

```ts
import { readFileSync } from "node:fs";
import { loadCatalog } from "./ouro-a2ui.mts";
import { compileFluid } from "./ouro-fluid.mts";

const catalog = loadCatalog(JSON.parse(readFileSync("a2ui/catalog.json", "utf8")));
const lowered = compileFluid(catalog, program);
if ("problems" in lowered) throw new Error(lowered.problems.map((p) => `${p.path} ${p.message}`).join("\n"));
```

`loadCatalog` reads the A2UI guide's catalog JSON into the catalog `compileFluid` takes; vendor `ouro-a2ui.mts` and `ouro-mcp-app.mts`, which it imports, beside `ouro-fluid.mts` and `ouro-composed.mts`. `compileFluid` refuses an unloaded catalog and anything it can't run, with its path: a block, modifier or component the catalog lacks, an action you didn't declare, a field an action doesn't take, a view, state or event the program lacks. Nothing is skipped quietly (checked by `test/fluid.test.mts`).

## Run it

```ts
const { fluid } = lowered;
let run = startRun(fluid);                               // or carryRun(fluid, keptRun)
const shown = renderFluid(fluid, data, run, Date.now()); // { tree, data, wakeAt? } or { problems }
// Draw shown.tree with your composed renderer and shown.data as its fields' data model.
// A ViewButton press:      run = pressFluid(fluid, data, run, { on, value, from, anchor }, Date.now()).run
// The platform's own back:  run = pressFluid(fluid, data, run, { on: "$back" }, Date.now()).run
// A field's answer at /@/…: run = writeFluid(fluid, run, pointer, value).run
// Re-render at shown.wakeAt while a timer runs.
```

A press that changes the view gives `focus`, the id to move focus to, and `anchor`, the id to bring back into view. After `back`, they are the control that opened the peek and what the person last saw.

## Change it live

```ts
const patched = patchFluid(program, { base: program.rev, rev: "r2", blocks: { instruction: newBlock } });
const next = "program" in patched ? compileFluid(catalog, patched.program) : patched;
if ("fluid" in next) run = carryRun(next.fluid, run);    // the step, the search and the timer stay
```

A patch edits `views`, `state`, `on` and `reads` by name and `blocks` by id, and null removes one. It applies all or nothing. When the program has a `rev`, the patch's `base` must name it.

## What core does, and what your host owns

Core lowers, checks, renders and runs, all as pure functions of what you give it. Your host owns:

- **Transport and revisions:** receiving programs and patches, and choosing each `rev`.
- **Admission:** checking a program against [`program.schema.json`](../../standard/hx/fluid/program.schema.json) and its `x-ouro-limits` before it reaches a runtime, if you parse it outside JavaScript.
- **Data:** running each read `fluidReads` lists (`{ reads }`, or `{ problems }` when an input it reads isn't of its field's kind) through your own door, with your person's authority, and putting what it gives at its pointer. A surface reads only by your actions whose consent is `read`, and never fetches.
- **Actions:** running an `ActionButton`'s press as your composed renderer already does. A program can only press what your catalog declares, with its consent.
- **Your own components:** drawing each `part`, as you draw your catalog's own components today.
- **Keeping the run:** saving it, discarding it or moving it to another device. It is plain JSON, and a timer holds an absolute end, so it keeps counting. Core checks a run you give it (`runProblems`) and refuses a malformed one; `carryRun` mends one from an older program.
- **Time, gestures and focus:** passing `now`, mapping your platform's back to `$back`, and moving focus and scroll to `focus` and `anchor`.

## Conformance

Replay every case in [`standard/hx/fluid/cases/`](../../standard/hx/fluid/cases/) in your kit's tests. A case's `catalog` names a file in [`standard/hx/a2ui/conformance/`](../../standard/hx/a2ui/conformance/), the A2UI conformance catalogs: start a run, apply each script entry at its time, and compare the run, the tree, the surface's states (`/@`), `wakeAt`, `focus` and `anchor` with its `expect`. A case named `invalid-*` must give its problems.
