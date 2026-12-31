# Adopting the one action model

For an app team (Spoonjoy first) moving its actions onto one declaration each. The why is [the decision record of 2026-11-13](../decisions/2026-11-13-agents-use-agent-interfaces.md); the design is [the spec](../superpowers/specs/2026-11-13-one-action-model-design.md); the promises are [the action claims](../../standard/ax/actions.md).

You declare each action once in TypeScript. `ouro-actions.mts generate` writes its CLI command, MCP and WebMCP tools, web control props and component AX entry, App Intent, SwiftUI button and Reins action into a folder you commit. `check` and `compare-mcp` fail your CI when anything drifts from the declarations.

## 1. Vendor the generator

Take `ouro-actions.mts` and `actions.claims.json` from the latest [core release](https://github.com/ourostack/ouro-ui-core/releases), the way platforms take the Apple claims: copy them into your repository and record the release tag and each file's SHA-256 from the release's `dist-manifest.json` (`dist/actions/ouro-actions.mts`, `dist/ax/actions.claims.json`). Never edit the copies. It needs Node 22.18 or later and nothing else.

```sh
gh release download --repo ourostack/ouro-ui-core --pattern ouro-actions.mts --pattern ouro-actions-tools.mts --pattern actions.claims.json --pattern dist-manifest.json --dir tools/ouro-actions
```

## 2. Declare

One file exports the set as its default export. Import from your vendored copy.

```ts
import { defineAction, defineActions, field } from "../tools/ouro-actions/ouro-actions.mts";   // from actions/shopping.actions.mts

export const addShoppingListItem = defineAction({
  id: "add_shopping_list_item",   // snake_case; it is the MCP tool name, so keep your existing tool names
  consent: "write",               // read | write | consequential | person-only
  label: "Add to list",           // the person's button text
  description: "Add an item to your shopping list.",   // the person's one sentence
  agent: "Add one item to the person's shopping list. Give the name as the person said it; leave quantity and unit out when they gave none.",
  when: "Pick this to add an item to the list.",
  input: {
    name: field.string({ label: "Item", description: "What to buy, as the person said it.", arg: true }),
    quantity: field.number({ label: "Quantity", description: "How many or how much.", optional: true, exclusiveMinimum: 0 }),
    unit: field.string({ label: "Unit", description: "The unit of the quantity, such as g, cups or cans.", optional: true }),
  },
  output: { id: field.string({ label: "Item id", description: "The new item's id." }) },
  cli: "list add",                // optional; defaults to the id in kebab case
});

export const shareShoppingList = defineAction({
  id: "share_shopping_list", consent: "consequential", label: "Share list",
  description: "Share your shopping list.", agent: "Prepare sharing the shopping list.",
  when: "Pick this to share the list.",
  confirm: "Share your shopping list?", source: "https://example.com/sharing",
  input: { recipient: field.string({ label: "Recipient", description: "Who to share with.", optional: true, arg: true, default: "family" }) },
  output: {},
});

export default defineActions("shopping", [addShoppingListItem, shareShoppingList], { tool: "spoonjoy" });
```

Choosing the consent class:

- **read** changes nothing.
- **write** changes only the person's own things (their list, their recipes).
- **consequential** reaches other people or can't be undone (sharing, publishing, deleting someone's access). Agents prepare it; the person says yes: the CLI takes an optional `--why` and previews with `--dry-run`, MCP marks it destructive, WebMCP consequential, and the App Intent asks its question with `requestConfirmation`, or your `confirm` hook (section 4). Declare the question once with `confirm: "…"` (one line, at most 200 characters; left out, it is the `description`): the control, the A2UI and MCP Apps card, the App Intent's prompt, MCP's `_meta["ouro.bot/confirm"]` and WebMCP's carry those words, and `doors.json` beside the Windows and Android doors records them until those runtimes ask them. `label` and `description` read the same everywhere; `agent` is the one sentence that is for a model, and the MCP, WebMCP and CLI doors use it.
- **person-only** is what only the person may start (paying, ordering, turning on their microphone). Add `personOnly: { reason, how }`, one line each, said to the agent. `how` completes "Ask the person, who does it …": write a fragment such as `with Pay in Account`, not `Open Account and press Pay`. No agent door offers it; each answers with the typed refusal, in the shape of web's refused outcome: `state` `refused`, error code `person-only`, exit 2, and a message that gives the reason and how the person does it. Its `action` and `error.thing` name the action id; the CLI uses its command words instead (`refusal` and `renderActions` in `src/actions.mts`, checked in `test/actions.test.mts`). `defineAction` refuses a `how` that starts with a capital letter, since the refusal would read as two sentences run together.

