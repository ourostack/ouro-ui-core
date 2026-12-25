# Ouro HX: things open when asked

Nothing opens over somebody's screen unless they did something to open it. This holds on every platform.

Ari, 2026-12-25, after an app opened a sheet by itself at launch: "yeah dude popups just answer a question nobody had asked yet. gross"

Before you design one, ask: **has the person asked this yet?** If not, the words belong at the moment they would.

## Rules

| Id | Rule |
| --- | --- |
| `OA-01` | A sheet, dialog, alert, full-screen cover, popover or anything else that covers the screen opens only because the person tapped, clicked or pressed something to open it. A launch, a first launch after an update, a timer and data arriving are not asking. |
| `OA-02` | News, tips and changes to how the app works sit where they matter: beside the control they are about, or in a row somebody can open. |
| `OA-03` | The system's own permission question comes after the person presses the control that needs it. It is never asked at launch. |
| `OA-04` | What somebody opens by tapping a notification or a link counts as asked. |

These are not popups:

- a first-run screen that is the app's own screen, with nothing behind it;
- a toast that takes no focus and leaves by itself (`UP-06` in [updates](updates.md));
- an app darkening its own screen when nobody has touched it for a while, if the next touch only brings the screen back.

There are no exceptions. If something has to be known at once to save somebody's work or money, open an issue here before you build it.

## Coverage

- Apple: Ouro Feel's check is [ouro-ui-apple#499](https://github.com/ourostack/ouro-ui-apple/issues/499).
- Web: Ouro Feel's check is [ouro-ui#7158](https://github.com/ourostack/ouro-ui/issues/7158).

[Updates](updates.md) already hold to this: `UP-01` keeps an update out of a sheet, a bar and a modal.

## Prior art

Read on 2026-12-25.

- [Apple Human Interface Guidelines: alerts](https://developer.apple.com/design/human-interface-guidelines/alerts): **adopt**. "Avoid showing an alert when your app starts. If you need to inform people about new or important information the moment they open your app, design a way to make the information easily discoverable."
- [Apple Human Interface Guidelines: privacy](https://developer.apple.com/design/human-interface-guidelines/privacy): **borrow**. "Ideally, wait to request permission until people actually use an app feature that requires access." Apple allows a request at launch when the app can't work without it; `OA-03` doesn't.
- [Nielsen Norman Group: popups](https://www.nngroup.com/articles/popups/): **borrow**: "never show a popup before users can glean value from your website or application." It allows a popup later on; `OA-01` doesn't.
