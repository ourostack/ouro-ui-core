// An app's look, chosen once. One small file beside the app's shared description names a theme and, where the app has a
// look of its own, the colours, corners and heading font it changes. This writes web's CSS, Android's Kotlin and Apple's
// Swift from it, and says whether each platform's pictures show it. The page is standard/hx/look.md.
//
// Apps run the released copy, `ouro-look.mts`, which holds every theme's values and needs only Node, so this imports
// nothing but node: modules.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

type Modes<T> = { light: T; dark: T };

export interface LookThemes {
  /** The core release that holds them. */
  release: string;
  /** Every colour a look may change, by its token's name. */
  colors: readonly string[];
  themes: Record<string, {
    /** What the theme's stylesheet sets on the web. */
    css: Modes<Record<string, string>>;
    /** What a picture is read for: the page's colour and the main button's. `action` is the button's where it isn't the primary. */
    seen: Modes<{ background: string; primary: string; action?: string }>;
  }>;
}

/** The build fills this in (src/look-release.mts). */
const BUILT: LookThemes = { release: "", colors: [], themes: {} };

export interface Look {
  theme: string;
  light: Record<string, string>;
  dark: Record<string, string>;
  /** Corners, in pixels on the web, points on Apple and dp on Android. */
  radius?: number;
  controlRadius?: number;
  /** The heading's font families, most preferred first. */
  heading?: string[];
}

const KEYS = ["theme", "light", "dark", "radius", "control-radius", "font-heading"];
const isColors = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Reads a look, or throws with everything that's wrong with it. */
export function readLook(text: string, built: LookThemes = BUILT): Look {
  const file = JSON.parse(text) as Record<string, unknown>;
  const wrong: string[] = [];
  const names = Object.keys(built.themes);
  if (!names.includes(file.theme as string)) wrong.push(`"theme" is ${JSON.stringify(file.theme)}. Fix: ${names.join(", ")}.`);
  for (const key of Object.keys(file)) if (!KEYS.includes(key) && key !== "$schema") wrong.push(`"${key}" isn't part of a look. Fix: ${KEYS.join(", ")}.`);
  const colors = (mode: "light" | "dark") => {
    const given = file[mode] ?? {};
    if (!isColors(given)) {
      wrong.push(`"${mode}" isn't a list of colours by name.`);
      return {};
    }
    for (const [name, value] of Object.entries(given)) {
      if (!built.colors.includes(name)) wrong.push(`${mode} "${name}" isn't a colour. Fix: ${built.colors.join(", ")}.`);
      if (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value)) wrong.push(`${mode} "${name}" is ${JSON.stringify(value)}. Fix: write it as #rrggbb.`);
    }
    return given as Record<string, string>;
  };
  const [light, dark] = [colors("light"), colors("dark")];
  if ((light.primary || light["primary-foreground"]) && built.themes[file.theme as string]?.seen.light.action) wrong.push(`${file.theme}'s main button has a colour that isn't its "primary", so a look can't change it. Fix: start from another theme.`);
  // A colour changed in one mode alone would leave the theme's own beside it in the other.
  for (const [mode, has, other] of [["dark", dark, light], ["light", light, dark]] as const) {
    for (const name of Object.keys(other)) if (!(name in has)) wrong.push(`"${name}" has no ${mode} colour. Fix: give it one in both.`);
  }
  for (const key of ["radius", "control-radius"]) {
    const value = file[key];
    if (value !== undefined && !(typeof value === "number" && value >= 0)) wrong.push(`"${key}" is ${JSON.stringify(value)}. Fix: a number from 0.`);
  }
  const heading = file["font-heading"];
  if (heading !== undefined && !(Array.isArray(heading) && heading.length > 0 && heading.every((f) => typeof f === "string" && /^[\w -]+$/.test(f)))) {
    wrong.push(`"font-heading" is ${JSON.stringify(heading)}. Fix: a list of font names, the one to try first at the front.`);
  }
  if (wrong.length) throw new Error(wrong.join("\n"));
  return {
    theme: file.theme as string,
    light,
    dark,
    ...(file.radius === undefined ? {} : { radius: file.radius as number }),
    ...(file["control-radius"] === undefined ? {} : { controlRadius: file["control-radius"] as number }),
    ...(heading === undefined ? {} : { heading: heading as string[] }),
  };
}

