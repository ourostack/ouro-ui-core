# Decision: UpdateSurface is a spec, with what an agent can read and do

Status: accepted, 2026-12-28, for ourostack/ouro-ui-core#303. Ari asked for the component itself on 2026-12-03 (ourostack/ouro-ui#5107): "Tandem's update checker was invisible. Ouro UI needs a first-class Update Surface that every Ouro app uses, for people (HX) and agents (AX)."

## Why

Web and Android each built an UpdateSurface, and their words already differ in three states. Windows is next (ourostack/ouro-ui-windows#92), and with no spec it would copy one of them or invent a third.

## Decision

- `update-surface` gets a spec in `standard/hx/components/update-surface.spec.json`, taken from web's component as it is today, with sixteen cases: the nine states, the ways a failure reads, progress known and unknown, going back, and the banner. Where Android differs, its platform entry says so.
- `state` keeps the names every kit and agent already uses (`updateAvailable`, `readyToRelaunch`), so the schema lets an enum's value have capitals inside it.
- `before` is a property: a failure reads differently after a check and after an install, and a case has to say which. Web works it out from what it drew last, which its entry says.
- A spec can say what an agent reads and does, in an optional `agent`. Each action names the event a person's press reports and the states it is allowed in, and `checkSpec` refuses one that gets either wrong. The kits' readers ignore keys they don't know, so nothing changes for a kit until it reads it.
- The rules about where an update may appear stay in `standard/hx/updates.md`; the spec points to them.
- `announce.urgency` says what an update surface announces, because its banner speaks when the state changes and an Alert's when it appears. The claim set goes from 0.10.4 to 0.11.0.

## Prior art

Read on 2026-12-28.

- [Web's UpdateSurface](https://ui.ouroboros.bot/docs/update-surface/): adopt, as the source of the words, states and order.
- [Android's OuroUpdateSurface](https://github.com/ourostack/ouro-ui-android/blob/main/ouro-hx/src/main/kotlin/bot/ouro/ui/hx/OuroUpdateSurface.kt): borrow `before`, and record the rest as differences.
- `ReleaseUpdateControls` and `AppShellWindowPresenter` in ourostack/ouro-native-apple-app-shell: adopt their nine states and the window of its own.
- [Sparkle's gentle reminders](https://sparkle-project.org/documentation/gentle-reminders/): watch. Its standard interface shows an alert, timed for when the person has just opened or come back to the app; `UP-01` keeps an update from covering the app at all.
- [Play in-app updates](https://developer.android.com/guide/playcore/in-app-updates): borrow the flexible flow, where the download runs while the person works and a restart finishes it.
