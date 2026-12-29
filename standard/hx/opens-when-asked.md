# Ouro HX: things open and close when asked

Nothing opens over somebody's screen unless they did something to open it, and what they opened stays until they close it. This holds on every platform.

Ari, 2026-12-25, after an app opened a sheet by itself at launch: "yeah dude popups just answer a question nobody had asked yet. gross"

Ari, 2026-12-26, after a page closed itself because he picked one of its answers: "clicked my thing on the scale and whole thing got dismissed!"

Before you design one, ask: **has the person asked this yet?** If not, the words belong at the moment they would.

## Rules

| Id | Rule |
| --- | --- |
| `OA-01` | A sheet, dialog, alert, full-screen cover, popover or anything else that covers the screen opens only because the person tapped, clicked or pressed something to open it. A launch, a first launch after an update, a timer and data arriving are not asking. |
| `OA-02` | News, tips and changes to how the app works sit where they matter: beside the control they are about, or in a row somebody can open. |
| `OA-03` | The system's own permission question comes after the person presses the control that needs it. It is never asked at launch. |
| `OA-04` | What somebody opens by tapping a notification or a link counts as asked. |
| `OA-05` | A page, sheet or dialog stays until the person closes it or presses something that says it finishes, such as Send or Save. Picking an answer, turning something on or typing isn't closing it, and neither is a timer. None of them moves the person on to another page either. |

A menu or a picker that asks for one choice, with nothing else on it, may close once the choice is made: choosing is all it was opened for.

These are not popups:

- a first-run screen that is the app's own screen, with nothing behind it;
- a toast that takes no focus and leaves by itself (`UP-06` in [updates](updates.md));
- an app darkening its own screen when nobody has touched it for a while, if the next touch only brings the screen back.

There are no exceptions. If something has to be known at once to save somebody's work or money, open an issue here before you build it.

## Coverage

- Apple: Ouro Feel's check for things that open is [ouro-ui-apple#499](https://github.com/ourostack/ouro-ui-apple/issues/499).
- Web: Ouro Feel's check for things that open is [ouro-ui#7158](https://github.com/ourostack/ouro-ui/issues/7158).
- `OA-05` on Apple: Ouro Feel's `feel.staysOpen(afterPicking:with:)`, which an app's tests have to call ([ouro-ui-apple#590](https://github.com/ourostack/ouro-ui-apple/pull/590)).
- `OA-05` on web: Ouro check's `closes-on-answer`, which picks one answer in a dialog or page that asks something else too ([ouro-ui#7383](https://github.com/ourostack/ouro-ui/pull/7383)). It doesn't cover turning something on, typing or a timer.

[Updates](updates.md) already hold to this: `UP-01` keeps an update out of a sheet, a bar and a modal.

## Prior art

Read on 2026-12-25, and the last one on 2026-12-26.

- [Apple Human Interface Guidelines: alerts](https://developer.apple.com/design/human-interface-guidelines/alerts): **adopt**. "Avoid showing an alert when your app starts. If you need to inform people about new or important information the moment they open your app, design a way to make the information easily discoverable."
- [Apple Human Interface Guidelines: privacy](https://developer.apple.com/design/human-interface-guidelines/privacy): **borrow**. "Ideally, wait to request permission until people actually use an app feature that requires access." Apple allows a request at launch when the app can't work without it; `OA-03` doesn't.
- [Nielsen Norman Group: popups](https://www.nngroup.com/articles/popups/): **borrow**: "never show a popup before users can glean value from your website or application." It allows a popup later on; `OA-01` doesn't.
- [WCAG 2.2, 3.2.2 On Input](https://www.w3.org/TR/WCAG22/#on-input): **adopt**, and go further. "Changing the setting of any user interface component does not automatically cause a change of context unless the user has been advised of the behavior before using the component." A warning beforehand is enough for WCAG; for `OA-05` it isn't.