const made = (built: LookThemes) => `Made from the app's look by Ouro UI core ${built.release}'s ouro-look.mts. Don't edit it: change the look and run that again.`;
const camel = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
const decimal = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(Math.round(x * 10000) / 10000));
const changes = (look: Look) => Object.keys(look.light).length > 0;

/** The web's stylesheet: shadcn's variables, as `ouro-theme` sets them, for any theme or an app's own look. */
export function webLook(look: Look, built: LookThemes = BUILT): string {
  const { css } = built.themes[look.theme]!;
  const own = (mode: "light" | "dark") => Object.fromEntries(Object.entries(look[mode]).map(([name, value]) => [`--${name}`, value.toLowerCase()]));
  const generic = /^(?:-apple-system|BlinkMacSystemFont|(?:ui-)?(?:sans-serif|serif|monospace|rounded)|system-ui|cursive)$/;
  const shape = {
    ...(look.radius === undefined ? {} : { "--radius": `${look.radius / 16}rem` }),
    ...(look.controlRadius === undefined ? {} : {
      "--ouro-control-radius": `${look.controlRadius}px`,
      // A capsule's corner, as Cookbook draws it. No control is 200 pixels tall.
      "--ouro-control-corner-shape": look.controlRadius >= 100 ? "superellipse(1.05)" : "var(--ouro-corner-shape)",
    }),
    ...(look.heading === undefined ? {} : { "--font-heading": look.heading.map((f) => (generic.test(f) ? f : `"${f}"`)).join(", ") }),
  };
  const block = (selector: string, values: Record<string, string>) => `${selector} {\n${Object.entries(values).map(([name, value]) => `  ${name}: ${value};\n`).join("")}}\n`;
  // Fontsource's variable fonts, which `shadcn init` installs, are called "Geist Variable" and so on.
  const fontsource = (value: string) => value.replace(/"([^"]+)"/g, (all, name: string) => (name.endsWith(" Variable") ? all : `"${name} Variable", ${all}`));
  // A theme may set its corners and fonts in both modes, so the app's go in both.
  const values = (mode: "light" | "dark") => Object.fromEntries(Object.entries({ ...css[mode], ...own(mode), ...shape }).map(([name, value]) => [name, name.startsWith("--font-") ? fontsource(value) : value]));
  return `/* ${made(built)} */

@theme inline {
  --font-heading: var(--font-heading);
}

/* Each selector is doubled so that the look wins over the starter colours \`shadcn init\` leaves in the app's own stylesheet. */
${block(":root:root", values("light"))}
${block(".dark.dark", values("dark"))}`;
}

/** `OuroTheme.app`, for `.ouroTheme(.app)`. */
export function swiftLook(look: Look, built: LookThemes = BUILT): string {
  const colour = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => decimal(parseInt(hex.slice(at, at + 2), 16) / 255));
    return `Color(.sRGB, red: ${r}, green: ${g}, blue: ${b}, opacity: 1.0) /* ${hex.toLowerCase()} */`;
  };
  const colors = (mode: "light" | "dark") =>
    changes(look) ? `OuroColors(\n${built.colors.map((c) => `                ${camel(c)}: ${look[mode][c] ? colour(look[mode][c]!) : `base.${mode}.${camel(c)}`}`).join(",\n")}\n            )` : `base.${mode}`;
  const plain = !changes(look) && look.radius === undefined && look.controlRadius === undefined && look.heading === undefined;
  return `// ${made(built)}
import OuroHX
import SwiftUI

extension OuroTheme {
    /// The app's look.
    static let app: OuroTheme = ${plain ? `OuroTokens.theme(.${look.theme})` : `{
        let base = OuroTokens.theme(.${look.theme})
        return OuroTheme(
            name: base.name,
            light: ${colors("light")},
            dark: ${colors("dark")},
            radius: ${look.radius === undefined ? "base.radius" : decimal(look.radius)},
            extras: base.extras,
            heading: ${look.heading === undefined ? "base.heading" : JSON.stringify(look.heading)},
            controlRadius: ${look.controlRadius === undefined ? "base.controlRadius" : decimal(look.controlRadius)}
        )
    }()`}
}
`;
}

