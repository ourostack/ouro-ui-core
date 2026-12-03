---
name: fix-layout-shift
description: Diagnose and fix unexplained layout movement in an Ouro app without hiding it with animation.
---

# Fix Ouro layout shift

Read [Ouro's motion and craft standard](https://github.com/ourostack/ouro-ui-core/blob/main/standard/hx/motion-craft.md) and the target app's instructions.

1. Record the route or story, viewport, input, before/after positions and timing. Reproduce at narrow and wide sizes, with cold loading, slow content and large text where applicable.
2. Identify the moving element and the upstream cause: late font or image dimensions, content insertion, scroll anchoring, changed chrome or an animation ending in a different layout. Separate deliberate user-driven motion from unexplained movement.
3. Fix the cause: reserve actual space, preserve the reader's anchor or make final and animated geometry agree. Do not conceal a shift with a fade, hard-code a content height that clips, or loosen a budget.
4. Add a regression case for the failing interaction or data and keep before/after evidence.

## Verify

In the web kit checkout, run `node feel/settled.mts --story <component>` and inspect the report, including unsettled entries; [the runner](https://github.com/ourostack/ouro-ui/blob/main/feel/settled.mts) describes its scope. For message history, also use the existing [history-prepend scenario](https://github.com/ourostack/ouro-ui-core/blob/main/standard/feel/feel.md#scenarios). Exercise the affected app route and delayed updates separately: the story check does not cover every route or late arrival. Run the target's regression tests and compare the original reproduction.
