# Agent-composed UI: Ouro's tree, sent as itself, through MCP Apps or as A2UI

For an app team whose agent should show a person a card they can read and act on. The why is [the decision record of 2026-11-13](../decisions/2026-11-13-a2ui-catalog.md), and [2026-11-14's](../decisions/2026-11-14-composed-ui-own-tree.md), which makes Ouro's composed tree the source of truth and A2UI and MCP Apps adapters to it. It builds on [the one action model](actions.md): do that first.

The interface your agent composes is Ouro's own composed tree (`ouro-composed.mts`): interface as validated data, limited to your catalog, where every button is one of your declared actions with its consent class. Web's and Apple's kits draw it natively (`ComposedSurface` on each); [Windows](https://github.com/ourostack/ouro-ui-windows#agent-cards) and [Android](https://github.com/ourostack/ouro-ui-android#agent-cards) draw it too. Their READMEs document their current renderers and supported formats. The agent can send the tree itself, in an MCP tool result's `structuredContent.ouro`, or send A2UI messages, which the A2UI adapter turns into the same tree; MCP Apps and A2UI are formats the tree speaks, not the format Ouro composes in ([the 2026-11-17 record](../decisions/2026-11-17-composed-tree-leads.md)). The steps below take the A2UI route, which has the most tooling today.

Your agent writes [A2UI v1.0](https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/docs/a2ui_protocol.md) messages against Ouro HX's catalog. Web's `a2ui-surface` and Apple's `OuroA2UI` render them with Ouro HX. The only buttons are your declared actions, and pressing one follows its consent class: read and write run, consequential asks the person to confirm what the agent prepared, and person-only takes them to your app's own screen.

## 1. Vendor the files

From the latest [core release](https://github.com/ourostack/ouro-ui-core/releases), copy `ouro-composed.mts`, `ouro-mcp-app.mts`, `ouro-a2ui.mts`, `ouro-a2ui-catalog.mts` and `ouro-actions.mts` into one folder, and record the tag and each file's SHA-256 from `dist-manifest.json`. Never edit the copies. `ouro-composed.mts` imports nothing; the others import each other by those names.

```sh
gh release download --repo ourostack/ouro-ui-core --pattern 'ouro-a2ui*.mts' --pattern ouro-composed.mts --pattern ouro-mcp-app.mts --pattern ouro-actions.mts --pattern dist-manifest.json --dir tools/ouro-actions
```

## 2. Generate your catalog from your actions

```sh
node tools/ouro-actions/ouro-a2ui-catalog.mts catalog actions/kitchen.actions.mts a2ui/catalog.json --id https://example.com/a2ui/catalog.json
node tools/ouro-actions/ouro-a2ui-catalog.mts check actions/kitchen.actions.mts a2ui/catalog.json --id https://example.com/a2ui/catalog.json   # in CI
```

The catalog is HX's components plus `ActionButton`, whose `action` is exactly your action ids. Without `--id` its `catalogId` is `https://ui.ouroboros.bot/a2ui/v1/apps/<set>/catalog.json`. Give the catalog file to your agent: its `instructions` are written for the model.

`check` fails, exit 1, when the catalog is missing or differs from what `catalog` writes, naming the first line that differs. It sets aside the generator's version stamp (`ouro-a2ui 1.14.10` in `metadata`), so a catalog an older release wrote passes until a release changes what `catalog` writes; then running `catalog` fixes it. It compares the way the action checks do (`driftOf` in `src/actions.mts`; checked by the test named for ouro-ui-core#209 in `test/a2ui.test.mts`).

### Your own components

When HX's catalog lacks a card your app needs, declare it beside your actions: a named export `components` from the actions file. Each is a name, a line for the agent and typed props.

```ts
export const components = {
  WineCard: {
    description: "A wine with its vintage.",
    props: { name: { description: "Its name.", type: { kind: "string" }, required: true } },
  },
};
```

The catalog lists it, validation checks an agent's use of it as it checks HX's, and the app draws it with a renderer it registers. A local component's props are string, strings, boolean, enum, level, terms and children. It can't hold an action, an input or a path, because those carry consent and data, and it can't take HX's name or `ActionButton`. A catalog that names any other component is refused.

### Your app's own screens

This part is a preview: it can change without notice.

A card is written by an agent, so it can hold only what a catalog lists. Your app's own code can draw its own screens from the same tree with `ouro-screen.mts`, vendored beside `ouro-composed.mts`. There a press goes to your code as an event, instead of to an action.

```ts
import { screenCatalog, screenEventProblems, screenTreeProblems } from "./ouro-screen.mts";

const catalog = screenCatalog({
  "App.Wheel": {
    description: "A wheel that stops at one of its options.",
    namedBy: "name",
    props: {
      name: { description: "What it picks.", required: true, type: { kind: "string" } },
      options: { description: "The ids it can stop at.", required: true, type: { kind: "strings" } },
    },
    events: { pick: { description: "It came to rest.", value: { option: { description: "Where it stopped.", type: "string", names: "options" } } } },
  },
});
```

Your own parts are named `App.` and Ouro's `Screen.`. Neither can be in an agent's catalog, so a card can't draw a part of your app. Draw a tree only when `screenTreeProblems(catalog, tree)` is empty. Give your code an event only when `screenEventProblems(catalog, tree, event, drawn)` is empty; call it when the event's turn comes, with the newest tree and the one the person acted on. It refuses a press on something that has gone, is disabled, or is behind an open sheet. It also refuses one on or inside something `exact`, such as a confirm question, that has changed since. The rules are in [the decision](../decisions/2026-12-29-screen-components.md), and the cases a kit passes are in `standard/hx/composed/screens/`.

A row can have a colour of your own: `fill: "#4eac63"` on a `Screen.Item`. You send only that. The kit draws the words black or white, whichever reads better on it, so send a darker colour if you want white. A part of your own can do the same with `colors: ["fill"]` and `fillColors`.

Two pages that belong together go in a `Screen.TwoPages`, as the root or in a tab: `{ main: "wheel" }` with two `Screen.Page` children. An open foldable or a wide window shows both, and a phone shows the main one. You aren't told which, so put a way to reach the other page on a phone too, such as a tab of its own. While a person writes, name that page in `top` to keep it above the keyboard on a half-folded device.

To go softly from one stage of your app to the next, such as from its first run to its tabs, set `fadesIn: true` on the new root: a `Screen.Page`, `Screen.TabView` or `Screen.TwoPages` with an id of its own. It fades in over the page before. You don't choose the time, and with reduced motion on it's simply there. Leave it out for ordinary steps forward and back. A kit that doesn't have it yet refuses the tree, so send it once every kit you ship with does.

A `Screen.Button` can have a symbol before its words, as in `{ label: "Turn on pings", icon: "bell", fullWidth: true }`. Name what it means, from [the list](../../standard/hx/icons.md), and each platform draws its own. A name a kit doesn't know leaves the button without one, so check yours against `BUTTON_ICONS` in a test. With `fullWidth` the button fills the width of what it's in; without it, it's as wide as its words. A kit that doesn't have `icon` and `fullWidth` yet refuses the tree, so send them once every kit you ship with does.

To keep a page's main button in view while the rest scrolls, put it in the page's children and name it in `footer: ["order"]` on the `Screen.Page`. A footer takes buttons and short lines of text, from the top down. It sits at the bottom when everything fits too, so it doesn't move when the words above it change. It stays above the keyboard and the phone's home bar, and when very large text or a short window leaves too little room, it scrolls with the page. For a page without a bar, such as a step of a first run, set `hideTitle: true`. Keep `title`, which screen readers still use, and give the page a level 1 `Heading` if it has one to show. Such a page can't be `refreshable` or have a `fill`. A kit that doesn't have these yet refuses the tree, so send them once every kit you ship with does.

To put a welcome page's picture, title and words in the middle, put them in a `Screen.Centered`, with the cards after it, beside it in the page. It centres its own children, and every line of its own `Heading`s and `Text`s. Words inside anything else, such as a card, a list or a vertical `Stack`, stay as they were. A `Screen.Picture` on its own is about as big as an emoji, so make larger art a part of your app's own, which is centred at the size you draw it. `gap` is a Stack's; for a title closer to its words than to the picture, put those two in a `Screen.Centered` of their own inside it. A footer is in the middle already. A kit that doesn't have it yet refuses the tree, so send it once every kit you ship with does.

## 3. Validate what the agent wrote, before anything renders

```sh
node tools/ouro-actions/ouro-a2ui-catalog.mts validate a2ui/catalog.json messages.json
```

Or in code, `validateMessages(catalog, messages)`. Each problem is in A2UI's validation error format (`VALIDATION_FAILED`, `surfaceId`, `path`, one-sentence `message`), so you can hand them back to the model to correct itself. Input prepared for a person-only action fails with the action model's typed refusal. Once a stream is valid, `validateMessages` also checks the tree each surface resolves to with `validateTree`, so a name that breaks [Ouro HX's accessible-name rule](../../standard/hx/accessible-names.md) fails at its path, a label bound to the data model included: an empty or symbol-only label or option, a picture's description with no words, a machine id, or an `@accessibility` `label` that leaves out the words its component shows (the cases are `invalid-names.json` and `invalid-bound-names.json`).

`validateMessages` also refuses a stream too big to draw safely, past any of three limits: a tree more than 24 components deep (`MAX_DEPTH`), a surface that resolves to more than 5,000 nodes (`MAX_NODES`), and a surface that copies more than 1,000,000 characters out of its data model and messages (`MAX_SIZE`). A child two components share, or a template over a list, counts once for each place it appears, and so does each value it shows; it also counts as deep as it resolves under each of them (#204). The cases are `invalid-too-deep.json`, `invalid-too-deep-shared.json`, `invalid-too-wide.json` and `invalid-too-big.json`. `resolveSurface` throws past any of the three, so even a stream nobody validated can't exhaust the stack or memory; validate a stream first, so you get its problems as a list.

Before it counts any of them, `validateMessages` refuses a stream nested more than 256 lists and objects deep (`MAX_NESTING`, from `src/composed.mts`), at the first list or object past it, so no value can exhaust a validator's stack (#205). A data write counts one level for each segment of its pointer, so a write that would nest the data model past 256 is refused too, and so is a field whose pointer would. `validateTree`, `treeUpdateProblems` and `mcpAppTreeResult` hold a tree, an update and an MCP Apps result's data to the same limit. The cases are `invalid-too-nested.json` and `invalid-too-nested-pointer.json`, and for tree updates, `invalid-update-too-nested.json` and `invalid-update-too-nested-pointer.json`.

Windows' and Android's kits refuse the same streams with the same words, except a tree that resolves past 24 deep and a value nested past 256 ([ouro-ui-windows#102](https://github.com/ourostack/ouro-ui-windows/issues/102), [ouro-ui-android#109](https://github.com/ourostack/ouro-ui-android/issues/109)). Apple's refuses none of them yet ([ouro-ui-apple#313](https://github.com/ourostack/ouro-ui-apple/issues/313), [ouro-ui-apple#316](https://github.com/ourostack/ouro-ui-apple/issues/316)).

## 4. Return it as an MCP App

Build web's `OuroMcpApp` view once for your catalog, from a checkout of [ouro-ui](https://github.com/ourostack/ouro-ui) at a release tag, and commit the file:

```sh
node scripts/mcp-app.mts build --catalog ../kitchen/a2ui/catalog.json --out ../kitchen/a2ui/view.html \
  --handoff-url 'https://kitchen.example.com/recipes?do={action}' --name Kitchen
```

It writes one HTML file with its script, its styles and your catalog inline, so it loads under MCP Apps' default content security policy. `--handoff-url` is where a person-only button sends the person, with `{action}` replaced by the action id; without it the card tells them what to do in your app. Rebuild it when the catalog changes.

```ts
import { readFileSync } from "node:fs";
import { mcpAppResource, mcpAppToolMeta, mcpAppToolResult } from "../tools/ouro-actions/ouro-a2ui.mts";

const ouroMcpAppHtml = readFileSync("a2ui/view.html", "utf8");
const catalog = JSON.parse(readFileSync("a2ui/catalog.json", "utf8"));

const card = mcpAppResource({ uri: "ui://kitchen/card", name: "Recipe card", html: ouroMcpAppHtml });  // listing + contents
server.registerTool("show_recipe", { /* ... */ _meta: mcpAppToolMeta("ui://kitchen/card") }, async ({ recipe }) =>
  mcpAppToolResult({ text: `Here is ${recipe}.`, catalog, messages }));     // validates, then puts the stream in structuredContent.a2ui
```

The view renders `structuredContent.a2ui` with Ouro HX. A server that builds Ouro's composed tree itself, with no A2UI, returns `mcpAppTreeResult({ text, catalog: loadCatalog(catalog), tree })` from `ouro-mcp-app.mts` instead, and the view draws `structuredContent.ouro` the same way (web's `OuroMcpApp` from the release after core 0.11.0). Either way, and when the person presses a button it calls that action's own MCP tool through the host (after they confirm, for a consequential one). If your cards show images from your own site, add that origin to the contents: `{ ...card.contents, _meta: { ui: { csp: { resourceDomains: ["https://kitchen.example.com"] } } } }`. Web's [`OuroMcpApp` docs](https://ui.ouroboros.bot/docs/ouro-mcp-app/) have the rest.

## Approval cards in a chat

When an agent prepares a consequential action in a chat, it asks with the same card every surface draws. Vendor `ouro-chat-approval.mts` beside `ouro-composed.mts` ([decision](../decisions/2026-11-22-chat-approval-cards.md)):

```ts
import { readFileSync } from "node:fs";
import { loadCatalog } from "./ouro-a2ui.mts";
import { approvalCard, readApproval, telegramApproval } from "./ouro-chat-approval.mts";

const catalog = loadCatalog(JSON.parse(readFileSync("a2ui/catalog.json", "utf8")));
const card = approvalCard(catalog, "share_shopping_list", prepared, { id: approvalId });
await bot.sendMessage(chatId, telegramApproval(card)); // or teamsApproval(card), or textApproval(card) for iMessage and SMS

// When the person answers (a button's callback data, a Teams submit, or a text reply):
const answer = readApproval(card, { callbackData: query.data });
if (answer.decision === "approve") await run(answer.press); // the card's exact input, pressed by the person
```

The card shows the action's label, its `confirm` question word for word and a row for every value it sends. It is frozen with that input, so an agent that wants to change a value asks again with a new card. `approvalCard` throws, with the fix, for an action that doesn't ask, for a value the card has no row for, and for a missing required value. `telegramApproval` throws rather than cut a card past Telegram's 4,096 characters. `readApproval` approves only a plain yes to this card's id. A stale card's button gives `not-this-card`, and anything else gives `unclear`. Both run nothing.

## Choice cards in a chat

When a harness asks a person to pick one of 1 to 5 options, such as an Ouroboros letter, it sends a choice card and reads the answer with a choice reader. Vendor `ouro-chat-choice.mts`, which imports nothing ([decision](../decisions/2026-12-13-chat-choice-cards.md)):

```ts
import { choiceReader, telegramChoice } from "./ouro-chat-choice.mts";

const reader = choiceReader({ waiting: saved }); // what reader.waiting() gave before a restart, if anything
const issued = reader.issue(
  { id: "L7", title: "Slugger asks: Which name ships?", context: "It is your product.", options: [{ label: "Orca", effect: "Ship as Orca." }, { label: "Ouro", effect: "Ship as Ouro." }] },
  { to: String(user.id), expiresAt },
);
await bot.sendMessage(chatId, telegramChoice(issued)); // or teamsChoice(issued), or textChoice(issued.card) for iMessage and SMS
save(reader.waiting());

// When the person answers (a button's callback data, a Teams submit, or a text reply):
const answer = reader.read({ callbackData: query.data, from: String(query.from.id) });
await bot.answerCallbackQuery(query.id); // Telegram shows a progress bar until you do
if (answer) record(answer); // { id: "L7", option: 2 }
save(reader.waiting());
```

Build the card only from fields you checked, such as a letter you filed: an agent never writes one. `reader.issue` throws, with the fix, for a field that is missing, too long or more than one line, a field that could pass for the card's option block, two options with one label, and fewer than 1 or more than 5 options. `to` is the chat's own id for the person (a Telegram user's `id`, a Teams user's `aadObjectId`), and every answer's `from` must equal it.

The reader takes back only that person's answer, once, before the card expires. A second press, another person's press, a forged callback and a button from an earlier card with the same id all give undefined. A text reply is the card's id and an option's number, as the text form asks (`L7 2`), and may add a note after a dash (`L7 2 — after lunch`), which comes back as `answer.note`. When a card is answered somewhere else or withdrawn, call `reader.close(to, id)`. Save `reader.waiting()` after each issue and answer and give it to the next reader, so buttons sent before a restart still work.

## What every renderer must do

`standard/hx/a2ui/conformance/cases/` holds message streams and the tree each must resolve to, including each button's label, consent, press (`run`, `confirm`, `handoff`) and resolved input, or the problems an invalid stream gives. Each valid case's `expect` is Ouro's composed tree (`ComposedNode` in `src/composed.mts`), which `validateTree` accepts; a renderer's tree view draws that tree whatever format it came from. `pnpm a2ui:generate` writes the `expect` of each case from the A2UI adapter's resolver in `src/a2ui.mts`; `pnpm a2ui:check` fails when they drift. `recipe-card-agent.json` is a card a model composed, unedited; its `source` names the model and the prompt. A renderer that resolves streams itself refuses one past `MAX_DEPTH`, `MAX_NODES`, `MAX_SIZE` or `MAX_NESTING` with the same problem; each constant's comment says how it counts (`MAX_NESTING`'s is in `src/composed.mts`, the others' in `src/a2ui.mts`).

A confirm sheet's rows (`props.confirm.fields`) are `{ label, value }`, and `raw` too when the value is a name standing in for an id: show `value` as the row, and `raw` small beside it. A field's `shownAs` (in the catalog's action input) names the sibling input that carries the name, so a renderer with only the catalog resolves it the way `resolveSurface` does (`confirm-names.json` is the case). To name an id from your own data instead, pass `resolveMessages(catalog, messages, { label: ({ action, field, value, input }) => title })`; it wins over what the agent prepared, since the agent's text is the one thing the person can't check. Without either, the row shows the id, as before. Only an id field (one with `shownAs`) shows a name: every other row shows exactly what will be sent, and `validateTree` refuses a sheet whose rows don't (#88).

A field the person fills in (`TextField`, `Checkbox`, `Select`) carries `value`, an absolute JSON pointer into the data model: show what the data holds there, and write the person's answer back to it with `setPointer`. Keep the data model beside the tree, starting from the surface's `dataModel` (or MCP Apps' `structuredContent.ouro.data`). A button input bound to a path a field writes stays `{"@path"}` in the tree, and so does its confirm row (`bind`, with an empty `value`); one bound to a path no field writes is resolved, as before. When the person presses, call `resolveButton(button, data)` for the confirm sheet and `personPress(button, confirmed, data)` for the press, so both carry what the person entered (`inputs.json` is the case).

To change a card the view already shows, send only what changed: `mcpAppTreeUpdateResult({ text, catalog, update })` puts `{ nodes?, data? }` in `structuredContent.ouro.update` (core 0.19.0 on). Each node replaces the tree's one node with its id, children and all, and each `{ path, value }` sets the data model at a JSON pointer, `null` deleting it, as A2UI's `updateComponents` and `updateDataModel` do. A renderer applies it with `applyTreeUpdate(catalog, tree, data, update)`, which gives the new tree and data or only problems: an id the tree lacks, an id a template's instances share, an unsafe path, or a tree `validateTree` refuses. Keep what the person entered, except where the update set a value. `standard/hx/composed/updates/` holds the cases ([the 2026-11-18 record](../decisions/2026-11-18-composed-tree-updates.md)).

When pressed, a button sends A2UI's `action` named after the action id, with the input as `context` and `metadata.extensions.bot_ouroboros_action` = `{ consent, by: "person", confirmed }`. `actionMessage()` builds it, and refuses a person-only button or an unconfirmed consequential one. A renderer answers every `callRendererFunction` with `INVALID_FUNCTION_CALL` (`functionCallProblem()` gives the message): an agent acts through the action's own tool, never through the screen.
