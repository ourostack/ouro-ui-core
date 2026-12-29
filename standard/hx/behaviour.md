# Ouro HX: behaviour cases each kit replays

A spec's conformance cases show a component standing still: what a person sees and what an agent reads. Behaviour cases show it working. Each starts from one of those cases and gives a list of inputs, each from a pointer, the keyboard or assistive technology, and says what must follow each one: what an agent reads, what the app hears, where focus lands and what is announced. Every kit replays every case on its own component, in its own toolkit's tests, and prints one line per case, so the cross-kit grid can show where the kits do the same thing and where they don't. Button, Switch, Select, Dialog and Sheet have behaviour cases. The decision is [`2026-12-13-behaviour-cases.md`](../../docs/decisions/2026-12-13-behaviour-cases.md).

## A behaviour case

A spec's `behaviour` is a list of cases. Each has:

- `id`: its name, unique in the spec, such as `space-turns-it-on-and-off`.
- `start`: where it begins.
  - `case`: the id of the conformance case it starts from, which gives the properties, the slots, the agent tree and the focus order.
  - `opener`: for a panel, the button that opens it, by role and name, which the app draws beside the component. Its name differs from every node of the case's agent tree.
  - `state`: what an agent reads at the start, where that differs from the case, such as `{"open": false}` for a dialog that starts closed.
  - `focus`: where focus is at the start.
- `steps`: in order, each an `input` and `then`, what must follow it.

This is the first step of Switch's `space-turns-it-on-and-off`, from [`switch.spec.json`](components/switch.spec.json). Focus starts on the switch, Space turns it on, the app hears the change, and focus stays:

```json
{
  "input": { "origin": "keyboard", "key": "Space" },
  "then": {
    "state": { "checked": true },
    "fires": [{ "event": "change", "value": true }],
    "focus": { "role": "checkbox", "name": "Nightly backups, required" },
    "announce": []
  }
}
```

## Inputs

An input's `origin` is one of the action model's `PRESS_ORIGINS`: `pointer`, `keyboard` or `assistive-technology` ([`src/actions.mts`](../../src/actions.mts), and the [press origin decision](../../docs/decisions/2026-12-13-press-origin.md)).

