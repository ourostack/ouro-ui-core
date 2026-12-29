# Ouro HX: Turn

Turn is the shared rule for things arranged around a centre and turned until one comes to rest at the top. It gives positions, follows a finger, coasts after a flick and chooses a stop; it does not draw the ring or handle input or haptics. The rule is [`src/turn.mts`](../../src/turn.mts), its cases are [`turn.cases.json`](turn.cases.json), and the decision is [here](../../docs/decisions/2026-12-29-ring-and-turn.md).

**Preview:** Turn may change without the 60 days' notice in core's [support policy](../../docs/decisions/2026-11-19-release-sets-support-company-registry.md), until an app has shipped with it on iPhone, Android and the web.

## The rule

Angles are degrees clockwise from the top, with y increasing downwards. Rotations can exceed a full turn. `place` gives a place's angle and unit-radius offset; `angleOf` gives a point's angle; `onTop` and `under` give indices; `nearestStop` and `stopFor` give rotations. A tap uses `stopFor` to take the short way to its place. Half ties round away from zero, including the half-turn tie.

`grab` starts a turn, `follow` adds the short angular movement since the last report, and `release` gives the coast duration, its final rotation and the nearest rest. `coast` gives the rotation at a time during that coast. Times are seconds, speed is degrees per second, and tap distance is in points. A caller supplies the input reports and applies the resulting movement.

`follow` averages speed over elapsed time, not per report: it retains `0.6 ** (seconds * 60)` of the previous speed, with a minimum interval of 1/240 second. A fixed per-report average would change with the number of reports in the same time; [`test/turn.test.mts`](../../test/turn.test.mts) checks the same motion at 60, 120 and 240 reports per second.

The defaults in `TURN` are friction 0.18 of speed remaining after a second, maximum speed 2,400 degrees per second, coast cutoff 40 degrees per second, a held-finger cutoff of 0.08 seconds, tap distance below 8 points, spring response 0.38 and damping 0.55, and reduced-motion easing for 0.15 seconds. The caller uses the tap and animation settings; the rule does not draw or animate. A held finger or reduced motion skips coasting. `release` and `coast` accept alternate settings.

The coast integrates exponential friction exactly, rather than adding up timer steps. The [issue's description of the shipped iPhone wheel](https://github.com/ourostack/ouro-ui-core/issues/310) describes its roughly 8 ms steps and why their accumulated distance varies with timer timing. The test compares the exact and stepped endpoints within half a step's travel at the clamped starting speed plus 0.2 degrees, and checks their chosen stops agree when the exact endpoint is farther than that bound from a boundary.

## Cases and release

Each case has `why`, `do`, `with` and `expect`. A drag's `finger` is a list of `[time, angle]` reports: the first is the landing, the rest are movements, and `lifts` is the release time. Every field returned by the operation must match within the vector's `tolerance`. The cardinal positions, indices, tap paths and tie results are hand-derived; the drag values come from the rule. The vector's `version` changes when a case changes.

`pnpm tokens` checks the cases against the rule and publishes `dist/hx/ouro-turn.mts` and `dist/hx/turn.cases.json`. The module imports nothing. Each kit vendors or ports it and passes the same cases; each kit owns its drawing, input and feedback.
