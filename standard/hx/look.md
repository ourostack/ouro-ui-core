# An app's look is chosen once

An app described once and drawn on the web, Android and iPhone has one look, in one file beside that description. Each platform's theme is made from it, so none is picked by hand and none can quietly differ.

This is for apps drawn with [an app's own screens](../../docs/decisions/2026-12-29-screen-components.md). An app on one platform sets its theme the way that kit says.

## Why

The first page made this way was Pearl on the phones and grey with smaller corners on the web. The phones' code each named Pearl. The web's never did, so it kept the starter colours `shadcn init` writes. The three kits also differ when nobody picks: Apple's and Android's draw Pearl, and web draws whatever the app's stylesheet says. The page's own checks passed, because each platform's was about that platform, and nothing compared a picture with the look it should have.

## The file

```json
{ "theme": "pearl" }
```

`theme` is one of Ouro HX's: `pearl`, `abyss`, `brass`, `chart`, `cookbook` or `coral`. An app with a look of its own starts from the nearest and says what it changes:

```json
{
  "theme": "coral",
  "radius": 20,
  "control-radius": 9999,
  "font-heading": ["Avenir Next", "ui-rounded", "system-ui"],
  "light": { "background": "#fcf5eb", "primary": "#71421d", "primary-foreground": "#fcf5eb" },
  "dark": { "background": "#1e140e", "primary": "#d9a272", "primary-foreground": "#24160d" }
}
```

- Colours have the names shadcn's variables have, without `--`, and each is given for light and for dark.
- `radius` and `control-radius` are in pixels, points and dp. A control radius of half a control's height or more makes it a capsule.
- `font-heading` names fonts, the one to try first at the front. The app still has to ship them. Body text keeps each platform's own font.

## Making each platform's theme

Download `ouro-look.mts` from a [core release](https://github.com/ourostack/ouro-ui-core/releases) and run it with Node 22.18 or later when each platform builds:

```sh
node ouro-look.mts write look.json --web web/src/look.css
node ouro-look.mts write look.json --swift ios/Sources/Look.swift
node ouro-look.mts write look.json --kotlin android/app/src/main/kotlin/com/example/Look.kt --package com.example
```

| Platform | What the app says |
|---|---|
| Web | `@import "./look.css";` in the stylesheet that imports Tailwind. It wins over the starter colours. Take `--font-heading` out of that stylesheet's own `@theme`, which would win over it. |
| Apple | `.ouroTheme(.app)` on the root |
| Android | `OuroTheme(AppLook) { … }` round the content |

Leave what it makes out of git, as you would any build's output. A platform that skips the step then doesn't build, because its look isn't there.

Android draws the colours and `radius`. It has no heading font or control corners of an app's own yet, and the command says so when a look sets them. Windows isn't made yet.

## Seeing it

After a platform takes its pictures, in light and in dark:

```sh
node ouro-look.mts seen look.json web/pictures/*.png
```

It fails when a picture's page isn't the look's background, when the look's `primary` is nowhere in it, or when none of them is light or none is dark. So give it a screen with something in the main colour, such as a button. It reads two colours, because everything else comes from the same file. It doesn't compare layout, fonts or corners: people and [the same-screen reading](same-screen.md) do that.

## Prior art

- shadcn's [`registry:theme`](https://ui.shadcn.com/docs/registry/registry-item-json#cssvars): **borrow** its shape, colours by variable name under `light` and `dark`.
- Core's [token pipeline](../../docs/decisions/2026-11-03-token-pipeline.md): **borrow** its layering, a theme that sets only what it changes, and its rule that each platform gets its own native file. Its DTCG format is for core's tokens. A look is written by hand, so it's plainer.
- [Style Dictionary](https://styledictionary.com/) and [Terrazzo](https://terrazzo.app/): **ignore** here. Either could write the three files, but each app would need its own set-up and formats to match the kits' types.
- Picture comparison against a saved baseline: **ignore** for this. It asks whether a picture changed, and the first picture was already wrong.
