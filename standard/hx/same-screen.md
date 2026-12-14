# Ouro HX: a native screen reads as its web version

A native screen is the same app as its web version: the same nodes, with the same roles, names, states and values, in the same reading order and focus order, each within 2 points of its place on web. Every difference a platform keeps is written down, as a convention with its reason or as a gap with its issue and last day. A person who uses an app on the web and on a phone, with a screen reader, voice control or a keyboard, finds a control by what it is and what it's called, and so does an agent that drives both. Pictures can't check this ([#178](https://github.com/ourostack/ouro-ui-core/issues/178)): Pearl's text is Geist on web (`font-sans` in [`pearl.tokens.json`](../../tokens/themes/pearl.tokens.json)), and Apple's kit uses Geist only when the app registers it, and the system font otherwise ([OuroFont.swift L10-L12](https://github.com/ourostack/ouro-ui-apple/blob/d8fc1fa845ff44d3edb44e3eb270786a5f61898b/Sources/OuroHX/Theme/OuroFont.swift#L10-L12)), so the same words end in different places and a pixel diff fails everything or masks too much. This page is the rule every Ouro UI kit checks its screens against.

## Journeys

A journey is one screen of a sample app and what a person does on it, run the same way on web and on each native kit. Each is `standard/hx/journeys/<name>.journey.json`:

- `name` and `version`. The version changes when the screen or the steps do, and a reading records the version it ran, so a reading of an older version can't be compared.
- `summary`: what a person does, in a sentence.
- `screen`: its `width` and `height` in points, and its `content`, top to bottom: Ouro HX's components as their specs define them, each with its `component`, `props`, `slots` and the `events` the app handles.
- `steps`: the first opens the screen; each step after it presses one key where focus is (`key`: one of `Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, `ArrowUp`, `ArrowDown`, `ArrowLeft` and `ArrowRight`) or presses one node with a pointer (`press`: its role and name). Each says in `person` what a person sees after it.
- `platforms`: each native platform's written-down differences from web, its `conventions` and its `gaps`. Changing them needs no new readings.

The first journey is [`list.journey.json`](journeys/list.journey.json): a page header titled "Recipes" with a "New recipe" button, and an item group labelled "This week" with three recipes, each a pressable item. A person opens it, tabs to "New recipe", presses Enter to add "Untitled recipe" at the end of the list while focus stays on the button, tabs to the first recipe and the second, and goes back with Shift+Tab.

Each kit lays the screen out at the journey's size, at the top-left corner of where its app draws: web in a viewport of that size, a native kit in a frame of that size at the top-left of the safe area. A CSS pixel, a point, an effective pixel and a dp are each the unit the platform lays out in, so a box needs no conversion beyond leaving out the screen's scale.

## Readings

After each step, once its animations have settled, a kit reads the screen the way its platform's assistive technology reads it, and writes the reading as JSON: `journey` and `version`, the journey's; `platform`, `web` or one of `apple`, `windows` and `android`; `screen`, the size it laid the screen out at; and `steps`, each step's id, in the journey's order, with the screen's nodes after it. The nodes are flat, in the order a screen reader reads them, containers before what they hold. Each node has:

- `role`: one of `button`, `text`, `heading`, `group`, `listitem`, `textbox`, `image`, `progressbar`, `status` and `checkbox`, the roles a component spec's agent tree uses. A kit maps its platform's roles to these.
- `name`: its accessible name.
- `states`: each of `busy`, `checked`, `disabled`, `expanded`, `focused`, `invalid` and `selected` that holds.
- `value`: what a text box holds or how far a progress bar is, when it has one.
- `focus`: its place in the focus order, from 1, when Tab reaches it. A step's stops are numbered 1, 2, 3 and on, each once, and at most one node is `focused`.
- `box`: its `x`, `y`, `width` and `height` in points from the top-left corner of the journey's screen.

Web's reading is the reference. Web records it in core beside the journey, as `journeys/<name>.web.json` (the list journey's is [`list.web.json`](journeys/list.web.json)), and web's CI keeps its live reading equal to it. Each native kit compares its live reading with web's recorded one.

## How readings are compared

1. **Steps.** The readings are compared step by step in web's order. A step only one reading has is a `step` difference, and its nodes aren't compared.
2. **Pairs.** In each step, each web node is paired with the native node that is the same node. First by meaning: the same role and the same name, the first web node with them to the first native node with them, the second to the second, and so on. Then by place: each web node left, in reading order, to the native node left whose box overlaps its box and that has its name, so its role differs, or failing that its role, so its name differs; the one with the most area in common, then the first. A native node with neither the role nor the name of a web node is another node, even in the same place. A node only one reading has is a `node` difference.
3. **Fields.** Each pair is compared in this order: `role`, `name`, `states` as a set, `value`, where an empty value is no value, `focus`, `order` and `box`. For `focus` and `order` what counts is a node's neighbour: among the nodes both readings have, the one before it in the focus order, among the nodes both can focus, and the one before it in the reading order. So a node only one reading has moves no other node, and a node read in another place gives two `order` differences, where it left and where it arrived.
4. **Boxes.** Each of a box's edges, `left`, `top`, `right` and `bottom`, is compared with the same edge on web, and the box differs when an edge is more than 2 points away. A hundredth of a point more is rounding: frames come back in fractions of a point, and Apple's own target-size test allows 0.01 of slack for it ([ComponentClaimTests.swift L142](https://github.com/ourostack/ouro-ui-apple/blob/d8fc1fa845ff44d3edb44e3eb270786a5f61898b/Examples/OuroHXGallery/UITests/ComponentClaimTests.swift#L142)).

Differences come step by step: within a step, each web node in reading order with its fields in the order above, then the nodes only the native kit has, in its reading order; then the steps only the native kit read.

## Conventions and gaps

A difference fails unless the journey writes it down in `platforms.<platform>`:

- A **convention** is a difference the platform keeps on purpose, such as a platform that reads a list's label as a heading. It says `why`, and has no end.
- A **gap** is a difference the platform owes a fix for. It says `why`, links its `issue`, and gives `until`, its last day, as yyyy-mm-dd in UTC. It allows the difference through that day. From the next day the difference fails again and names the gap that ended.

Each allowance names the `field` it allows, any but `step`, and can narrow it: `step` to one step, `node` to a node by its `role`, its `name` or both, and for a box, `edges` to the edges it allows. The node is web's, or, for a node only the native kit has, the native kit's. A convention is chosen before a gap, and the first allowance that allows a difference is the one that does. An allowance that allows nothing is listed, as unused or as ended, and fails nothing; remove it.

## The cases

[`same-screen.cases.json`](same-screen.cases.json) is the comparison's test vector. `tolerance` is the box tolerance in points, and each case has `web` and `native`, each step's nodes; `allow` and `today` when it has allowances; the `differences` the comparison gives, in order, each with what allows it in `allowedBy` (`{ "convention": i }` or `{ "gap": i }`, counted from 0) and any ended gap in `endedGap`; the `unused` allowances, conventions first; and `why`. Every kit's copy of the comparison passes every case. It is published as `dist/hx/same-screen.cases.json`, and its `version` changes when a case does.

## The comparison

[`src/same-screen.mts`](../../src/same-screen.mts) is the comparison: `compareScreens(web, native, allow, today)` gives each difference with what allows it, and the unused allowances; `sameScreenProblems(webReading, nativeReading, allow, today)` says what fails as sentences with their fix; and `journeyProblems(journey)` and `readingProblems(journey, reading)` check the files. It imports nothing, and ships as `dist/hx/ouro-same-screen.mts` for kits to vendor or port. With Node 22.3 or later it is also the command a kit's CI runs:

```sh
node ouro-same-screen.mts list.journey.json list.web.json list.apple.json [--today yyyy-mm-dd]
```

It checks the three files, prints each difference that fails, each one a convention or a gap allows, and each unused or ended allowance, and exits 0 when nothing fails, 1 when a difference does and 2 when the files can't be compared. `--today` defaults to today in UTC.

## Kits

Each kit builds the journey's screen from Ouro HX's components, runs its steps in its UI tests, reads the screen after each one, and compares its reading with web's; each native kit then proposes its conventions and gaps to the journey by pull request. Web is [ourostack/ouro-ui#6204](https://github.com/ourostack/ouro-ui/issues/6204), which also records web's reading in core, Apple [ourostack/ouro-ui-apple#314](https://github.com/ourostack/ouro-ui-apple/issues/314), Windows [ourostack/ouro-ui-windows#99](https://github.com/ourostack/ouro-ui-windows/issues/99) and Android [ourostack/ouro-ui-android#106](https://github.com/ourostack/ouro-ui-android/issues/106). The decision is [`2026-12-13-same-screen.md`](../../docs/decisions/2026-12-13-same-screen.md).
