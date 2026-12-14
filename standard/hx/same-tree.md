# Ouro HX: a theme never changes the tree

A theme changes how a component looks, never what it is. In every theme, in light and in dark, and with increased contrast, each spec case reads the same accessibility tree: the same roles, names, states, actions and focus order, node for node. People who use a screen reader, voice control or a switch find a control by what it is and what it's called, and so do agents, so a person who picks a dark theme at night or turns on increased contrast must meet the same controls, named the same, in the same order. This page is the rule every Ouro UI kit checks its components against. Its claim is `theme.same-tree` in [`components.claims.json`](components.claims.json).

## The rule

A kit reads the tree of each spec case (each entry of a component spec's `cases`) under every setting below, the way its platform's assistive technology reads it, and every reading is the same tree. Each node of a reading has:

- `role`: what the node is, such as a button, a heading or a checkbox, in the kit's own words for it;
- `name`: its accessible name, compared exactly;
- `states`: what it reports about itself, such as checked, disabled, expanded, selected or a value, compared as a set;
- `actions`: what a person or an agent can do to it, such as press, toggle, increment or dismiss, compared in order, since a screen reader lists a node's actions in order;
- `focus`: its place in the focus order, from 1, when keyboard focus can reach it;
- `children`: the nodes inside it, in order.

A theme, a colour scheme and a contrast setting may change everything else: colours, borders and corners, shadows, fonts and motion.

## The settings

The settings, in order, are `SAME_TREE_SETTINGS` in [`src/same-tree.mts`](../../src/same-tree.mts). Every theme in light and in dark:

`pearl-light`, `pearl-dark`, `abyss-light`, `abyss-dark`, `brass-light`, `brass-dark`, `chart-light`, `chart-dark`, `cookbook-light`, `cookbook-dark`, `coral-light`, `coral-dark`

and then Pearl in light and in dark with increased contrast on: `pearl-light-contrast`, `pearl-dark-contrast`.

Increased contrast is each platform's own setting:

- Web: `prefers-contrast: more` and `forced-colors: active`, which Playwright sets with [`page.emulateMedia`](https://playwright.dev/docs/api/class-page#page-emulate-media)'s `contrast` and `forcedColors`.
- Apple: Increase Contrast, which a SwiftUI view reads as [`colorSchemeContrast`](https://developer.apple.com/documentation/swiftui/environmentvalues/colorschemecontrast).
- Windows: a [contrast theme](https://learn.microsoft.com/windows/apps/design/accessibility/high-contrast-themes), with the app in light or in dark.
- Android: Contrast at Medium or High, Android 14 and later, which ouro-ui-android's `systemIncreasedContrast()` reads.

Increased contrast is read with Pearl alone because core's tokens have light and dark values and no contrast values (`src/apple.mts`, `src/android.mts` and `src/windows.mts` say so at their top), so a kit raises every theme's colours for contrast with the same code, and Pearl runs that code. A kit may read more settings, such as every theme with increased contrast, and every reading it gives is compared.

## How trees are compared

- Pearl in light, the first setting, is the base: every other reading is compared with its reading.
- Two trees are compared node by node at the same place, depth first: the first top node with the first, its first child with the first child, and so on. A node at a place only one tree has is a `node` difference. A node hidden before others moves them up a place, so each field that then differs is a difference too.
- A node's fields are compared in this order: `role`, `name`, `states`, `actions`, `focus`, and then its children. No `states`, `actions` or `children` is the same as an empty list, and no `focus` means focus can't reach the node.
- A setting in the list with no reading is a `reading` difference. Without Pearl in light's reading nothing else is compared.
- Differences come setting by setting, in the list's order and then any other settings in alphabetical order. Each has a `path`: each node's index among its siblings from the top, counted from 0, so `[0, 2]` is the first top node's third child.

## The cases

[`same-tree.cases.json`](same-tree.cases.json) is the comparison's test vector. `settings` is the list above, and each case has a `tree`, the `changes` some settings read instead, the settings `missing` a reading, the `differences` the comparison gives, in order, and `why`. A case's readings are its `tree` under every setting in `settings`, except that a `missing` setting has no reading and a setting in `changes` reads its change; a setting in `changes` that isn't in `settings` is one more reading. Every kit's copy of the comparison passes every case. It is published as `dist/hx/same-tree.cases.json`, and its `version` changes when a case does.

## Where core checks it

[`src/same-tree.mts`](../../src/same-tree.mts) is the comparison: `treeDifferences(readings)` gives the differences above, `sameTreeProblems(readings)` says them as sentences with their fix, and `caseReadings(c)` builds a case's readings. It imports nothing, and ships as `dist/hx/ouro-same-tree.mts`.

Core also checks that what it ships for a theme changes only how a component looks:

- Web: a theme is a stylesheet, and a stylesheet can change what assistive technology reads. A node CSS hides gives the empty string ([accname 1.2, step 2A](https://www.w3.org/TR/accname-1.2/#comp_hidden_not_referenced)), the text of a `::before` or `::after` rule joins a name ([step 2F](https://www.w3.org/TR/accname-1.2/#comp_name_from_content_pseudo_element_before)), and `reading-flow` changes "the order in which they are rendered to speech and navigated to when using sequential navigation such as tabbing to links or buttons" ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/reading-flow)). So in core's stylesheets, what a theme's file, a `.dark` or `.light` rule, or a `prefers-color-scheme`, `prefers-contrast` or `forced-colors` query sets is a custom property or a property that only changes how a node looks, and no other property reads a custom property they set (`test/same-tree.test.mts`).
- Windows: `OuroTokens.xaml`'s Light, Dark and HighContrast dictionaries hold only `Color`, `SolidColorBrush` and `StaticResource` (`test/windows.test.mts`). A theme dictionary can hold a `Style` too, which can set any of a control's properties; [Microsoft Learn's contrast themes page](https://learn.microsoft.com/windows/apps/design/accessibility/high-contrast-themes) puts one in a HighContrast dictionary.
- Apple and Android: `OuroTokens.swift` and `OuroTokens.kt` hold each theme's values, such as its colours, radii and motion, and no views, so core has nothing more to check there; each kit's views decide its tree.

## Kits

Each kit reads the tree of every spec case under every setting, the way its platform's assistive technology reads it, and checks the readings with its copy of the comparison, which passes the cases. Apple's gallery test `testEveryPageReadsTheSameTreeInEveryTheme` reads every component page's VoiceOver tree under every setting and compares the readings with `OuroSameTree`, Apple's Swift port of the comparison ([SameTreeTests.swift](https://github.com/ourostack/ouro-ui-apple/blob/e2dc9d67e05f8f7cc98944035f43ce98963e40c4/Examples/OuroHXGallery/UITests/SameTreeTests.swift), [ourostack/ouro-ui-apple#317](https://github.com/ourostack/ouro-ui-apple/pull/317)). Today Windows and Android read their components' names under one setting: Windows' `name.spoken` check reads light mode only ([tools/claims.mts](https://github.com/ourostack/ouro-ui-windows/blob/510114c070dfa28f8d2af16288c6fd228842634b/tools/claims.mts#L210)), and Android's `nameSpoken` reads under `LIGHT` ([ClaimsTest.kt](https://github.com/ourostack/ouro-ui-android/blob/41da73548cc432182252f5f73a2da551ae11cf3a/ouro-hx/src/test/kotlin/bot/ouro/ui/hx/ClaimsTest.kt#L269)).

Web is [ourostack/ouro-ui#6195](https://github.com/ourostack/ouro-ui/issues/6195), Windows [ourostack/ouro-ui-windows#97](https://github.com/ourostack/ouro-ui-windows/issues/97) and Android [ourostack/ouro-ui-android#104](https://github.com/ourostack/ouro-ui-android/issues/104). Each kit names its check in the claim's `checks` once its tests prove it.
