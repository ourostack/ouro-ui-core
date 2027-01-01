# Ouro HX: Gestures

[`src/gestures.mts`](../../src/gestures.mts) decides who owns a one-axis drag and whether its release completes or goes back. [`gestures.cases.json`](gestures.cases.json) is the shared vector; the [decision](../../docs/decisions/2027-01-01-shared-pieces.md) records the prior art. This rule borrows [web's `useDrag`](https://github.com/ourostack/ouro-ui/blob/main/registry/ouro/lib/ouro/use-drag.ts) for a gesture that yields the other axis to scrolling.

## The rule

Reports are `[milliseconds, x points, y points]`, with x growing right and y down. `finger` starts with a landing and continues with moves; `lifts` is the release report, at or after the last move. Coordinates may use any fixed origin. Times are finite, nonnegative and nondecreasing. `axis` is x or y; `direction` is 1 for right/down or -1 for left/up. `completeAfter` is the component's positive completion distance in points.

`gestureWinner` starts pending. Once either axis moves at least ten points from the landing, the greater absolute movement wins; a tie goes to scrolling. A chosen winner is permanent: a later movement cannot steal a scroll or a captured gesture. A release without a qualifying move remains pending, even if it has a high apparent velocity.

Velocity is points per millisecond, from the oldest finger report within the last 100 milliseconds through the release itself. If none remains, or the interval is zero, velocity is zero. Time spent holding still before release counts. A flick is absolute velocity **at least 0.11**. A flick completes only in the component's completing direction, even if the distance has already been crossed and the person flicks back. A slower release completes when signed travel reaches `completeAfter`, including equality. Cancellation, scrolling and a pending gesture never complete.

The kit owns hit testing, pointer capture, nested scroll boundaries and how a completed gesture changes a component. `completeAfter` is deliberately not one global Sheet threshold. A component computes its own distance and supplies it. Angular gestures use [Turn](turn.md), not this one-axis rule. The [shared Sheet drag work](https://github.com/ourostack/ouro-ui-core/issues/341) separately checks a Sheet's close event and scroll-edge handoff; these cases do not stand in for it.

## Cases and release

Each case has a stable `id`, `why`, `with` and `expect`. `runGesturesCase` replays reports to `winner`, `delta`, `velocity` and `complete`. Compare numbers within the vector's `tolerance` and other fields exactly. Distances and speeds in the vector are hand-derived from reports. Bump the vector's `version` when a case changes. [`test/pieces.test.mts`](../../test/pieces.test.mts) checks threshold ties, permanent ownership, speed and distance boundaries, paused fingers, reversals and cancellation.

`pnpm tokens` checks the cases and publishes `dist/hx/ouro-gestures.mts` and `dist/hx/gestures.cases.json` byte for byte. Each kit feeds the same reports to its own input/gesture path and observes ownership, speed and completion, rather than replaying only the reference. `gesturesCaseDifferences(case, tolerance, observed)` compares those observations. Emit `piece gestures/<id>: pass` or `FAIL`. Kit adoption is tracked from [#404](https://github.com/ourostack/ouro-ui-core/issues/404).
