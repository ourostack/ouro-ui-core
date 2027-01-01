# Ouro HX: Action reports

An app can report what somebody did, whether it worked and how long it took. Every kit sends the same report, so one question covers an app on every platform. The rule is [`src/action-reports.mts`](../../src/action-reports.mts), its cases are [`action-reports.cases.json`](action-reports.cases.json), and the decision is [here](../../docs/decisions/2027-01-01-action-reports.md).

```json
{ "action": "recipe-save", "outcome": "worked", "ms": 412, "experiment": "save-words", "version": "short" }
```

## The report

- **`action`** is the name the app's code gave it.
- **`outcome`** is `worked`, `failed` or `cancelled`.
- **`ms`** is whole milliseconds from the press to the result, rounded to the nearest.
- **`experiment` and `version`** say which version the person saw, when the app is trying more than one. Both are there, or neither.

There is no other field: no time of day, person, device, error text, screen or element.

**A name** is lower-case words (`a` to `z` and `0` to `9`) joined by single `-` or `_`, starting with a letter, up to 40 characters, with no three digits together. Anything else is reported as `other`. Where the language can refuse text that isn't written in the code, the kit refuses it when the app is built.

## What every kit does

- **Nothing leaves an app that plugged nothing in.** An app plugs in a function that receives the reports, and can unplug it. The kit names and calls no analytics service. Reports from before it was plugged in are gone, and unplugging stops them at once, even for an action under way.
- **An app wraps an action in one line.** A second form, start and finish, covers a result that arrives somewhere else. Only the first finish counts, and an action that never finishes isn't reported.
- **Wrapping changes nothing.** The app gets its function's own result or error. A plugged-in function that fails breaks neither the action nor the other functions plugged in.

## How an action ended

`worked` means the app knows it worked. A press, or a closed screen, isn't enough.

| What happened | Outcome |
| --- | --- |
| The function returned | `worked` |
| It returned the language's plain no (`false`) | `failed` |
| It gave an error | `failed` |
| It ran out of time, even when that stopped the work | `failed` |
| The person or the app stopped it | `cancelled` |

Each kit adds its platform's own refusals and stops, such as a refused web response or a closed sign-in, and an app can say for itself whether a result worked. Those are the kit's own to test.

### When the function returns an Ouro Action's outcome

Returning isn't enough here, because the outcome says what became of the action:

| State | Reported as | Why |
| --- | --- | --- |
| `done` | `worked` | It happened. |
| `failed`, `refused` | `failed` | It didn't happen. |
| `uncertain` | `failed` | The app can't say it worked, just as when a server doesn't answer in time. |
| `queued`, `needs-human` | no report | There is no result yet. |
| `planned` | no report | It was a dry run, so nothing was tried. |
| `cancelled`, `declined` | `cancelled` | The app or the person stopped it, or the person was asked and said no. Only some kits have these states, such as Windows. |

A state a kit doesn't know is `failed`. To report a queued action, or an uncertain one the app can settle, start it in the press and finish it once the result is known.

`failed` therefore means "not known to have worked". Don't use it to decide whether to try again: read the outcome itself, because an uncertain action may have happened.

## Cases and release

Each case has `id`, `why`, `do`, `with` and `expect`:

| `do` | What is checked |
| --- | --- |
| `name` | what a name is reported as. Use an experiment or a version where the language refuses a name that isn't in the code. |
| `state` | how an Ouro Action's state is reported, or null for no report. Give the kit's own wrapper an outcome in that state. |
| `replay` | the steps, in order, on the kit's own wrapper |

A replay starts with nothing plugged in. Its steps are:

- **`plug`** plugs in a function known as `as`, which fails on every report when `fails` is true. **`unplug`** takes it out.
- **`start`** starts an action known as `as`, and **`finish`** finishes it. `tried` is the experiment and version.
- **`wait`** lets `ms` milliseconds pass.
- **`run`** wraps a function that takes `takes` milliseconds and then `ends`: `returns` something that isn't a no, `says-no`, `throws`, `times-out`, `stopped`, or `{ "state": … }`, an Ouro Action's outcome in that state. `times-out` and `stopped` use the platform's own errors for them.

`expect.heard` lists what each function that doesn't fail received, by its `as`. `expect.gaveBack` says for each `run` whether the app got the function's own `result` or `error`; a kit writes `changed` for anything else.

`actionReportsCaseDifferences(case, observed, late)` compares them, and a field the case doesn't have is a difference. A report is never under the case's `ms`. A kit whose clock can't be held measures how long each replay really took, and passes as `late` the milliseconds beyond the case's own `wait` and `takes`. At 10 or more, it runs the case again, because a wider allowance hides a wrong time.

A kit whose outcome type has no such state can't run a case that needs it. It prints `piece action-reports/<id>: missing`, never `pass`. A kit that reads outcomes as JSON gives the state there.

The cases see only what reaches a plugged-in function. For "nothing leaves", each kit also replays `nothing-plugged-in` while watching what its platform can send and store, as [web's test](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/lib/ouro/action-reports.test.ts) does.

`pnpm tokens` checks the cases against the rule and builds `dist/hx/ouro-action-reports.mts` and `dist/hx/action-reports.cases.json`. The vector's `version` changes when a case does. Each kit vendors or ports the rule, runs the cases on its own wrapper, and prints `piece action-reports/<id>: pass`, `FAIL` or `missing`. Passing core's own model shows nothing about a kit.

## Platform work

Running these cases is asked for on [web](https://github.com/ourostack/ouro-ui/issues/7987), [Apple](https://github.com/ourostack/ouro-ui-apple/issues/1017), [Android](https://github.com/ourostack/ouro-ui-android/issues/289) and [Windows](https://github.com/ourostack/ouro-ui-windows/issues/233). Web and Apple have the report already; Android and Windows build it with the cases.