Consequential and person-only can stop the agent: a person-only action always does, and a consequential one waits for the person's yes at the doors that ask. The CLI doesn't ask: it runs a consequential action on the agent's word, and its `--dry-run` shows who would see it. Keep both for a decision that is a person's, or one a platform won't let an agent make, and link each to the page that shows it: `source: "https://…"`, one link to a maintainer's decision, a platform's policy or the account owner's setting (core 1.16.0). `actions.json` and the in-turn tool card (`ax.approvalSource`) carry it, and so does a person-only action's entry in `commands.json`. The `action.gate-source` claim fails one without it. An action other people see that nobody asked to stop is a write that reaches others: `consent: "write", reaches: "others"` gives it web's effect `others`, so the CLI still takes `--why`, the call is logged with or without one, and no door asks the person first.

Two field options shape the doors a field reaches:

- `ask` (input only): the one-line question Siri asks when a required value is missing, such as `"What should I add to your shopping list?"`. It becomes the App Intent parameter's `requestValueDialog`.
- `protocolOnly: true` (an input, never a CLI argument): a field only programs send, such as an idempotency key or a server-side owner. MCP, WebMCP and the CLI carry it; the App Intent and Reins, which stand for the person, leave it out, and in the Swift input it is optional and `nil`. Use it to keep an existing MCP tool's inputs while the person's doors stay clean. A required protocol-only field (since core 0.10.0), such as a tool's required idempotency key, stays required on MCP, WebMCP and the CLI; your Swift handler supplies it when the person's door leaves it `nil`.

- **`multiline: true`** on an input string field (core 0.9.0): the value is long text, such as Markdown or a message. The App Intent's parameter takes `String.IntentInputOptions(multiline: true)`, so Shortcuts opens a multiline editor, and the description MCP, WebMCP and the CLI show ends "It may run over several lines." Not for a positional `arg`, an `entity` or a `protocolOnly` field. Declarations without it generate the same bytes as before.

- **`shownAs: "recipeTitle"`** on an input string field that is an id (core 0.9.0): the person never reads `rcp_lemon_orzo`, so name the optional sibling input string that holds their word for it. A confirm sheet shows that name in the id's row, with the id beside it (`raw`), and has no row for the name field. Declare the sibling beside the id (`recipeTitle: field.string({ ..., optional: true })`); the agent prepares both. MCP, the CLI and the App Intent see two ordinary inputs. If your tool shouldn't take a name, leave `shownAs` out and have your renderer pass a `label` resolver instead (see [the A2UI guide](a2ui.md)); the resolver looks the id up in your own data and wins over what the agent prepared.

Three more options carry what a real App Intent needs (core 0.6.1; none of them changes MCP, the CLI or web):

- **`entity: "MarkdownDocumentEntity"`** on an input string field: the App Intent's parameter is your App Entity, so Shortcuts shows its picker and phrases can name it. `Input`, MCP and the CLI keep a string, the entity's `id`. The type must be `public`, with `init(id: String)` and `id: String`.
- **`returned: true`** on one required output field (string, number, integer or boolean): the intent hands it to Shortcuts as its result (`ReturnsValue`), with the dialog. A failure still throws, since there is no value to hand on.
- **`opensApp: true`** on the action: the intent opens the app when it runs (`openAppWhenRun`).

