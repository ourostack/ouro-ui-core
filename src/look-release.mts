// The released ouro-look.mts: src/look.mts with every theme's values in it, so that an app needs no other file.
import { readFile } from "node:fs/promises";
import { APPLE_COLORS } from "./apple.mts";
import { dtcgToRgba, rgbaToHex } from "./color.mts";
import type { DtcgColor } from "./css-value.mts";
import type { LookThemes } from "./look.mts";
import { layered, resolve, THEMES } from "./tokens.mts";
import { renderWeb } from "./web.mts";

const EMPTY = 'const BUILT: LookThemes = { release: "", colors: [], themes: {} };';

/** What a theme's stylesheet sets in each mode, without the body font, which kits leave to the platform. */
function setIn(css: string): { light: Record<string, string>; dark: Record<string, string> } {
  const out = { light: {} as Record<string, string>, dark: {} as Record<string, string> };
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/^((?::root|\.dark)[^{}]*)\{([^{}]*)\}/gm)) {
    for (const [, name, value] of body!.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
      if (name === "--font-sans" || name === "--font-mono") continue;
      if (selector!.includes(":root")) out.light[name!] = value!.trim();
      if (selector!.includes(".dark")) out.dark[name!] = value!.trim();
    }
  }
  return out;
}

export async function lookThemes(release: string): Promise<LookThemes> {
  const web = await renderWeb();
  const themes: LookThemes["themes"] = {};
  for (const theme of THEMES) {
    const tokens = await resolve(await layered(theme));
    const hex = (id: string, mode: "light" | "dark") => rgbaToHex(dtcgToRgba(tokens.get(id)![mode] as DtcgColor));
    // Cookbook's main button is its own `sj-action`, as Apple's kit reads it too (OuroTheme.action).
    const seen = (mode: "light" | "dark") => ({ background: hex("background", mode), primary: hex("primary", mode), ...(tokens.has("sj-action") ? { action: hex("sj-action", mode) } : {}) });
    themes[theme] = { css: setIn(web.get(`web/themes/${theme}.css`)!), seen: { light: seen("light"), dark: seen("dark") } };
  }
  return { release, colors: APPLE_COLORS, themes };
}

export async function renderLook(release: string): Promise<string> {
  const source = await readFile(new URL("look.mts", import.meta.url), "utf8");
  if (source.split(EMPTY).length !== 2) throw new Error("src/look.mts no longer has the line the build fills in. Fix: EMPTY in src/look-release.mts.");
  const [before, after] = source.split(EMPTY) as [string, string];
  return `${before}const BUILT: LookThemes = ${JSON.stringify(await lookThemes(release), null, 1)};${after}`;
}
