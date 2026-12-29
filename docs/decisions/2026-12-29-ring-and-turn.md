# Decision: one rule for a ring that turns

Status: preview, 2026-12-29. [Issue #310](https://github.com/ourostack/ouro-ui-core/issues/310).

## Why

The issue describes an iPhone wheel and a need for the same flick to settle consistently on other platforms. A shared calculation and cases let each kit keep its own drawing, input and feedback without independently choosing a stop.

## Decision

[`src/turn.mts`](../../src/turn.mts) is the import-free rule, and [`turn.cases.json`](../../standard/hx/turn.cases.json) is its vector. The [page](../../standard/hx/turn.md) specifies units, ties, defaults, input and release. The build checks and ships both, and each kit vendors or ports the rule and passes its cases.

Speed is averaged over elapsed time rather than once per touch report, so the retained share over a given time does not depend on report frequency. The test compares 60, 120 and 240 reports per second. The coast integrates friction exactly, rather than stepping the iPhone wheel's roughly 8 ms timer: as the [issue](https://github.com/ourostack/ouro-ui-core/issues/310) notes, timer timing makes the stepped result variable. The test bounds the endpoint difference by half a step's travel at starting speed plus 0.2 degrees, and compares stops away from boundaries.

Turn is a preview and may change without the [support policy](2026-11-19-release-sets-support-company-registry.md)'s 60 days' notice until an app has shipped with it on iPhone, Android and the web.

## Prior art

- Compose's [`FloatExponentialDecaySpec`](https://github.com/androidx/androidx/blob/1566b63d9e692c929f289e9507ba06158c1a030c/compose/animation/animation-core/src/commonMain/kotlin/androidx/compose/animation/core/FloatDecayAnimationSpec.kt): **borrow.** It has the same coast, worked out exactly from the starting speed, a friction and a speed at which it ends, and gives the resting value before the animation starts. It knows nothing of angles or stops, so Turn adds those.
- The [shipped iPhone wheel described in issue #310](https://github.com/ourostack/ouro-ui-core/issues/310): **borrow** its feel and stopping rule, but use the exact coast rather than a timer-dependent sum.
- Web's [`useDrag`](https://github.com/ourostack/ouro-ui/blob/b9dc60b610e71ea6398de07db75fec91f7cb0ddd/registry/ouro/lib/ouro/use-drag.ts) and [spring utilities](https://github.com/ourostack/ouro-ui/blob/b9dc60b610e71ea6398de07db75fec91f7cb0ddd/registry/ouro/lib/ouro/spring.ts): **watch** as existing linear gesture and settling pieces; Turn specifies angular motion separately.
- Apple's [`OuroMotion`](https://github.com/ourostack/ouro-ui-apple/blob/10178346fe2b09e0bec74504e322234cb499c90d/Sources/OuroHX/Motion/OuroMotion.swift) and [`OuroHaptics`](https://github.com/ourostack/ouro-ui-apple/blob/10178346fe2b09e0bec74504e322234cb499c90d/Sources/OuroHX/Haptics/OuroHaptics.swift): **watch** as kit-owned animation and feedback.
