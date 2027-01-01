# Ouro HX: Spring settling

[`src/spring.mts`](../../src/spring.mts) defines where a settling spring is and how fast it moves; [`spring.cases.json`](spring.cases.json) is the shared vector. The [decision](../../docs/decisions/2027-01-01-shared-pieces.md) records the prior art. A kit owns scheduling, drawing and interruption.

## The rule

Positions are points and velocities are points per millisecond. Elapsed time is milliseconds. `response` is seconds for one undamped oscillation, **2π/ω**, not time to rest. `damping` is the damping ratio. Defaults are response 0.3 and damping 1, borrowing [web's gesture spring](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/lib/ouro/spring.ts). Response is floored at 0.01 and damping clamped to [0.1, 1], as in that implementation; finite zero or negative parameters are clamped, while nonfinite values and negative elapsed time are refused.

`springAt` solves the oscillator from its live `from` position and release `velocity` to `to` at any elapsed time, without integrating frame steps. Damping 1 uses the critical solution; below 1 uses the underdamped solution. A sample can be requested out of order. To restart or retarget, use the value and velocity currently drawn as the next starting state.

`settleSpring` applies rest: distance from the target must be **less than 0.5 points** and speed **less than 0.01 points per millisecond**. Both are strict. It then returns exactly `to`, velocity 0 and `settled: true`; before that it returns the sample with `settled: false`. Reduced motion returns that exact rest immediately. [`test/pieces.test.mts`](../../test/pieces.test.mts) checks the samples, both rest boundaries, velocity as the derivative of position, and that splitting elapsed time preserves the trajectory.

This is a gesture-settling rule, not a replacement for the existing theme spring tokens. Callers can supply the response and damping of their component or theme. In particular, a native driver must convert these units: WinUI's `Period` is **1/ω**, so `response / (2π)`, not `response`. The existing Windows check and [#257](https://github.com/ourostack/ouro-ui-core/issues/257) establish that convention.

## Cases and release

Each case has a stable `id`, `why`, `with` and `expect`. Compare `value` and `velocity` within the vector's `tolerance`, and `settled` exactly. Numeric samples were calculated independently from the oscillator's critical or complex-root solution; rest and reduced-motion results follow the thresholds directly. Bump the vector's `version` when a case changes.

`pnpm tokens` checks every case and publishes `dist/hx/ouro-spring.mts` and `dist/hx/spring.cases.json` byte for byte. Each kit replays them against its own spring, reading both position and velocity, including exact rest. `springCaseDifferences(case, tolerance, observed)` compares readings; core's reference alone is not kit conformance. Emit `piece spring/<id>: pass` or `FAIL`. Kit adoption is tracked from [#404](https://github.com/ourostack/ouro-ui-core/issues/404).