- `{"origin": "keyboard", "key": …}` presses one key, and the key goes where focus is. The keys are `Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, `ArrowUp`, `ArrowDown`, `ArrowLeft` and `ArrowRight`, named as in [UI Events' `code` values](https://www.w3.org/TR/uievents-code/).
- `{"origin": "pointer", "press": …}` presses a target with a mouse, a pen or a finger. `"press": "outside"` presses outside the component, such as on a dialog's backdrop.
- `{"origin":"pointer","drag":{"target":{"slot":"content"},"direction":"down","distance":0.8,"durationMs":200,"scroll":"top"}}` is a touch drag on a scrollable slot, not a mouse drag. The fields give the slot, direction, fraction of its visible height, duration in milliseconds, and starting scroll limit. This format currently admits only the values shown.
- `{"origin": "assistive-technology", "press": …}` activates a target through the platform's accessibility API, the way a screen reader does.
- `{"origin": "assistive-technology", "dismiss": true}` is the screen reader's own dismiss. It closes a panel with the reason `escape`, as the Escape key does.

Each kit sends an input the way its platform's own input arrives:

| Input | Web | Apple | Windows | Android |
| --- | --- | --- | --- | --- |
| A key | A key press on the focused element, such as Playwright's [`keyboard.press`](https://playwright.dev/docs/api/class-keyboard#keyboard-press) | A key press, such as XCUITest's [`typeKey(_:modifierFlags:)`](https://developer.apple.com/documentation/xcuiautomation/xcuielement/typekey(_:modifierflags:)-6gaoi) | A key press sent to the app | Compose's `performKeyInput` ([focus testing](https://developer.android.com/develop/ui/compose/touch-input/focus/testing-focus)) |
| A pointer press | A click or a tap | A tap or a click | A click or a tap | A click or a tap |
| A touch drag | Touch pointer events | A touch gesture | Touch input | Compose touch input |
| An assistive-technology press | A click with no pointer and no key press before it | The [`default`](https://developer.apple.com/documentation/swiftui/accessibilityactionkind) accessibility action | The control's [UI Automation pattern](https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-controlpatternsoverview): Invoke, Toggle, ExpandCollapse or SelectionItem | The node's [`ACTION_CLICK`](https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo.AccessibilityAction#ACTION_CLICK) |
| An assistive-technology dismiss | The Escape key | The [`escape`](https://developer.apple.com/documentation/swiftui/accessibilityactionkind) accessibility action | The Escape key | The node's [`ACTION_DISMISS`](https://developer.android.com/reference/android/view/accessibility/AccessibilityNodeInfo.AccessibilityAction#ACTION_DISMISS) |

On web, a click from "voice recognition software or a keyboard interaction" has an empty `pointerType` ([Pointer Events](https://www.w3.org/TR/pointerevents3/#event-attributes)), so web tells the keyboard from assistive technology by the key press before the click, as the press origin decision says. Apple's `escape` action is "an accessibility action that dismisses a modal view or cancels an operation", and its `default` action is "the default accessibility action" ([AccessibilityActionKind](https://developer.apple.com/documentation/swiftui/accessibilityactionkind)). Android's `ACTION_DISMISS` is the "Action to dismiss a dismissable node." On web and Windows, a kit sends the Escape key for assistive technology's dismiss.

For the touch drag, first put the slot at its top scroll limit. Measure its visible scroll viewport before touching it. Touch its horizontal centre, 10% of its visible height below the top; move straight down by 80% of that height at constant speed over 200 ms, then release immediately at that point. Where a test sends each move itself, send ten equally spaced moves 20 ms apart. Where the platform's own touch drag takes only a start, an end and a speed, as XCUITest's does, give it these with no hold at the end: that is the same input. The coordinates and distance use the viewport measured before the touch, even if the sheet moves, not its full scrollable content. Do not start on the sheet's handle, title or close button. The release is part of the input; observe after the closing animation settles.

For Sheet's `scrolling-cookbooks` fixture, render each comma-separated word as a button 44 points high with that name, twelve rows with no gaps. The sheet's own body is what scrolls: limit the sheet's height until that body shows 240 points, and put no scroller of your own inside it. The sheet is open at its bottom side, the viewport starts at its top scroll limit, and at least one row remains below the viewport. The drag therefore starts in the scrollable body and ends inside that body, while its content cannot scroll further in the direction of the finger.

## Targets

A target is something the start case draws:

- `{"role": …, "name": …}`: a node of the case's agent tree, or the opener, by its role and name.
- `{"slot": …}`: the first stop the app put in the slot, such as the name field in a dialog's `content`.
- `{"slot": …, "name": …}`: the named item in the slot. A slot that is a list, such as Select's `options`, holds its items' words separated by ", " in a case, and an option's value is its words in lower case: the option `Main` has the value `main`.

## What must follow

Each step's `then` says what must follow its input:

- `state`: what an agent reads afterwards. `checked` is whether it is on, `expanded` whether its list is open, `open` whether the panel is showing, and `value` the words of its value, such as `Main`. A key the case leaves out isn't compared. A case gives `checked` or `value` only on a spec with that property.
- `fires`: every event the app hears during the step, in order, by its name in the spec's `events`, with what it carries: a change's `value`, a close's `reason` (`escape`, `close-button`, `outside-press` or `drag`) and a press's `origin`, which is its input's. Only what the case gives is compared, and an empty list means the app hears nothing. On a control with a change event, such as a switch or a select, a press is how a person operates it, and the app hears the change, so a case lists the change and never the press.
- `focus`: where keyboard focus is afterwards, as a target. A step whose input is a key gives it, and so does the step before one, or `start` when the key comes first, since a key goes where focus is. After a pointer or assistive-technology press, a case may leave it out, since platforms differ there: "Most browsers do give focus to a button being clicked, but Safari does not, by design" ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button)). On web, focus is on the active descendant when the focused element has one, as in the ARIA Authoring Practices' [combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/): "When a descendant of a listbox, grid, or tree popup is focused, DOM focus remains on the combobox."
- `announce`: the words announced during the step beyond what the focused node reads of itself, in order. A panel announces its title, then its description, as it opens, whichever input opened it; nothing else in these cases announces. A kit reads them from what its platform tells assistive technology during the step, such as the name and description of a dialog focus moves into, a pane title or an announcement.

## Replaying a case

A kit does this in its own tests, for every behaviour case of every spec it ships:

1. Draw the start case's properties and slots, with the opener beside the component when the case has one, in the start state, and put focus where `start.focus` says.
2. For each step, send the input as the table above says, then read what an agent reads, the events the app's handlers got during the step, where focus is and what was announced.
3. Compare what it read with the case, with its copy of the comparison, and print one line for the case: `behaviour <spec>/<case id>: pass` when nothing differs, or `behaviour <spec>/<case id>: FAIL: <first problem>`, followed by ` (<n> more)` when there are more. The lines are for the cross-kit grid.

A kit that cannot send an input must not substitute a different input or print a pass: report the case as missing, or print a FAIL line. A kit's separate local test is not a replay of this case.

## The comparison

[`src/replay.mts`](../../src/replay.mts) is the comparison. `replayDifferences(case, observed)` takes a case and one observation per step, and gives the differences in step order. Each difference has its `step`, counted from 1, and its `field`:

- `step`: a step with no observation, or an observation after the last step.
- `state`: a state key the case gives that reads otherwise, one difference per key, in the order `checked`, `expanded`, `open`, `value`, each with its `key`.
- `fires`: the events differ: another number of them, another order, another event, or another `value`, `reason` or `origin` where the case gives one.
- `focus`: focus is somewhere else, when the case says where it is.
- `announce`: other words, or the same words in another order.

`replayProblems` says each difference as a sentence, with the input it followed and the fix; `inputWords` says an input in words; and `replayLine` gives the line a kit prints. The comparison imports nothing, and ships as `dist/hx/ouro-replay.mts`, so a kit or an app can vendor it alone; a kit in another language ports it.

## The comparison's test vector

[`replay.cases.json`](replay.cases.json) is the comparison's test vector. Each case has its `steps`, what a kit `observed` after each, the `differences` the comparison gives, in order, and `why`. Every kit's copy of the comparison passes every case. It is published as `dist/hx/replay.cases.json`, and its `version` changes when a case does.

## The behaviour cases

| Spec | Case | What it shows |
| --- | --- | --- |
| [Button](components/button.spec.json) | `enter-and-space-press-it` | Enter and Space each press it once, with the origin `keyboard`, and focus stays on it. |
| | `pointer-presses-it` | A pointer press is one press, with the origin `pointer`. |
| | `assistive-technology-presses-it` | An assistive-technology press is one press, with the origin `assistive-technology`. |
| [Switch](components/switch.spec.json) | `space-turns-it-on-and-off` | Space turns it on, then off. The app hears each change and never a press, and focus stays. |
| | `pointer-turns-it-off` | A pointer press turns Wi-Fi off. |
| | `assistive-technology-turns-it-off` | So does an assistive-technology press. |
| [Select](components/select.spec.json) | `keys-choose-an-option` | Down opens the list on its first option, Down moves to Main, and Enter chooses it, closes the list and puts focus back on the button. |
| | `escape-keeps-the-choice` | Escape closes the list without choosing, and the list opens again on the chosen option. |
| | `pointer-chooses-an-option` | A press opens the list, and a press on Main chooses it. |
| | `assistive-technology-chooses-an-option` | The same, by assistive technology. |
| [Dialog](components/dialog.spec.json) | `escape-closes-it-and-focus-returns` | Enter on Edit opens it, announces its title and description, and moves focus in. Escape closes it with the reason `escape`, and focus returns to Edit. |
| | `tab-stays-inside` | Tab goes from the content to the footer, to Close and round to the content again, and Shift+Tab goes back. |
| | `close-button-closes-it` | With nothing else to focus, focus moves to Close, and Enter there closes it with the reason `close-button`. |
| | `outside-press-closes-it` | A pointer press outside closes it with the reason `outside-press`. |
| | `assistive-technology-dismisses-it` | Assistive technology's dismiss closes it with the reason `escape`. |
| [Sheet](components/sheet.spec.json) | `drag-scrollable-body-closes-it` | A downward touch drag on the body at its top scroll limit closes the sheet and fires exactly one close with reason `drag`. |
| | `escape-closes-it` | Enter on Open cookbook opens it, announces its title, and moves focus to the first row. Escape closes it with the reason `escape`, and focus returns to Open cookbook. |
| | `assistive-technology-dismisses-it` | Assistive technology's dismiss closes it with the reason `escape`. |

## Where core checks them

- [`component.schema.json`](components/component.schema.json) gives a behaviour case's shape: its fields, origins, keys, close reasons and state.
- `checkSpec` in [`src/hx-specs.mts`](../../src/hx-specs.mts) checks what a schema can't. Each case starts from a case the spec has. Every target is a node of that case's agent tree, the opener, or a slot the case fills and assistive technology can reach, and a named item is one of the slot's. The opener's name differs from the component's nodes. A case says where focus is before and after every key. `checked` and `value` appear only on a spec with that property. Every event a case fires is one of the spec's, a press carries its input's origin, and a control with a change event never lists a press. And a spec's cases between them use every origin, since each origin must do what the others do.
- `test/replay.test.mts` replays every case on a reference model of the five components, written from each spec's `accessibility.keyboard`, Sheet's drag description and the ARIA Authoring Practices' patterns, so the cases agree with the specs and with each other. It also checks the comparison against its test vector, and that a broken component gets each problem named.
- `scripts/build.mts` checks the test vector against the comparison before it releases either.

## Kits

Each kit replays every case on its components and prints its lines, and web's issue adds a table of them, per kit, to its cross-kit grid (`scripts/cross-kit/table.mjs` in ourostack/ouro-ui). Some cases may fail at first, and the grid shows where:

- **The close reason.** Web's Dialog calls `onOpenChange(false)` with no reason ([dialog.tsx L176-L177](https://github.com/ourostack/ouro-ui/blob/f348f042225d49dedf2fd15ac771394476c5c4e0/registry/ouro/components/ouro/dialog/dialog.tsx#L176-L177)), and Apple's `ouroDialog` sets `isPresented` to false however it closes ([OuroDialog.swift L198](https://github.com/ourostack/ouro-ui-apple/blob/d8fc1fa845ff44d3edb44e3eb270786a5f61898b/Sources/OuroHX/Components/OuroDialog.swift#L198), [L206-L207](https://github.com/ourostack/ouro-ui-apple/blob/d8fc1fa845ff44d3edb44e3eb270786a5f61898b/Sources/OuroHX/Components/OuroDialog.swift#L206-L207) and [L234](https://github.com/ourostack/ouro-ui-apple/blob/d8fc1fa845ff44d3edb44e3eb270786a5f61898b/Sources/OuroHX/Components/OuroDialog.swift#L234)), so the Dialog cases that check a reason fail on both until each reports one. Windows' panel reports `Escape`, `Button` and `OutsidePress` ([OuroPanelRules.cs L6-L14](https://github.com/ourostack/ouro-ui-windows/blob/510114c070dfa28f8d2af16288c6fd228842634b/src/Ouro.UI.Windows/OuroPanelRules.cs#L6-L14)), and Android's Dialog reports `Escape`, `OutsidePress` and `CloseButton` ([OuroDialog.kt L62-L63 and L73](https://github.com/ourostack/ouro-ui-android/blob/41da73548cc432182252f5f73a2da551ae11cf3a/ouro-hx/src/main/kotlin/bot/ouro/ui/hx/OuroDialog.kt#L62-L73)).
- **Android's dismiss.** Its dismiss action calls the panel's close ([OuroOverlay.kt L92](https://github.com/ourostack/ouro-ui-android/blob/41da73548cc432182252f5f73a2da551ae11cf3a/ouro-hx/src/main/kotlin/bot/ouro/ui/hx/OuroOverlay.kt#L92)), which the Dialog reports as `CloseButton`, so `assistive-technology-dismisses-it` reads `close-button` there until the dismiss reports `escape`.
- **Apple's keyboard origin.** Outside macOS, Apple's button records a hardware key's press as `pointer`, its deviation in [`button.spec.json`](components/button.spec.json), so on iOS `enter-and-space-press-it` fails until it can tell the two apart.
- **Close's place.** `tab-stays-inside` walks a dialog's content, its footer and then Close. Windows' panel and Android's overlay put Close first, until [ourostack/ouro-ui-windows#98](https://github.com/ourostack/ouro-ui-windows/issues/98) and [ourostack/ouro-ui-android#105](https://github.com/ourostack/ouro-ui-android/issues/105) move it last ([keyboard and focus decision](../../docs/decisions/2026-12-13-keyboard-and-focus.md)), so it fails there until then.

For the first four components, web is [ourostack/ouro-ui#6207](https://github.com/ourostack/ouro-ui/issues/6207), Apple [ourostack/ouro-ui-apple#315](https://github.com/ourostack/ouro-ui-apple/issues/315), Windows [ourostack/ouro-ui-windows#101](https://github.com/ourostack/ouro-ui-windows/issues/101) and Android [ourostack/ouro-ui-android#108](https://github.com/ourostack/ouro-ui-android/issues/108). For Sheet, web is [ourostack/ouro-ui#7654](https://github.com/ourostack/ouro-ui/issues/7654), Apple [ourostack/ouro-ui-apple#820](https://github.com/ourostack/ouro-ui-apple/issues/820), Windows [ourostack/ouro-ui-windows#179](https://github.com/ourostack/ouro-ui-windows/issues/179) and Android [ourostack/ouro-ui-android#197](https://github.com/ourostack/ouro-ui-android/issues/197).
