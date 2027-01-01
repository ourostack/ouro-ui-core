<!-- ourostack:brand:start -->
<p align="center">
  <a href="https://github.com/ourostack"><img src="https://raw.githubusercontent.com/ourostack/.github/main/brand/headers/ouro-ui-core.webp" alt="Ouro beside a table of paint jars in the Ouro palette, colour ribbons flowing to a phone, a laptop and a tablet" width="100%"></a>
</p>
<!-- ourostack:brand:end -->

# Ouro UI core

**One set of tokens, every platform: the shared heart of Ouro HX (for people) and Ouro AX (for agents).** Change a colour once and watch it turn up everywhere, down to the last byte.

[ui.ouroboros.bot](https://ui.ouroboros.bot/) · [Releases](https://github.com/ourostack/ouro-ui-core/releases) · [Ouro UI for web](https://github.com/ourostack/ouro-ui) · [Ouro UI for Apple](https://github.com/ourostack/ouro-ui-apple) · [More from Ouro](https://github.com/ourostack)

```sh
pnpm install && pnpm tokens   # writes dist/ for web and Apple
```

Core holds what is true on every platform. Today that is three things: Ouro HX's colours, radii and motion, written once as [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) JSON and generated into each platform's own language; what HX's components promise a person, as claims; and Ouro AX for Apple's claims. Each platform repository pins a core release by tag and builds from it. The HX design language, web's AX claims standard and the [ui.ouroboros.bot](https://ui.ouroboros.bot/) site move here in later steps.

| Platform | Where it lives | What core gives it |
|---|---|---|
| Ouro HX for web | [ourostack/ouro-ui](https://github.com/ourostack/ouro-ui) | `dist/web/*.css` |
| Ouro HX for Apple | [ourostack/ouro-ui-apple](https://github.com/ourostack/ouro-ui-apple) | `dist/apple/OuroTokens.swift` |
| Ouro HX for Android | [ourostack/ouro-ui-android](https://github.com/ourostack/ouro-ui-android) | `dist/android/OuroTokens.kt`, `dist/actions/ouro-actions-android.mts` |
| Ouro HX for Windows | [ourostack/ouro-ui-windows](https://github.com/ourostack/ouro-ui-windows) | `dist/windows/OuroTokens.cs`, `dist/windows/OuroTokens.xaml` |

## What's inside

```
tokens/ouro.tokens.json           the base set: Pearl's colours and what every component needs
tokens/themes/<name>.tokens.json  each theme's changes: pearl, abyss, brass, chart, cookbook, coral
templates/web/                    web's stylesheets with a placeholder where each value goes
scripts/build.mts                 pnpm tokens: writes dist/
scripts/parity.mts                pnpm tokens:parity: dist/web/ against web's files, byte for byte
rust/ouro-ax/                     Rust AX library: command catalog, dispatch, help, wait and outcomes
standard/hx/components.md         Ouro HX: what Button, Badge, Card, Item, Empty, Alert, Sheet, Toast, TextField, Avatar, PageHeader, Skeleton, Spinner, Progress, Separator, DescriptionList, SegmentedControl, Checkbox and SyncStatus promise, on every platform
standard/hx/banner-layout.md      Ouro HX: a banner puts its one action beside its text when it fits
standard/hx/fills.md              Ouro HX: how a row or bar in the app's own colour is drawn
standard/hx/surface-craft.md      Ouro HX: a status surface fits its content, in one quiet band
standard/hx/motion-craft.md       Ouro HX's motion and craft rules, tokens and check coverage
standard/hx/updates.md            Ouro HX's rules for showing an app's update: its own window, never a Sheet, bar or modal
standard/hx/opens-when-asked.md    Ouro HX: nothing opens over somebody's screen unless they did something to open it, and it stays until they close it
standard/hx/fewest-taps.md        Ouro HX: an app's main job takes as few taps as it can, with no screen people only tap through
standard/hx/other-people.md       Ouro HX: who is there now and who did what, in words the other person would use too
templates/skills/                 reusable Ouro builder skills for motion review and UI stress testing
standard/hx/components.claims.json  the same claims as data, published as dist/hx/components.claims.json
standard/hx/behaviour.md          Ouro HX: the behaviour cases each kit replays on its Button, Switch, Select, Dialog and Sheet, with inputs from a pointer, the keyboard and assistive technology
src/replay.mts                    the comparison of what a kit observes as it replays a case with what the case says, with its cases in standard/hx/replay.cases.json
standard/hx/turn.md               Ouro HX: the preview rule for a ring that turns to a stop, with its cases in standard/hx/turn.cases.json
standard/hx/reader-place.md       Ouro HX: keeping a reader's place across layouts, with shared cases
src/turn.mts                      the import-free Turn rule
standard/hx/press.md              press scale, arrival, release and reduced motion, with press.cases.json
standard/hx/spring.md             spring positions, velocities and rest, with spring.cases.json
standard/hx/haptics.md            named feedback moments and when there is none, with haptics.cases.json
standard/hx/gestures.md           axis ownership and completing or returning on release, with gestures.cases.json
src/{press,spring,haptics,gestures}.mts  those four import-free rules
standard/hx/action-reports.md     Ouro HX: one report of what somebody did, whether it worked and how long it took, with action-reports.cases.json
src/action-reports.mts            the import-free rule for that report
standard/hx/look.md               Ouro HX: an app's look is chosen once, in one file every platform's theme is made from
src/look.mts                      makes them, and checks that each platform's pictures show the look
standard/hx/ideas.md              Ouro HX: "Got an idea?", the board every app can put in, with its words and cases in standard/hx/ideas.cases.json
src/ideas.mts                     the import-free idea board rule
standard/hx/accessible-names.md   Ouro HX: a name a screen reader speaks is one line, has a letter or number, includes the words shown and holds no machine id
src/accessible-name.mts           that rule as code, with its cases in standard/hx/accessible-names.cases.json; pnpm hx:names copies it where it can't be imported
standard/hx/same-tree.md          Ouro HX: in every theme, light and dark, and with increased contrast, each case reads the same accessibility tree
src/same-tree.mts                 the comparison of those trees as code, with its cases in standard/hx/same-tree.cases.json
standard/hx/same-screen.md        Ouro HX: a native screen reads as its web version, by role, name, states, value, focus order, reading order and box
standard/hx/journeys/             the journeys every kit runs, such as list.journey.json, and web's readings of them
src/same-screen.mts               the comparison of a native reading with web's, and its command, with its cases in standard/hx/same-screen.cases.json
src/app-host.mts                  the preview messages between an app's shared behaviour and its host
standard/hx/app-host.md           Ouro HX: what an app's host does, with its cases in standard/hx/app-host.cases.json
standard/ax/surfaces/apple.md     Ouro AX for Apple: the App Intents surfaces and their claims
standard/ax/surfaces/apple.claims.json  the same claims as data, published as dist/ax/apple.claims.json
src/actions.mts                   the one action model: declare an action once, generate its CLI, MCP, WebMCP, web, App Intent, button and Reins
standard/ax/actions.md            Ouro AX: what an action promises
standard/ax/actions.claims.json   the same claims as data, published as dist/ax/actions.claims.json
src/composed.mts                  Ouro's composed UI: the components, the consent rules, the tree every renderer draws and its validator
src/a2ui.mts                      the A2UI adapter: the A2UI catalog, validator and resolver into the composed tree
src/mcp-app.mts                   the MCP Apps adapter: the ui:// resource, the tool link and a result carrying the tree
src/screen.mts                    the parts of an app's own screens, and which of their events count (a preview)
standard/hx/composed/screens/     the screen cases every kit that draws an app's own screens must pass
standard/hx/a2ui/                 Ouro HX's A2UI catalog and the conformance cases every renderer must pass
src/fluid.mts                     Ouro Fluid: a surface's behaviour as data, lowered to the composed tree ahead of time or live
standard/hx/fluid/                Ouro Fluid's program schema and the conformance cases every kit that runs it must pass
standard/feel/feel.md             Ouro Feel's spec: the scenarios, launch stages, measures, seed and report every driver shares
standard/feel/feel.spec.json      the same spec as data, published as dist/feel/feel.spec.json
docs/ci-resources.md              the free CI and build resources Ouro can use, and how to switch each on
docs/decisions/                   decision records, with their history from ouro-ui; new ones go here, each with a "Prior art" section
```

`pnpm tokens` writes:

- `dist/web/ouro-theme.css` and `dist/web/ouro-base.css`: what `shadcn add` installs from web's registry.
- `dist/web/plain/` and `dist/web/themes/<name>.css`: the plain stylesheets ui.ouroboros.bot serves for pages without Tailwind.
- `dist/apple/OuroTokens.swift`: SwiftUI with no dependencies. `OuroTokens.theme(.pearl).colors(scheme).primary` is a `Color`, `OuroTokens.Duration.fast` is a `Double` in seconds, and `OuroTokens.Spring.animation` is the spring. A theme's own tokens, the ones no other theme defines (Cookbook's `sj-*` colours, fonts, lengths, shadows and text roles), are in `OuroTokens.theme(.cookbook).extras`: `extras.color(.sjBrass, scheme)`, `extras.type[.sjTypeEyebrow]`. A token marked `"web": false` reaches Apple only, so web's files stay byte-identical.
- `dist/android/OuroTokens.kt`: Jetpack Compose, needing only `androidx.compose.ui` and `androidx.compose.animation.core`. `OuroTokens.theme(OuroThemeName.Pearl).colors(dark).primary` is a `Color`, `OuroTokens.Duration.fast` is milliseconds, and `OuroTokens.Spring` gives Compose's `dampingRatio` and `stiffness` for the same spring. Every colour equals Apple's to within one 8-bit step (`test/android.test.mts`). Theme extras (Cookbook's `sj-*`) are Apple-only for now.
- `dist/windows/OuroTokens.cs` and `dist/windows/OuroTokens.xaml`: WinUI 3. `OuroTokens.Theme(OuroThemeName.Pearl).Colors(dark).Primary` is a `Windows.UI.Color`, `OuroTokens.Duration.Fast` is milliseconds, and `OuroTokens.Spring` gives Composition's `DampingRatio` and `Period`. The XAML is the default theme as a `ResourceDictionary`: `Ouro<Name>Color` and `Ouro<Name>Brush` in Light and Dark, `OuroRadius`, and a HighContrast dictionary that hands every brush to the system's contrast colours. WinUI's `Color` has no Display P3, so a colour outside sRGB is clipped and says so. Every colour equals Apple's to within one 8-bit step (`test/windows.test.mts`). Theme extras are Apple-only for now.
- `dist/ax/apple.claims.json`: Ouro AX for Apple's claim set, byte for byte, for `ouro-ax-xray` in ouro-ui-apple.
- `dist/hx/components.claims.json`: Ouro HX's component claims, byte for byte, which each platform's tests prove.
- `dist/hx/ouro-replay.mts` and `dist/hx/replay.cases.json`: Ouro HX's comparison of what a kit observes as it replays a spec's behaviour cases with what each case says, byte for byte from `src/replay.mts`, and the cases every kit's copy of it passes ([the behaviour cases](standard/hx/behaviour.md)).
- `dist/hx/ouro-turn.mts` and `dist/hx/turn.cases.json`: the preview ring-and-turn rule and its cases ([the rule](standard/hx/turn.md)).
- `dist/hx/ouro-press.mts`, `dist/hx/ouro-spring.mts`, `dist/hx/ouro-haptics.mts` and `dist/hx/ouro-gestures.mts`, each with its `<piece>.cases.json`: import-free rules and shared cases for [press feedback](standard/hx/press.md), [spring settling](standard/hx/spring.md), [haptics](standard/hx/haptics.md) and [gestures](standard/hx/gestures.md). The build checks every case; each kit replays them against its own code.
- `dist/hx/ouro-action-reports.mts` and `dist/hx/action-reports.cases.json`: the report of what somebody did, whether it worked and how long it took, and its cases ([the rule](standard/hx/action-reports.md)).
- `dist/hx/reader-place.cases.json`: the shared reader-place cases ([the rule](standard/hx/reader-place.md)).
- `dist/hx/ouro-look.mts`: writes web's CSS, Android's Kotlin and Apple's Swift from an app's one look, and checks that each platform's pictures show it ([how](standard/hx/look.md)).
- `dist/hx/ouro-ideas.mts` and `dist/hx/ideas.cases.json`: the idea board's rule, words and cases ([the page](standard/hx/ideas.md)).
- `dist/hx/ouro-accessible-name.mts` and `dist/hx/accessible-names.cases.json`: Ouro HX's accessible-name rule, byte for byte from `src/accessible-name.mts`, and the cases every kit's copy of it passes ([the rule](standard/hx/accessible-names.md)).
- `dist/hx/ouro-same-tree.mts` and `dist/hx/same-tree.cases.json`: Ouro HX's comparison of a case's accessibility trees across themes, light and dark, and increased contrast, byte for byte from `src/same-tree.mts`, and the cases every kit's copy of it passes ([the rule](standard/hx/same-tree.md)).
- `dist/hx/ouro-same-screen.mts`, `dist/hx/same-screen.cases.json` and `dist/hx/journeys/`: Ouro HX's comparison of a native screen's reading with web's and the command that runs it, byte for byte from `src/same-screen.mts`, the cases every kit's copy of it passes, and the journeys every kit runs ([the rule](standard/hx/same-screen.md)).
- `dist/hx/ouro-app-host.mts` and `dist/hx/app-host.cases.json`: the preview app-host protocol and its cases, including lossless signed 64-bit timestamps. JavaScript hosts use its `packAppHost` and `unpackAppHostReply` for wire messages, which keep bytes beside the JSON. It imports `dist/composed/ouro-screen.mts`, which checks the screens and the events ([the rules](standard/hx/app-host.md), [decision](docs/decisions/2026-12-29-app-host.md)).
- `dist/actions/ouro-actions.mts`: the one action model's generator, byte for byte from `src/actions.mts`, which apps vendor and run with Node; [the adopter guide](docs/guides/actions.md) says how.
- `dist/actions/ouro-actions-tools.mts`: the in-turn tools projection, vendored beside it: `tools.json`, the function tools an agent harness hands its model, each with its Ouro AX card ([the adopter guide](docs/guides/actions.md#in-turn-tools-for-an-agent-harness)).
- `dist/ax/actions.claims.json`: Ouro AX's action claims, byte for byte.
- `dist/composed/ouro-chat-approval.mts`: the chat adapter for approval cards. A consequential action's card, from its catalog entry and the prepared input, drawn for Telegram, Teams or plain text, with the reply read back into the person's press ([the adopter guide](docs/guides/a2ui.md#approval-cards-in-a-chat)).
- `dist/composed/ouro-chat-choice.mts`: the chat adapter for choice cards. A card of 1 to 5 options from fields a harness checked, such as an Ouroboros letter, drawn for Telegram, Teams or plain text, with a reader that takes back only the answer of the person it went to ([the adopter guide](docs/guides/a2ui.md#choice-cards-in-a-chat)).
- `dist/composed/ouro-fluid.mts`: Ouro Fluid. A surface's state, views and events as data, which core checks against the app's catalog and lowers to the composed tree when the app builds or live, keeping the person's place across a peek, a patch and a relaunch; `dist/hx/fluid/` holds its program schema and conformance cases ([the adopter guide](docs/guides/fluid.md)).
- `dist/composed/ouro-screen.mts` and `dist/hx/screens.cases.json`: the parts of an app's own screens, the check on a screen's tree and on each event from it, and the cases every kit's copy passes. A preview: it can change without notice ([the adopter guide](docs/guides/a2ui.md#your-apps-own-screens), [the decision](docs/decisions/2026-12-29-screen-components.md)).
- `dist/composed/ouro-composed.mts`, `dist/composed/ouro-mcp-app.mts`, `dist/a2ui/ouro-a2ui.mts` and `dist/a2ui/ouro-a2ui-catalog.mts`: Ouro's composed UI, its MCP Apps and A2UI adapters, and the catalog generator, which apps vendor beside `ouro-actions.mts`; `dist/hx/a2ui/catalog.json` is HX's A2UI catalog. [The adopter guide](docs/guides/a2ui.md) says how.
- `dist/hx/appearance.case.json`: the shared card, heading and badge screen, as an A2UI stream and its resolved tree, for every kit's rendering checks ([the sizes, fills and native shape conventions](standard/hx/composed-appearance.md)).
- `dist/feel/feel.spec.json`: Ouro Feel's spec, byte for byte, which every Feel driver (web now, Apple and Windows later) reports under.
- `dist/swatches.html`: every theme's colours in light and dark, to look at.

## What the components promise

[`standard/hx/components.md`](standard/hx/components.md) holds fourteen claims for Ouro HX's components on every platform: 44-point targets, a keyboard that does whatever a pointer does, a tab order each spec case fixes, focus that goes back to what opened a popup, no animated movement under Reduce Motion, names a screen reader speaks, names that are well formed (one line, with a letter or number, including the words shown, and no machine id), text that wraps at the largest sizes, 4.5:1 contrast (7:1 with increased contrast), announcements by urgency, toasts with an action that wait, a close control a screen reader can reach, content that holds still when controls show over it, and the same accessibility tree in every theme, in light and dark and with increased contrast. Each names the tests that prove it on each platform that does.

The specs of Button, Switch, Select, Dialog and Sheet also hold behaviour cases ([`standard/hx/behaviour.md`](standard/hx/behaviour.md)): a start, inputs from a pointer, the keyboard or assistive technology, and what must follow each, in what an agent reads, what the app hears, where focus lands and what is announced. Each kit replays them on its own components and prints a line per case for the cross-kit grid; the page links each kit's issue.

## Ouro AX for Apple

On Apple platforms the agent is Siri and the interface is App Intents. [`standard/ax/surfaces/apple.md`](standard/ax/surfaces/apple.md) says what an app's intents, entities, onscreen annotations and app skills should do for Siri: thirty checkable claims, each citing the Apple page it comes from and naming the lane that proves it (the bundle's App Intents metadata, AppIntentsTesting, the skills linter, SiriEvaluations, or a person on a device). The X-ray that checks them, `ouro-ax-xray`, lives in [ourostack/ouro-ui-apple](https://github.com/ourostack/ouro-ui-apple). Why, and what we found on the way: [the decision record](docs/decisions/2026-11-03-ouro-ax-for-apple.md).

## Build it

```sh
pnpm install
pnpm tokens            # write dist/
pnpm tokens:parity     # dist/web/ must equal web's files at parity.json's webTag, byte for byte
pnpm test              # tokens resolve; CSS text and DTCG values agree; parity catches one changed byte
pnpm apple:check       # macOS: Swift 6 type-check of OuroTokens.swift, then named tokens resolve
```

To change a token, edit `tokens/`, run `pnpm tokens`, and look at `dist/swatches.html`. Never edit `dist/`.

### Rust AX core

[`rust/ouro-ax`](rust/ouro-ax/README.md) is a Rust library for the AX CLI catalog, dispatch, help, exit codes, problems, outcomes and waits. Its conformance cases track the upstream TypeScript [`ax-command`](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/ax/ax-command.test.mts), [`exit-codes`](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/ax/exit-codes.test.mts), [`problem`](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/ax/problem.test.mts), [`outcome`](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/ax/outcome.test.mts) and [`JSON output`](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/ax/output.test.mts) tests. `cargo test` launches a small CLI as a separate process to verify its help, exit-code, JSON read, error and outcome contracts ([black-box tests](rust/ouro-ax/tests/black_box.rs)).

[`parity.json`](rust/ouro-ax/parity.json) pins the upstream AX X-ray source revision and the exact X-ray claim IDs the Rust black-box tests exercise. CI also runs the upstream TypeScript X-ray against the fixture executable, passing the fixture's actual registration inventory and requiring `--conformance` ([runner](rust/ouro-ax/scripts/upstream-xray.mjs), [inventory](rust/ouro-ax/tests/fixtures/ax-cli-inventory.json)). This verifies the fixture, not an adopter's CLI. On every run, CI checks [`Cargo.lock`](rust/ouro-ax/Cargo.lock) against the [RustSec advisory database](https://rustsec.org/advisories/) and fails on any advisory that matches a locked crate ([workflow](.github/workflows/ci.yml)).

```sh
cargo test --manifest-path rust/ouro-ax/Cargo.toml --features conformance-fixture --locked
node rust/ouro-ax/scripts/upstream-xray.mjs
cargo audit --file rust/ouro-ax/Cargo.lock --no-yanked --deny warnings
```

The fixture's inventory and state are isolated. Its guard verifies the fixture executable, inventory, read response, planned outcome, and rejection of an unknown target before the X-ray runs ([guard](rust/ouro-ax/scripts/verify-fixture.mjs)); the X-ray uses a loopback-only sample. The crate remains a library, not a complete adopter CLI.

### Why byte for byte

Every web app that loads these stylesheets looks the way their bytes say. `tokens:parity` downloads web's files at the tag that `parity.json` pins and compares raw bytes, never parsed CSS, so a reordered declaration or a lost comment fails too. When the file host stays down it asks GitHub's API for the file, and a file it can't get from either fails as not compared. While web still owns its copies, a token change lands in web first; then core bumps `webTag` and matches it. Once web builds from core, the direction flips.

## Pinning a core release

A platform repository takes core's outputs from a GitHub release, never from `main`:

1. Download the assets of a release tag, such as `v0.1.0`, from `https://github.com/ourostack/ouro-ui-core/releases`. `dist-manifest.json` lists every file in `dist/` with its SHA-256.
   From v0.21.0 on, [the release workflow](.github/workflows/release.yml) gives each file it attaches a GitHub build attestation, so you can check that a file was built from its tag: `gh attestation verify ouro-theme.css --repo ourostack/ouro-ui-core`.
   The `-dist.zip` asset holds all of `dist/`, including the standard's pages in `standard/`.
2. Copy the files you use into your repository.
3. Record them in `core-provenance.json` at your repository's root:

   ```json
   {
     "coreTag": "v0.1.0",
     "files": {
       "Sources/OuroHX/OuroTokens.swift": "<sha256 of the file as core released it>"
     }
   }
   ```

   `coreTag` is the core release you pinned. `files` maps each path in your repository to the SHA-256 of that file in `dist-manifest.json`.
4. In CI, hash each listed file and fail when a hash differs. A hand edit to a generated file then fails CI, and a token change arrives only as a bump PR that moves `coreTag`.

## Prior art

We looked around before building this ([the full record](docs/decisions/2026-11-03-token-pipeline.md#prior-art)):

- **Adopt** [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/) as the token format, and [Terrazzo](https://terrazzo.app/docs/)'s parser to validate tokens and resolve aliases and modes. Terrazzo reads DTCG 2025.10's colour objects, while Style Dictionary [says](https://styledictionary.com/info/dtcg/) its 2025.10 support is still a work in progress.
- **Borrow** Terrazzo's `$extensions.mode` convention for light and dark, and Skyscanner [Backpack](https://github.com/Skyscanner/backpack-foundations)'s layering: one base set, with each theme setting only what it changes.
- **Ignore for now** Style Dictionary's Swift formats, which emit UIKit types, and [Terrazzo's Swift plugin](https://terrazzo.app/docs/integrations/swift/), which emits an asset catalog. Our SwiftUI file is a small custom formatter, `src/apple.mts`.

## License

MIT, © 2026 Ari Mendelow. See [LICENSE](LICENSE).