- **`default`** on an input string, enum, number or boolean field (core 0.20.0): the value the field takes when the person or program leaves it out, typed as the field's own value. A string's default is a string, an enum's is one of its `values`, a number's is within its limits, so above an `exclusiveMinimum` (a whole number for an `integer`), and a boolean's is `true` or `false`. It applies to a positional `arg` too. Core writes it into the schemas: MCP and WebMCP put `"default"` on the property, and `commands.json` gives the CLI's arg or flag `"default"` as typed JSON (`"default": 50`, not `"50"`). An optional word shows it in the usage line, as `shop list show [<sort>=added] [<store>]`. Core doesn't fill the input in, so your handler applies the default; the App Intent and Reins don't carry it yet. `defineAction` refuses, with the fix: a default on a required field; a default of the wrong type; an enum default that isn't one of `values`; a number default below `min` or above `max`; a string default longer than `maxLength` or not matching `pattern`; a boolean default that `const` doesn't allow; and a default on an output, list, group, one-of, entity or protocol-only field, or on a list item or one-of option. Declarations without a default generate the same bytes as before. Checked by: test/actions.test.mts ("a default appears typed in commands.json, MCP and WebMCP, and only where it is declared"; "an optional word with a default shows it in the usage line, bracketed as [<name>=<default>]"; "a default on a required field is refused, with the fix"; "a default is refused where no value stands for left out: output, list, group, one-of, entity, protocol-only, a list item, a one-of option"; "a default must fit its field: its type, enum values, min and max, maxLength, pattern and const are checked, with the fix"; "a default that fits is accepted for each kind, a nullable one too"; "a default is typed as its field's value: an enum's is one of its values, a number's a number, and a list takes none").
- `arg: true` (an input string or enum, never a number, boolean, list, group or one-of): the field is a positional CLI word, not a flag, so `add_shopping_list_item`'s `name` is `shop list add <name>`. A word the person may leave out is `optional: true`, and usage brackets it: `shop list show [<sort>] [<store>]`. A positional can't be skipped, so required words come first, and a required word after an optional one is refused; optional words may follow each other. MCP and WebMCP keep the word in their input schema, optional and with an enum's values. Checked by: test/actions.test.mts ("an optional word is an args entry without required, after the required ones, and its usage is bracketed"; "a required word after an optional one is refused, naming both with the fix; optional words may follow each other"; "the fixture's optional words are optional on the CLI, MCP and WebMCP, and an enum word keeps its values"). Web's `defineCli` assigns an argument's word without checking it against the argument's `values`, which it uses only as a hint for unknown flags ([`registry/ouro/ax/command.ts`](https://github.com/ourostack/ouro-ui/blob/c35b6b0836149b8fbe734986e615a300de86ddd6/registry/ouro/ax/command.ts#L590-L595), as of ourostack/ouro-ui main at `c35b6b0`), so a handler checks an enum word itself.

Moving an existing MCP tool onto a declaration means keeping its exact inputs, so the agents that call it don't break. Core 0.10.0 carries what real tools take:

