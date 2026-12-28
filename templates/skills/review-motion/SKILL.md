---
name: review-motion
description: Review an Ouro interface's motion, responsiveness, and accessibility against the shared craft standard.
---

# Review Ouro motion

Read [Ouro's motion and craft standard](https://github.com/ourostack/ouro-ui-core/blob/main/standard/hx/motion-craft.md) and the target app's instructions. Inventory the changed interactions and their triggers before judging the animation.

1. Exercise pointer, touch where available, and keyboard separately. Confirm instant keyboard results do not animate or wait. Repeat with reduced motion.
2. Inspect entrance, exit, rapid reversal and repeated activation at normal speed and frame by frame. Follow the container and its content; check focus and usability throughout.
3. Trace duration and easing to Ouro tokens. Profile the actual renderer for layout, paint and frame work; a transform declaration alone is not proof of compositing.
4. When asked for a broader audit, inspect the affected surface systematically and include plausible motion opportunities you considered but rejected; do not add motion merely to fill a list. Keep an audit read-only and make fix plans actionable without applying them.
5. If recommending removal, search for hidden initial styles, animation-fill states, `transitionend`/`animationend` handlers and delayed unmounts that may become broken once motion is gone.
6. Report each finding with rule id, route or story, input, reproduction, observed and expected result, evidence, and a proposed fix. Mark unmeasured rules review-only; do not describe an unrun check as passing. End with **Block** if a verified rule fails or **Pass** if the checked scope has no verified failures; list review-only gaps separately.

## What CI holds

On a pull request to Ouro HX for web, CI runs the checks the standard's Coverage column names for these rules, and a finding fails the pull request. Confirm they ran and read their reports; spend your review on what each rule's "review" note leaves.

- `MC-03`: the reduced-motion measure, which fails anything that moves, scales or resizes with reduced motion on (opacity and colour may still change), in every story in both engines, and the motion maps' check, which refuses a spatial property in a part's reduced list. The sweep doesn't reach every control of every story yet (ourostack/ouro-ui#6755), so a story it lists as not proven is yours to check. You still judge that the outcome, focus and information stay the same, and the Apple, Windows and Android kits.
- `MC-05`: the radius-snap measure, which fails a surface whose corner radius jumps by more than 4 CSS px in one frame while it fades, in every story in both engines. You still judge content that arrives late or escapes its container, and whether a sequence makes a relationship clearer.
- `MC-06`: the gesture check, which drags every touch-draggable surface in every story and fails one that doesn't follow the finger 1:1, keeps moving after it stops, jumps when caught or turns back after a flick. You still judge mouse and trackpad drags and gestures a surface handles in script.
- `MC-08`: the layout-animation source rule, which fails a component or theme file that animates a property that runs layout each frame, unless an allowance says why. You still judge each allowance's reason, paint-heavy effects, per-frame application state and what the target renderer composites.
- `MC-09`: the pinned-control-drift measure, which fails a control in a fixed or sticky bar that moves sideways while the page only scrolls up or down, the subpixel-shifts measure, which fails an element that creeps by less than a pixel between frames with no input, and the post-settle-snaps measure, which fails an element that jumps just after an animation finishes, in every story in both engines. The settled-stillness check reports without failing a pull request: run it as below. You still judge other interactions and late content.
- `MC-10`: the capsule-overflow measure, which fails a capsule-shaped element that clips its content by scrolling it, and the container-edge-escape measure, which fails a control or a line of text that runs past the edge its container draws, in every story in both engines. You still judge focus indicators and touch targets during motion, at narrow widths and at large text sizes.
- `MC-11`: the scroll-affordance measure, which fails a surface inside a component that scrolls with no scrollbar that takes room and no drawn sign that it scrolls, in every story in both engines, the text-control-collision and control-overlap measures, which fail text over a sibling control and two drawn controls over each other, the text-over-skeleton measure, which fails words laid on a loading skeleton, and the opaque scroll-shelf check, which fails an opaque full-width shelf above or below a scrolling pane with no separator, one that pushes the pane's floating glass controls down, or an opaque backing, sticky bar or fade over the pane's top or bottom edge, in every story. You still judge overlays and other chrome that cover the task or take its space, and a cold launch's first frames.
- `MC-12`: the fade-masked-jump measure, which fails an element whose box jumps while it fades, with no motion to carry it, in every story in both engines. You still judge the care given to loading, empty, error and long-content states.
- `MC-13`: the origin check, which freezes every overlay every story opens at its first and last frame and fails a popup that enters from anywhere but its trigger's side, a sheet from another edge than its own, and an exit that leaves another way than the entrance came. You still judge motion between pages and views, and a shared element's flight.
- `MC-14`: the resting off-pixel measure, which fails an edge at rest (a border, a ring, an outline, a text baseline) that a transform leaves between physical pixels, in every story in both engines. You still judge the focal action, quiet details and spacing.
- `MC-15`: every story's Ouro check light and dark, its controls by pointer, keyboard, touch and forced colours, and screenshots light, dark and with reduced motion. You still judge platform conventions, real content and the interaction at normal speed.
- `MC-16`: the resting-layer check, the registry's refusal of animation and gesture libraries, and the size ceilings. You still judge the measured reason for any raised ceiling.

## What needs your judgement

No check holds these yet, or their check only reports: `MC-01`, `MC-02`, `MC-04` and `MC-07`. (On Apple, `feel.keepsMoving` checks `MC-07` for each movement an app names.) Review them with the steps above and keep the evidence.

## Verify

In the web kit checkout, run `node feel/settled.mts --story <component>` using the component's story name, and inspect its report and any unsettled entries. See [the runner](https://github.com/ourostack/ouro-ui/blob/main/feel/settled.mts) for options. This is a limited post-settle box check, not a substitute for the interaction review or an app-route test. Run the target app's relevant tests and compare performance and bundle budgets without raising them.
