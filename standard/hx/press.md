# Ouro HX: Press feedback

[`src/press.mts`](../../src/press.mts) defines the scale a pressed control draws; [`press.cases.json`](press.cases.json) is the shared vector. The [decision](../../docs/decisions/2027-01-01-shared-pieces.md) records the prior art. This rule does not dispatch actions or change a control's accessibility tree.

## The rule

`pressAt` takes the scale currently drawn (`from`), whether the control is pressed, and milliseconds since this transition began. Arrival targets 0.97 and release targets 1, each over 160 milliseconds with cubic-bezier(0.23, 1, 0.32, 1). These values come from `ouro.press.scale`, `ouro.duration.press` and `ouro.ease.out` in [`tokens/ouro.tokens.json`](../../tokens/ouro.tokens.json); [`test/pieces.test.mts`](../../test/pieces.test.mts) replays their time samples. The curve is solved for its x coordinate (elapsed time), not sampled directly at its curve parameter.

At zero elapsed time a transition keeps its live scale; at or beyond 160 milliseconds it returns the exact target with `settled: true`. An interrupted press or release starts a new transition from the scale on screen, never from its old target. The new transition has the full duration. Reduced motion or a disabled control returns scale 1 immediately, including when that preference changes during a press. A keyboard or assistive-technology press uses the same rule; the kit decides when its control enters and leaves the pressed state.

This is the base press scale, not a requirement that every component animate its entire surface. Component specs choose the part that scales. Input capture, state-layer colour and action dispatch remain the kit's work.

## Cases and release

Each case has a stable `id`, `why`, `with` input and `expect` result. Compare `scale` within the vector's `tolerance` and `settled` exactly. The vector's `version` changes when a case changes. The numeric samples were calculated by independently solving the token's Bezier curve; endpoint, disabled and reduced-motion results follow the rule directly.

`pnpm tokens` checks every case and publishes `dist/hx/ouro-press.mts` and `dist/hx/press.cases.json` byte for byte. Each kit vendors or ports the rule and runs the vector against its own animation, observing the drawn scale at each elapsed time. `pressCaseDifferences(case, tolerance, observed)` compares those observations; running only core's function proves the reference, not the kit. Emit `piece press/<id>: pass` or `FAIL` for each case. Kit adoption is tracked from [#404](https://github.com/ourostack/ouro-ui-core/issues/404).