- **Hints.** `destructive: true` on a write that removes or overwrites the person's own things (deleting a list item, replacing a recipe's steps) sets MCP's `destructiveHint`; a consequential action is destructive already. `idempotent: true` on a write or consequential action that changes nothing more when called again with the same input sets MCP's `idempotentHint`, which a client (or your own retry logic) may use to retry it. Neither changes the consent class, the CLI's effect or WebMCP.
- **Constraints.** A string takes `maxLength` and `format` (`date-time`, `date`, `uri` or `email`); a number or integer takes `min` or `exclusiveMinimum`, and `max`; a boolean takes `const: true`, for a confirmation a program must send. An optional input field takes `nullable: true` when a program clears it by sending `null`. Enum values are lowercase words joined by `-`, `_`, `/` or `.`, so `image/jpeg` is fine; two values that make the same Swift case are refused.
- **More than a number.** `exclusiveMinimum: 0` in place of `min` is for a value that can come close to 0 and never be 0, such as a scale factor. MCP, WebMCP, the CLI's `commands.json` and the Windows and in-turn tool schemas carry it as `exclusiveMinimum`. The generated Swift refuses such a value from every door before your handler runs, with `OuroActionOutOfRange`, whose message Siri shows ("Quantity must be more than 0.") unless your `dialog` hook says something else. The Swift doesn't check `min` or `max`, and the generated Kotlin checks no limit, so your handler still does. On the CLI, web's kit enforces it from the first release whose `ax-command` flags take `exclusiveMinimum`. Checked by: test/actions.test.mts ("exclusiveMinimum: a number must be more than it, in every schema, and a declaration that can't hold is refused with the fix"; "the Swift refuses a value that isn't more than exclusiveMinimum: before the handler, and before a consequential intent asks") and apple/actions-check.
- **Structured fields.** `field.list({ of })`, `field.group({ fields })` and `field.oneOf({ options })` (with `nullable` for a `null` option) nest as deep as the tool's schema does. They are protocol-only (`protocolOnly: true`): MCP and WebMCP carry their JSON Schema, the CLI takes each as one JSON string that `fromCli` parses, and the App Intent, Reins and the Swift input leave them out. A one-of's options take different kinds of value (an enum counts as a string, an integer as a number), since JSON Schema's `oneOf` takes a value that matches exactly one. An output field can't be an enum; return a string and name its values. A list with no `of`, or a group with no `fields`, is free-form (core 0.17.0): any JSON array, or any JSON object, for a tool whose input takes one without a shape.
- **Open inputs** (core 0.17.0). `openInput: true` on an action keeps an existing MCP tool's input schema exactly: its input takes keys it doesn't name, and an input with nothing required has no `required` list. Without it the schema is closed, as a new action's should be. Use it only to move a tool that already serves an open schema; `compare-mcp` then passes against the server's `tools/list`.
- **Flags.** An input field whose kebab-case flag web's kit already takes (an existing `dryRun` input is `--dry-run`) keeps its name and takes `flag: "plan-only"`; `fromCli` renames it back.

`defineAction` also refuses an option it doesn't know, or one the field's kind doesn't take, and names the nearest: `action "share_shopping_list": confrim is not an option. Fix: did you mean confirm?` (core 1.18.3, checked in `test/actions.test.mts`).

