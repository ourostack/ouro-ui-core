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

## Verify

In the web kit checkout, run `node feel/settled.mts --story <component>` using the component's story name, and inspect its report and any unsettled entries. See [the runner](https://github.com/ourostack/ouro-ui/blob/main/feel/settled.mts) for options. This is a limited post-settle box check, not a substitute for the interaction review or an app-route test. Run the target app's relevant tests and compare performance and bundle budgets without raising them.
