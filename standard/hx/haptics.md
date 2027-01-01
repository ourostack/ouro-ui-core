# Ouro HX: Haptics

[`src/haptics.mts`](../../src/haptics.mts) decides which named moment requests which feedback, and when there is none. [`haptics.cases.json`](haptics.cases.json) is the shared vector; the [decision](../../docs/decisions/2027-01-01-shared-pieces.md) records the prior art. This is a request rule, not a hardware driver or a claim that a person felt a pulse.

## The rule

The moments borrow [Apple's `OuroHapticMoment`](https://github.com/ourostack/ouro-ui-apple/blob/main/Sources/OuroHX/Haptics/OuroHaptics.swift):

| Moment | Meaning | Feedback |
|---|---|---|
| `selected` | A choice changed | selection |
| `checked` | Something was ticked off | selection |
| `stepped` | A stepper moved one step | selection |
| `turned` | A page or step turned | light impact |
| `started` | Something began that runs on | medium impact |
| `finished` | Something finished well | success |
| `warned` | A warning about an irreversible action | warning |
| `failed` | Something did not work | error |
| `touch`, `move`, `cancel` | Raw touch, movement or cancellation without a named moment | none |

`hapticFor` takes a moment, whether its trigger `changed`, the person's `enabled` preference and whether a suitable driver is `available`. It returns `feedback` and a reason. Disabled wins first, unavailable next, unchanged next; otherwise the table decides `requested` or `no-feedback`. Another report of the same selection is not another moment. A timer finishing can be a moment without a current press.

Reduced motion does not disable haptics: `reduced` is independent of `enabled`. A kit maps selection, impacts and notifications to its native feedback and reports availability for the feedback in question. Light and medium impacts use full intensity, as Apple's named moments do. A driver unable to express a requested kind reports unavailable; it does not replace it with sound or a generic vibration and report success. Haptics never replace the visible or accessible result of an action.

## Cases and release

Each case has a stable `id`, `why`, `with` and `expect`; compare both result fields exactly. The table and the suppression order give the expectations directly. Bump the vector's `version` when a case changes. [`test/pieces.test.mts`](../../test/pieces.test.mts) replays all moments, unchanged triggers, disabled and unavailable devices, raw input and reduced motion.

`pnpm tokens` checks the cases and publishes `dist/hx/ouro-haptics.mts` and `dist/hx/haptics.cases.json` byte for byte. A kit runs the vector through its own moment/driver path and records its requested kind, including no request for suppression cases. `hapticsCaseDifferences(case, observed)` compares that result. A test double can observe requests; it cannot prove a physical pulse played. Emit `piece haptics/<id>: pass` or `FAIL`. Kit adoption is tracked from [#404](https://github.com/ourostack/ouro-ui-core/issues/404).
