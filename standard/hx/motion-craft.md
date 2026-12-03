# Ouro HX: motion and craft

This is the shared bar for interfaces built with Ouro HX, on every platform. It is a design contract, not evidence that an app passes it. Use [the tokens](../../tokens/ouro.tokens.json), [component claims](components.md), and [Ouro Feel](../feel/feel.md) with it. When a platform cannot meet a rule, record the deviation and its reason rather than silently treating it as conforming.

## Rules

An instant keyboard action is one whose result should be immediately available, such as typing, moving a selection, navigating a menu or invoking a shortcut. An animated pointer transition is not a reason to delay its keyboard equivalent.

| Id | Rule | Coverage |
| --- | --- | --- |
| `MC-01` | Animate only to explain a change, preserve spatial context or acknowledge an intentional action; remove motion that serves none of these. Frequent actions should not accumulate waiting time. | Review-only |
| `MC-02` | Never animate an instant keyboard action or delay its result for a transition. Focus, selection, text and the action's usable result appear immediately. | Review-only |
| `MC-03` | Respect reduced-motion settings on every platform: remove spatial travel, scaling and bounce; make the result immediate or use a restrained opacity change without delaying use. Preserve the same outcome, focus and information. | Review-only |
| `MC-04` | Choose duration and easing from the tokens below for the role, not a local magic number. Use the shortest suitable duration; do not make a frequently used control wait for decoration. | Review-only |
| `MC-05` | A container carries its content, clipping and shadow together; do not let the content arrive late or escape the container. Sequence independent elements only when their relationship becomes clearer. | Review-only |
| `MC-06` | While dragging, map the surface to the pointer or finger 1:1, without an easing or a delayed chase. Resolve the release using position and velocity; reversing or interrupting motion must not snap to an old endpoint. | Review-only |
| `MC-07` | Make an in-flight transition interruptible and reversible from its current visible state. Keep controls responsive and accessible throughout; never use animation completion as the only way to commit an essential action. | Review-only |
| `MC-08` | Animate compositor-friendly transforms and opacity only; do not animate layout, paint-heavy effects or per-frame application state. Verify in the target renderer: a property name alone does not guarantee compositing. | Review-only |
| `MC-09` | Once an interaction settles, nothing moves or resizes without new input. Reserve space for late content and fonts, and keep the reader's anchor when content is inserted. | [Feel: settled-stillness](https://github.com/ourostack/ouro-ui/blob/544ef01eea0c229ad58883264168e5407f67f390/feel/settled.mts); review other interactions and late content |
| `MC-10` | Keep content, focus indicators and touch targets within their intended bounds, including during motion, at narrow widths and large text sizes; avoid accidental clipping. | Review-only |
| `MC-11` | Keep essential content and controls visible and reachable; overlays and persistent chrome must not obscure the task or consume its usable space. | Review-only |
| `MC-12` | Give loading, empty, error and long-content states the same care as the ideal state. Do not mask a layout jump with a fade. | Review-only |
| `MC-13` | Match movement to the originating control and destination. Entrances and exits should read as one coherent spatial relationship, not unrelated effects. | Review-only |
| `MC-14` | Prefer one clear focal action, quiet supporting details and consistent alignment and spacing. Remove decoration that competes with the content or makes a common task slower. | Review-only |
| `MC-15` | Check light and dark appearances, input methods, actual platform conventions and real content. A polished static screenshot is not enough: inspect the interaction at normal speed and frame by frame. | Review-only |
| `MC-16` | Do not add a dependency, permanent compositing layer or longer budget merely to make motion pass. Measure before and after, and fix the source of a regression rather than raising a ceiling. | Review-only |

### What the check proves

Web's [settled-stillness check](https://github.com/ourostack/ouro-ui/blob/544ef01eea0c229ad58883264168e5407f67f390/feel/settled.mts) exercises selected story controls and samples boxes after motion settles. Its [probe](https://github.com/ourostack/ouro-ui/blob/544ef01eea0c229ad58883264168e5407f67f390/feel/fixture/settled.tsx) excludes endless animations, samples for 300 ms and cannot cover every input, late update or app route. Inspect its report, including anything that never settled, rather than treating a passing exit code as proof of all stillness.

Feel's [`history-prepend` scenario](../feel/feel.md#scenarios) measures reader-anchor movement and blank frames for a message list; it is not a general layout check. Chrome budget and occlusion, general bounds and clipping, and motion-conformance checks are not yet represented by a named check in the inspected [web Feel tree](https://github.com/ourostack/ouro-ui/tree/544ef01eea0c229ad58883264168e5407f67f390/feel). Until they ship, review those rules and retain reproducible evidence; do not claim a planned check passed.

## Motion tokens

The [source](../../tokens/ouro.tokens.json) defines durations in milliseconds: `ouro.duration.press` (160), `ouro.duration.fast` (150), `ouro.duration.base` (200), `ouro.duration.draw` (240), `ouro.duration.slow` (300), `ouro.duration.sheet` (500) and `ouro.duration.bounce` (650). Their descriptions identify intended uses; the longer sheet and message-bubble treatments are not defaults for other controls.

Use `ouro.ease.out` for entry and exit, `ouro.ease.in-out` for movement already on screen, and `ouro.ease.drawer` for sheets. The existing `ouro.ease.bounce` and `ouro.duration.bounce` describe the message-bubble treatment, not a general-purpose spring. The older `ouro.ease.spring` and `ouro.spring.duration` are accompanied by `ouro.spring.visual-duration` and `ouro.spring.bounce` for native renderers; [web's template](../../templates/web/ouro-base.css) marks that spring as retiring. Do not revive it for new work.

Additional shared spring presets need a web-first release and parity pin under the [token rules](../../AGENTS.md#tokens). Until then, do not invent cross-platform preset values or claim that a web CSS curve and a native spring are identical. A gesture that needs a spring should preserve continuity and document its platform-specific choice.

## Prior art

We borrow ideas, never wording, from the named design-engineering material. The [complete inventory and disposition](motion-craft-prior-art.md) records every skill and both cheat sheets, including specific reasons for work that belongs in a platform repository or a different standard.