/** `AppLook`, for `OuroTheme(AppLook) { … }`. */
export function kotlinLook(look: Look, packageName: string, built: LookThemes = BUILT): string {
  const colors = (mode: "light" | "dark") =>
    `${mode} = it.${mode}.copy(\n${Object.entries(look[mode]).map(([name, hex]) => `            ${camel(name)} = Color(0xFF${hex.slice(1).toUpperCase()}),\n`).join("")}        )`;
  const parts = [...(changes(look) ? [colors("light"), colors("dark")] : []), ...(look.radius === undefined ? [] : [`radius = ${decimal(look.radius).replace(/\.0$/, "")}.dp`]), ...(look.controlRadius === undefined ? [] : [`controlRadius = ${decimal(look.controlRadius).replace(/\.0$/, "")}.dp`]), ...(look.heading === undefined ? [] : [`heading = listOf(${look.heading.map((f) => JSON.stringify(f)).join(", ")})`])];
  const imports = [...(changes(look) ? ["androidx.compose.ui.graphics.Color"] : []), ...(look.radius === undefined && look.controlRadius === undefined ? [] : ["androidx.compose.ui.unit.dp"]), "bot.ouro.ui.hx.tokens.OuroTheme", "bot.ouro.ui.hx.tokens.OuroThemeName", "bot.ouro.ui.hx.tokens.OuroTokens"];
  return `// ${made(built)}
package ${packageName}

${imports.map((name) => `import ${name}`).join("\n")}

/** The app's look. Every platform's is made from the same file. */
val AppLook: OuroTheme = OuroTokens.theme(OuroThemeName.${capital(look.theme)})${parts.length ? `.let {
    it.copy(
${parts.map((part) => `        ${part},\n`).join("")}    )
}` : ""}
`;
}

/** How often each colour is in a PNG, by its 0xRRGGBB. See-through is left out. */
export function colorsIn(png: Uint8Array): { size: number; counts: Map<number, number> } {
  const bytes = Buffer.from(png);
  if (bytes.readUInt32BE(0) !== 0x89504e47) throw new Error("isn't a PNG");
  const [width, height, depth, type, interlace] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20), bytes[24]!, bytes[25]!, bytes[28]!];
  const channels = { 2: 3, 3: 1, 6: 4 }[type];
  if (depth !== 8 || !channels || interlace) throw new Error("is a kind of PNG this doesn't read. Fix: save it with 8 bits a colour and no interlacing, as screenshots are");
  const data: Buffer[] = [];
  let palette: Buffer | undefined;
  for (let at = 8; at < bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const kind = bytes.toString("latin1", at + 4, at + 8);
    if (kind === "IDAT") data.push(bytes.subarray(at + 8, at + 8 + length));
    if (kind === "PLTE") palette = bytes.subarray(at + 8, at + 8 + length);
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const row = width * channels;
  const counts = new Map<number, number>();
  let above = Buffer.alloc(row);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]!;
    const line = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let x = 0; x < row; x++) {
      const left = x < channels ? 0 : line[x - channels]!;
      const up = above[x]!;
      const corner = x < channels ? 0 : above[x - channels]!;
      if (filter === 1) line[x]! += left;
      else if (filter === 2) line[x]! += up;
      else if (filter === 3) line[x]! += (left + up) >> 1;
      else if (filter === 4) {
        const [byLeft, byUp, byCorner] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        line[x]! += byLeft <= byUp && byLeft <= byCorner ? left : byUp <= byCorner ? up : corner;
      }
    }
    for (let x = 0; x < row; x += channels) {
      if (channels === 4 && line[x + 3] !== 255) continue;
      const at = type === 3 ? line[x]! * 3 : x;
      const from = type === 3 ? palette! : line;
      const color = (from[at]! << 16) | (from[at + 1]! << 8) | from[at + 2]!;
      counts.set(color, (counts.get(color) ?? 0) + 1);
    }
    above = line;
  }
  return { size: width * height, counts };
}

const hexOf = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

