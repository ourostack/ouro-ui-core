---
name: break-ui
description: Stress an Ouro interface with realistic content and inputs, then report reproducible craft failures.
---

# Break an Ouro UI

Read [Ouro's motion and craft standard](https://github.com/ourostack/ouro-ui-core/blob/main/standard/hx/motion-craft.md) and the target app's instructions. Use made-up data and a local fixture or existing development controls; do not change production data.

1. Exercise empty, loading, error and crowded states; long unbroken and translated text, large numbers, missing images, large text, narrow windows and dark mode. Check clipping, overlapping chrome, focus visibility and reachability.
2. Use keyboard, pointer, touch where available and reduced motion. Rapidly reverse gestures and repeat actions; check that instant keyboard actions stay instant and that focus follows the result.
3. Record each failure's route or story, data, viewport, input sequence, rule id, expected and actual behavior, and screenshot or recording. Distinguish a measured result from review-only judgment.
4. Add a focused regression fixture when fixing a failure; remove temporary stress data from production paths.

## Verify

In the web kit checkout, run `node feel/settled.mts --story <component>` and inspect the report and unsettled entries; [the runner](https://github.com/ourostack/ouro-ui/blob/main/feel/settled.mts) checks only selected story controls after settling. Check app routes, occlusion and clipping manually until their dedicated Feel checks ship. Run the target's relevant tests with the original stress case, without weakening gates or budgets.
