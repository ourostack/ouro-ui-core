# Ouro HX: app updates

This is the shared bar for how an app shows its own update, on every platform. It is a design contract, not evidence that an app passes it. Its prior art is `ReleaseUpdateControls` and `AppShellWindowPresenter` in `ourostack/ouro-native-apple-app-shell`: a compact titled window of its own (about 420 × 160, never smaller than 400 × 140) holding a status line, a detail line and one row of small buttons (Check, Review, Install and Relaunch, Release page).

## Rules

| Id | Rule |
| --- | --- |
| `UP-01` | An update never takes a Sheet, a bar or a modal. It does not blur or cover the app, and it does not ask to be acknowledged. |
| `UP-02` | An update has one of three homes: a small window of its own (about 420 pt wide, its height fitting its content), an About or Settings row, or on the web a compact popover anchored to the control that opened it. |
| `UP-03` | A quiet entry point, such as a chit in the header, may say an update is ready or available. It opens the update's own window, popover or row; it is not itself the update. |
| `UP-04` | The update's surface is as tall as its content. A container that holds only the update and is much taller than it (over twice its height, or the full height of the window) is a defect: the blank area is the signal. |
| `UP-05` | Check for Updates stays reachable in every settled state, including after an update has installed and when the app is current. |
| `UP-06` | After a restart, confirm the update with a one-line toast that dismisses itself, takes no focus and is announced politely once. Keep the installed state in About or Settings. |

## Coverage

Ouro HX for web warns in development when `UpdateSurface` or `UpdateChit` renders inside a modal, a Sheet, or alone in a container over twice its height (`UP-01`, `UP-02`, `UP-04`); `UpdateSurface` has a `window` presentation (`UP-02`), keeps Check for Updates in `installed` and `current` (`UP-05`) and `announceUpdated` is the toast (`UP-06`). `UP-03` is review-only. Other platforms record how they meet each rule, or the reason they do not.