`defineAction` throws, with the fix, on a declaration a surface can't carry: an input whose CLI flag is one of web's kit flags (`--json`, `--help`, `--why`, `--why-file`, `--dry-run`, `--agent`, `--quiet`) without its own `flag`, or named like the App Intent's members (`input`, `perform`); `arg: true` on anything but an input string or enum, or on a nullable one; a required `arg` after an optional one; or an id web reserves for the person (`share`, `unmute`, `camera`, `camera_on`, `answer`, `decline`, `admit`, `record`) without `consent: "person-only"`. It also throws for an action's or a field's `label` that isn't a well-formed name by [Ouro HX's accessible-name rule](../../standard/hx/accessible-names.md), such as one that holds no letter or number ("→") or holds a machine id, since every button, App Intent parameter and confirm row built from it speaks it.

The full example, one action per class, is core's [`test/fixtures/actions/shopping.actions.mts`](../../test/fixtures/actions/shopping.actions.mts), and what it generates is [`test/fixtures/actions/generated/`](../../test/fixtures/actions/generated/).

## 3. Generate, and commit what it writes

```sh
node tools/ouro-actions/ouro-actions.mts generate actions/shopping.actions.mts actions/generated
```

| File | What it is | Who uses it |
| --- | --- | --- |
| `actions.json` | The declarations | Reviewers |
| `commands.json` | `defineCommand` definitions without `run`, and the CLI's `personOnly` words | Your CLI: spread each into `defineCommand({ ...def, run })` |
| `mcp.json` | MCP `tools` and `refusals` | Your MCP server's `tools/list`; answer a call to a `refusals` name with that refusal |
| `webmcp.json` | WebMCP tool descriptors and `refusals` | `registerTool` on your pages, where WebMCP exists |
| `web.ts` | `componentAx`, `twins` (each action's CLI usage line, its optional words in brackets, with a default after the word's name), `controls` | `defineComponentAx`, `bindAx`, and the props on each control |
| `OuroActions.swift` | Inputs, outputs, handlers, App Intents, buttons, `OuroActions.refusal(for:)` | Your Apple app target |
| `OuroActionsReins.swift` | `ReinsInput` conformances and a `ReinsAction` per action | Your Reins nodes (needs `OuroReins`) |

Never edit a generated file: change the declaration and generate again.

## 4. Bind each platform to one handler

**Web.** Spread a control's props on the button that takes the action, so web's `expectAxRendered` finds it, and build the component's agent side from the generated entries:

```tsx
import { componentAx, controls, twins } from "@/actions/generated/web";
const shoppingListAx = defineComponentAx({ component: "ShoppingList", reads: [], actions: componentAx.actions });
const ui = bindAx(shoppingListAx, twins);   // into the X-ray inventory's `ui`
<Button {...controls["add-shopping-list-item"].props} onClick={add}>{controls["add-shopping-list-item"].label}</Button>
```

`componentAx.actions` lists every action of the set; pass the ones that component draws (`componentAx.actions.filter(...)`) when the set spans several components.

**CLI.** Build each command from `commands.json` with your own `run`, and add the `personOnly` words to `defineCli({ personOnly })`. Flags are kebab-case, as web's are (`canEdit` is `--can-edit`), and web hands `run()` the flags by those names, so pass the input through the generated `fromCli` first: `run: (input) => handlers.shareShoppingList(fromCli("share-shopping-list", input))`.

**MCP.** Serve your tools from `mcp.json`, and answer a call to a name in its `refusals` with that refusal. `mcp.json` is the one MCP door: don't also run web's `mcpTools()` over the commands, which would publish the same actions under other names (`list_add`) and descriptions, a second door that drifts.

**Apple.** Add both Swift files to the app target. `OuroActions.swift` needs iOS 17 and macOS 14; `OuroActionsReins.swift` needs ouro-ui-apple's `OuroReins`, which needs iOS 18 and macOS 15, so put it in the target that already links Reins. Set each handler once at launch; the intent, the button and Reins all call it:

```swift
AddShoppingListItemAction.perform = { input in
    let item = try await store.add(name: input.name, quantity: input.quantity, unit: input.unit)
    return AddShoppingListItemOutput(id: item.id)
}
// In a view:
AddShoppingListItemButton(AddShoppingListItemInput(name: "oat milk"))
// In a Reins node:
ReinsNode("list", encoding: state, actions: [.addShoppingListItem(), .placeGroceryOrder()])
```

Each agent door's App Intent provides a dialog, which is what Siri and Shortcuts say. Set `<Action>Action.dialog` to say the result in your words, or turn an error into words (rethrow it to let the system show it); unset, the intent says "Done." and a failure throws:

```swift
AddShoppingListItemAction.dialog = { input, result in
    _ = try result.get()
    return IntentDialog(stringLiteral: "Added \(input.name) to your shopping list.")
}
```

A consequential action's intent asks the person through `<Action>Action.confirm` (core 0.9.0), so a test can run it. Unset, the intent asks the declared `confirmation` through `requestConfirmation`. Set it to return and the intent confirms; throw and it cancels, and the handler never runs:

```swift
struct Declined: Error {}
ShareShoppingListAction.confirm = { input in if input.canEdit == true { throw Declined() } }   // in a test
```

Unset, the intent calls [`requestConfirmation(dialog:)`](https://developer.apple.com/documentation/appintents/appintent/requestconfirmation(conditions:actionname:dialog:)) on iOS 18 and macOS 15 (and watchOS 11, tvOS 18 and visionOS 2) and later. That call came with the iOS 18 SDKs ([Apple's App Intents updates, June 2024](https://developer.apple.com/documentation/updates/appintents)), so a consequential action's intent needs [Xcode 16](https://developer.apple.com/documentation/xcode-release-notes/xcode-16-release-notes) or later to build. On earlier systems the intent calls `requestConfirmation(result:)`, because there every form that asks in your words is deprecated as of Xcode 27.2. When your app's deployment target is iOS 18 and macOS 15 or later, Swift doesn't warn about that call, because it never runs there, so `OuroActions.swift` builds with no warning; with an earlier target you get one deprecation warning, on that call ([#214](https://github.com/ourostack/ouro-ui-core/issues/214)). `pnpm apple:check` builds the fixture both ways.

The generated button is the person's door. Its action and its accessibility action each call `<Action>Action.press(_:origin:)`, which runs the handler with the input alone, so every press makes the same call. It doesn't run the App Intent, so a consequential action's button doesn't ask the confirm question: the person's press is their yes, as on web, Windows and Android. Siri and Shortcuts run the intent, which still asks. A press that fails goes to `<Action>Action.failed`.

An action that runs before its handler is set throws `OuroActionNotBound`. Reins includes person-only actions, because Reins stands in for the person's finger in tests; no production agent door does.

### How a press arrived

A call comes in by the person's door or an agent's (`CALL_DOORS`), and a press at the person's door also says how it arrived: `pointer`, `keyboard` or `assistive-technology` (`PRESS_ORIGINS`). The handler never gets the origin. The call's record does, so an audit entry or a work event can say how each action started. `actionCallProblems(call)` checks a record and names the fix for each broken rule.

An origin is a hint, not proof that a person acted. A program can move the pointer, send keystrokes or drive the accessibility API, so never decide who acted, or what they may do, from an origin ([decision](../decisions/2026-12-13-press-origin.md)).

- **Apple.** Set `OuroActions.called` to keep the record. It gets each call after the handler returns or throws, with the error. On macOS a key press records `keyboard`; on other Apple platforms a hardware keyboard's press records `pointer`, because SwiftUI's Button action doesn't say what pressed it. The App Intent records the agent's door whoever runs it (Siri, Shortcuts or a widget's button), and Reins calls the handler without a record.

  ```swift
  OuroActions.called = { call, error in
      audit.record(action: call.action, origin: call.origin?.rawValue, failed: error != nil)
  }
  ```

- **Composed UI.** Pass the origin to `personPress(button, confirmed, data, origin)` when your renderer knows it. A consequential action takes two presses, and its origin is the confirming one's: the press on the confirm sheet's button, not the press that opened the sheet. A2UI's `actionMessage({ ..., origin })` sends it as `metadata.bot_ouroboros_action.origin`.
- **Rust.** Set `WorkEventContext::origin` for a person's press, and `work_event_of` puts it on the work event. `check_work_event` refuses an unknown origin, and an origin on an agent's event.
- **Web, Windows and Android** fill in their own press paths: [ourostack/ouro-ui#6188](https://github.com/ourostack/ouro-ui/issues/6188), [ourostack/ouro-ui-windows#96](https://github.com/ourostack/ouro-ui-windows/issues/96) and [ourostack/ouro-ui-android#103](https://github.com/ourostack/ouro-ui-android/issues/103).

Checked by: test/actions.test.mts ("the press origins and the call doors are core's names, in order, and frozen"; "the Rust work event's press origins are the action model's, in order"; "a call's record: a person's press has an origin, an agent's call has none, and each broken rule names its fix"; "Swift: a press by any origin runs one handler with the same input; only the call's record has the door and origin"), `pnpm apple:check` ("generated Swift: a pointer, the keyboard and assistive technology press one action into one identical call"), test/composed.test.mts ("a press may say how it arrived; every origin sends the same action and input, and an unknown origin is refused"), test/a2ui.test.mts ("a pressed button's action message says how the press arrived, and every origin sends the same action and input") and rust/ouro-ax/tests/work_event.rs (`a_persons_press_carries_its_origin_and_every_origin_makes_the_same_event`, `origin_validation_names_the_problem_and_its_fix`).

## 5. Check in CI

```sh
node tools/ouro-actions/ouro-actions.mts check actions/shopping.actions.mts actions/generated
node tools/ouro-actions/ouro-actions.mts compare-mcp actions/shopping.actions.mts tools-list.json
```

`check` fails, exit 1, naming each file that differs, is missing or wasn't generated, at its first differing line. It sets aside the generator's version stamp (`ouro-actions 1.14.10`), so a folder an older release generated passes until a release changes what `generate` writes; then `check` names the first line that changed, and running `generate` fixes it. The Windows, Android and in-turn tools checks work the same way (`driftOf` in `src/actions.mts`; checked by the tests named for ouro-ui-core#123 in `test/actions.test.mts`, `test/actions-windows.test.mts`, `test/actions-android.test.mts` and `test/actions-tools.test.mts`). `compare-mcp` takes your running server's `tools/list` result (add `--undeclared <names.json>`, a JSON array of tool names, while you move a server tool by tool) and fails on a declared tool that is missing or has another description, input schema or annotations, a person-only action listed as a tool, or a tool nobody declared and the undeclared list doesn't name. The list can only shrink: a name on it that is now declared, or no longer served, fails too. Run it while your MCP server is still hand-written, so drift shows before you move it onto `mcp.json`. Exit 2 is a usage error.

Add `--report` to `check` to prove the action claims (`actions.claims.json`, vendored beside the generator) on the committed projections, and upload the report as a CI artifact whose name contains `xray`, beside any Ouro AX X-ray report:

```sh
node tools/ouro-actions/ouro-actions.mts check actions/shopping.actions.mts actions/generated --report xray/actions/report.json --app "Spoonjoy" --commit "$GITHUB_SHA"
```

The report has the X-ray's shape (`summary.must`, `summary.mustHolding`, each claim with its problems), so the [adoption ledger](https://ui.ouroboros.bot/adoption/) counts its `must` claims. Each claim is proved from what the files say: projections equal to their declaration, every person-only action refused on every agent door and offered on none, and every consequential action marked so on MCP, WebMCP and the CLI and confirmed in its App Intent. `--claims` reads the claim set from another path, `--app` names the app (the set's `tool` otherwise). A drifted folder still exits 1, after the report is written.

## In-turn tools, for an agent harness

A harness that hands its model function tools inside a turn takes them, and their Ouro AX cards, from the same declaration ([decision](../decisions/2026-11-22-in-turn-tools.md)). Vendor `ouro-actions-tools.mts` beside `ouro-actions.mts`, give each action an agent may call its card's `when` line and any `errors`, and generate:

```ts
export const addShoppingListItem = defineAction({
  // ...as in section 2
  when: "Pick this to put one new thing the person asked for on their list; to take one off, use remove_shopping_list_item.",
  errors: [{ code: "name-too-long", means: "The item's name is over 200 characters.", fix: "Send the item's name alone, and put any detail in quantity and unit." }],
});
export const tools = { group: "turn-shopping" }; // the cards' Ouro AX group; the set's name when left out
```

```sh
node tools/ouro-actions/ouro-actions-tools.mts generate actions/shopping.actions.mts actions/generated-tools
node tools/ouro-actions/ouro-actions-tools.mts check actions/shopping.actions.mts actions/generated-tools
```

`tools.json` holds `tools`, one `{ type: "function", function: { name, description, parameters }, ax }` per action an agent may call, where `ax` is the census's `DoorCard` (`tool:<id>`, the group, `when`, `effect`, `errors`, `destructive`, `idempotent` and a consequential action's `confirm`); `errors`, the cards every tool shares; and `refusals`, which the harness answers when a model calls a person-only action by name. Generate fails on an agent door without `when`. Bind each tool's handler by `function.name`, and leave the schema and card as they are. See [the fixture's output](../../test/fixtures/actions/generated-tools/tools.json).

## What Spoonjoy changes to adopt it

1. Vendor `ouro-actions.mts` from the release, by hash.
2. Declare its MCP tools as actions, keeping their names as ids, and pick each one's consent class. Nested inputs use `field.list`, `field.group` and `field.oneOf` as described above; ordering and paying, if Spoonjoy grows them, are person-only.
3. Generate into a committed folder; add `check`, and `compare-mcp` against the server's `tools/list`, to CI.
4. Fix what `compare-mcp` finds, then serve the MCP tools from `mcp.json`.
5. Web: put the generated props and `componentAx` on the shopping list's controls.
6. Apple: add the two Swift files, set the handlers at launch, swap the list's buttons for the generated ones, and build its Reins nodes from the generated `ReinsAction`s.
7. Report back what was hard to Ouro UI, as web's give-back rule asks ([ourostack/ouro-ui#999](https://github.com/ourostack/ouro-ui/pull/999)).