/** Whether two colours are the same. A phone's screenshot can be a step or two out. */
const same = (a: number, b: number) => [16, 8, 0].every((shift) => Math.abs(((a >> shift) & 255) - ((b >> shift) & 255)) <= 3);
const number = (hex: string) => parseInt(hex.slice(1), 16);

/** Where pictures of the app don't show its look. Each is mostly page, and one in light and one in dark has a main button at rest: a held or hovered one is another shade. */
export function unseen(look: Look, pictures: { name: string; png: Uint8Array }[], built: LookThemes = BUILT): string[] {
  const wrong: string[] = [];
  const shown = { light: [] as string[], dark: [] as string[] };
  const buttons = new Set<string>();
  const colors = (mode: "light" | "dark") => ({ ...built.themes[look.theme]!.seen[mode], ...look[mode] });
  const button = (mode: "light" | "dark") => [colors(mode).action, colors(mode).primary].filter((c) => c !== undefined);
  for (const { name, png } of pictures) {
    let read: ReturnType<typeof colorsIn>;
    try {
      read = colorsIn(png);
    } catch (error) {
      wrong.push(`${name} ${(error as Error).message}.`);
      continue;
    }
    const most = [...read.counts].sort((a, b) => b[1] - a[1]).map(([color]) => color);
    // An app may look the same in both, so a picture can count for both.
    const modes = (["light", "dark"] as const).filter((mode) => same(most[0] ?? 0, number(colors(mode).background)));
    if (!modes.length) {
      wrong.push(`${name}: its page is ${hexOf(most[0] ?? 0)}. The look's is ${colors("light").background} in light and ${colors("dark").background} in dark.`);
      continue;
    }
    for (const mode of modes) {
      const drawn = [...read.counts].reduce((sum, [color, count]) => sum + (button(mode).some((hex) => same(color, number(hex))) ? count : 0), 0);
      if (drawn >= read.size * 0.0005) buttons.add(mode);
      shown[mode].push(`${name}: after the page, what it has most of is ${most.slice(1, 4).map(hexOf).join(", ")}.`);
    }
  }
  for (const mode of ["light", "dark"] as const) {
    if (shown[mode].length && !buttons.has(mode)) wrong.push(`The main button's colour in ${mode}, ${button(mode).join(" or ")}, isn't in any of these:`, ...shown[mode]);
    if (!shown[mode].length && !wrong.length) wrong.push(`None of the pictures is ${mode}. Fix: give one of each.`);
  }
  return wrong;
}

const USAGE = `Usage:
  node ouro-look.mts write <look.json> [--web look.css] [--swift Look.swift] [--kotlin Look.kt --package com.example.app]
  node ouro-look.mts seen <look.json> <picture.png>...`;

function run([command, file, ...rest]: string[]): void {
  if (!file || (command !== "write" && command !== "seen") || rest.length === 0) throw new Error(USAGE);
  let look: Look;
  try {
    look = readLook(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}:\n${(error as Error).message}`);
  }
  if (command === "seen") {
    const wrong = unseen(look, rest.map((name) => ({ name, png: readFileSync(name) })));
    if (wrong.length) throw new Error(`These don't show the look in ${file}:\n${wrong.join("\n")}\nFix: have this platform draw with what "write" makes from it.`);
    console.log(`All ${rest.length} pictures show the look in ${file}.`);
    return;
  }
  const to = new Map<string, string>();
  for (let i = 0; i < rest.length; i += 2) {
    if (!["--web", "--swift", "--kotlin", "--package"].includes(rest[i]!) || !rest[i + 1]) throw new Error(USAGE);
    to.set(rest[i]!, rest[i + 1]!);
  }
  if (to.has("--kotlin") !== to.has("--package")) throw new Error(USAGE);
  const write = (flag: string, make: () => string) => {
    const path = to.get(flag);
    if (!path) return;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, make());
    console.log(path);
  };
  write("--web", () => webLook(look));
  write("--swift", () => swiftLook(look));
  write("--kotlin", () => kotlinLook(look, to.get("--package")!));
  if (to.has("--kotlin") && look.theme === "cookbook") {
    console.error("Android's main button is Cookbook's primary, not the darker colour web and Apple give it.");
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
