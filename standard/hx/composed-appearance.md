# A card, a heading and a badge drawn from one tree

The same tree uses the same base sizes and colour roles on every kit. These are rendering rules, not new tree properties: a sender cannot choose a card's radius, a heading's font size or a badge's fill.

## Card

A composed `Card` draws the outline, `md` form of [the card spec](components/card.spec.json): 24 points of padding and the theme's `xl` corner. That corner is `radius * radius-scale * 1.4`, with a scale of 1 when the theme sets none. Pearl's radius is 18, so its card corner is 25.2 points. A kit that has already scaled its radius does not apply the scale again. The spec's explicit `sm` form has 16 points of padding, the same corner, and is not an option in the composed tree.

A narrow phone does not silently turn a composed card into `sm`: that changes the width available to the same children and where their words wrap. A caller of the kit's own card may choose `sm` explicitly. A plain card has no frame or padding. Children still follow [the column rule](../../src/composed.mts); this does not change their alignment.

The spec records the corner-shape conventions with their reasons: web uses the theme's shape, Apple its native continuous corner, Android and Windows a native round corner. Shape is a permitted difference, not a reason to change the radius or padding.

## Heading

`Heading` uses the theme's heading font at semibold (600), and these base font sizes:

| Level | Size in points |
|---|---|
| 1 | 30 |
| 2 (the default) | 24 |
| 3 | 20 |

These are CSS pixels with a 16-pixel root on web, points at the default text size on Apple, sp at font scale 1 on Android, and effective pixels at text scale 1 on Windows. All follow the person's text-size setting; do not replace the sizes with a platform's differently sized named text styles. Font metrics and line breaking can differ with the available font; the heading still wraps and keeps its level in the accessibility tree. Apps supply their heading fonts as [the look rule](look.md) says.

The sizes adopt web's defaults, not its optional `size` API: the composed tree still has only `text` and `level`. The card's own title slot is not a composed `Heading`.

## Badge

A composed `Badge` with `tone: "neutral"` (also the default) draws [a solid secondary badge](components/badge.spec.json). Fill is `secondary`, words are `secondary-foreground`, both from the current theme and colour mode. There is no platform-specific darkening or overlay on that fill. The other composed tones keep their existing mappings; this rule does not turn their soft status badges into solid ones.

Pearl's secondary is `#f2f2f5` in light and `#2c2c2e` in dark, from [the source tokens](../../tokens/ouro.tokens.json). A solid secondary badge is quiet on purpose: distinguish it with its words and shape, not a different colour picked by the kit.

## Shared cases and proof

[The appearance case](a2ui/conformance/cases/appearance.json) resolves to one tree: a card with all three heading levels, a default-level heading and a default neutral badge. Each kit draws that tree in Pearl, light and dark, at the default text size; repeat with enlarged text to check wrapping and unchanged heading semantics. Read back padding 24, radius 25.2, heading sizes 30/24/20/24, and the badge's unmodified secondary fill. The platform's corner shape is the convention above.

Releases offer that case as `appearance.case.json`, beside `ouro-hx-a2ui-catalog.json`; a kit can draw its `expect.surfaces.appearance` tree without an A2UI adapter. The zip also holds this page and the card and badge specs.

Also draw the card spec's `titled-with-action`, `small-outline` and `plain` cases, and the badge spec's `solid-secondary` case. A kit passes when its view gives those results, not when its constants agree. Core's [composed tests](../../test/composed.test.mts) validate the shared tree and the [spec tests](../../test/hx-specs.test.mts) check the component cases against their API and accessibility contracts; neither is a picture of a kit.

Compare one screen on web, iPhone and Android before closing [the cross-kit issue](https://github.com/ourostack/ouro-ui-core/issues/386), recording any remaining difference and its reason. Windows adopts the same cases as part of its kit's work.

Adoption is requested in ourostack/ouro-ui#7908 (web), ourostack/ouro-ui-apple#966 (Apple), ourostack/ouro-ui-android#276 (Android) and ourostack/ouro-ui-windows#222 (Windows). An issue is not proof that its kit has started or passed.

## Prior art

- Web's [heading scale](https://github.com/ourostack/ouro-ui/blob/496fe59d5365343c63621c9f100359659b407ef9/registry/ouro/components/ouro/text/heading.tsx): **adopt** the three defaults, 30/24/20, without adding the standalone component's size setting to the tree.
- Core's [radius steps](../../tokens/ouro.tokens.json) and [card spec](components/card.spec.json): **adopt** `xl` and the existing 24/16 padding rather than inventing a composed-only card.
- Apple's [card](https://github.com/ourostack/ouro-ui-apple/blob/d97f8f4dd76718d23f659baa8c71e545d2dc9707/Sources/OuroHX/Components/OuroCard.swift): **borrow** its continuous corner as a native shape convention, not a different radius.
- Android's [card](https://github.com/ourostack/ouro-ui-android/blob/d8be79f70372b126a1735c7c927760122d409267/ouro-hx/src/main/kotlin/bot/ouro/ui/hx/OuroCard.kt): **borrow** its native round shape, not its base-radius corner.
- Web's [solid secondary badge](https://github.com/ourostack/ouro-ui/blob/496fe59d5365343c63621c9f100359659b407ef9/registry/ouro/components/ouro/badge/badge.tsx): **adopt** the theme's colour role unchanged.
