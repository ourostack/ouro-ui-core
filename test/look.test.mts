import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { APPLE_COLORS } from "../src/apple.mts";
import { lookThemes, renderLook } from "../src/look-release.mts";
import { kotlinLook, readLook, swiftLook, unseen, webLook } from "../src/look.mts";
import { THEMES } from "../src/tokens.mts";

const built = await lookThemes("v0.0.0");
const read = (look: unknown) => readLook(JSON.stringify(look), built);
const own = read({ theme: "coral", radius: 20, "control-radius": 9999, "font-heading": ["Avenir Next", "system-ui"], light: { primary: "#71421D" }, dark: { primary: "#d9a272" } });

/** A picture whose first rows are `rows`' colours and the rest `page`. */
function png(page: string, rows: string[] = [], { size = 40, alpha = false, filter = 0 } = {}): Uint8Array {
  const channels = alpha ? 4 : 3;
  const lines = Array.from({ length: size }, (_, y) => {
    const hex = rows[y] ?? page;
    const pixel = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).concat(alpha ? [255] : []);
    return Buffer.from(Array.from({ length: size }, () => pixel).flat());
  });
  const raw = Buffer.concat(lines.map((line, y) => {
    const above = y ? lines[y - 1]! : Buffer.alloc(line.length);
    return Buffer.from([filter, ...line.map((byte, x) => {
      const left = x < channels ? 0 : line[x - channels]!;
      const up = above[x]!;
      const corner = x < channels ? 0 : above[x - channels]!;
      const estimate = left + up - corner;
      const nearest = [left, up, corner].reduce((best, v) => (Math.abs(estimate - v) < Math.abs(estimate - best) ? v : best));
      return byte - [0, left, up, (left + up) >> 1, nearest][filter]!;
    })]);
  }));
  const chunk = (kind: string, data: Buffer) => {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0);
    out.write(kind, 4, "latin1");
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, alpha ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("a named theme is the kits' own, and web gets every value its stylesheet sets", () => {
  const pearl = read({ theme: "pearl" });
  assert.match(swiftLook(pearl, built), /static let app: OuroTheme = OuroTokens\.theme\(\.pearl\)\n/);
  assert.match(kotlinLook(pearl, "com.example", built), /^package com\.example\n[\s\S]*val AppLook: OuroTheme = OuroTokens\.theme\(OuroThemeName\.Pearl\)\n$/m);
  assert.match(webLook(pearl, built), /:root:root \{\n {2}--radius: 1\.125rem;[\s\S]*--primary: #0066cc;[\s\S]*\.dark\.dark \{[\s\S]*--primary: #2997ff;/);
  for (const theme of THEMES) {
    const { light, dark } = built.themes[theme]!.css;
    for (const name of ["--background", "--primary", "--radius", "--font-heading"]) assert.ok(light[name], `${theme} ${name}`);
    for (const name of ["--background", "--primary"]) assert.ok(dark[name], `${theme} ${name} in dark`);
  }
  assert.equal(built.themes.cookbook!.css.light["--ouro-control-radius"], "9999px");
});

test("an app's own colours, corners and heading reach every platform that draws them, over its theme's", () => {
  const css = webLook(own, built);
  for (const line of ["--primary: #71421d;", "--radius: 1.25rem;", "--ouro-control-radius: 9999px;", '--font-heading: "Avenir Next Variable", "Avenir Next", system-ui;']) assert.ok(css.split(".dark.dark")[0]!.includes(line), line);
  assert.ok(css.split(".dark.dark")[1]!.includes("--primary: #d9a272;"));
  assert.ok(css.includes(`--card: ${built.themes.coral!.css.light["--card"]};`));

  const swift = swiftLook(own, built);
  assert.match(swift, /primary: Color\(\.sRGB, red: 0\.4431, green: 0\.2588, blue: 0\.1137, opacity: 1\.0\)/);
  assert.match(swift, /radius: 20\.0,\n[\s\S]*heading: \["Avenir Next","system-ui"\],\n\s+controlRadius: 9999\.0\n/);
  assert.equal(swift.match(/base\.light\.\w+/g)!.length, APPLE_COLORS.length - 1);

  const kotlin = kotlinLook(own, "com.example", built);
  assert.match(kotlin, /light = it\.light\.copy\(\n\s+primary = Color\(0xFF71421D\),\n\s+\),\n\s+dark = it\.dark\.copy\(\n\s+primary = Color\(0xFFD9A272\),\n\s+\),\n\s+radius = 20\.dp,/);
  assert.match(kotlin, /controlRadius = 9999\.dp,\n\s+heading = listOf\("Avenir Next", "system-ui"\),/);
});

test("Android look overrides only the corners or heading supplied by the app", () => {
  const corners = kotlinLook(read({ theme: "cookbook", "control-radius": 0 }), "com.example", built);
  assert.match(corners, /import androidx\.compose\.ui\.unit\.dp/);
  assert.match(corners, /controlRadius = 0\.dp,/);
  assert.doesNotMatch(corners, /heading =|radius =/);
  const heading = kotlinLook(read({ theme: "cookbook", "font-heading": ["system-ui"] }), "com.example", built);
  assert.match(heading, /heading = listOf\("system-ui"\),/);
  assert.doesNotMatch(heading, /import androidx\.compose\.ui\.unit\.dp|controlRadius =/);
});

test("an app's corners and heading win in dark too, where its theme sets its own there", () => {
  const [light, dark] = webLook(read({ theme: "cookbook", radius: 20, "font-heading": ["Avenir Next"] }), built).split(".dark.dark") as [string, string];
  for (const part of [light, dark]) assert.ok(part.includes("--radius: 1.25rem;") && part.includes('--font-heading: "Avenir Next Variable", "Avenir Next";') && !part.includes("--radius: 0"));
  assert.match(webLook(read({ theme: "cookbook", "control-radius": 8 }), built), /--ouro-control-corner-shape: var\(--ouro-corner-shape\);/);
  assert.throws(() => read({ theme: "cookbook", light: { primary: "#000000" }, dark: { primary: "#ffffff" } }), /main button has a colour that isn't its "primary"/);
});

test("a look that a platform couldn't follow is refused, with every fault at once", () => {
  assert.throws(() => read({ theme: "perl", colour: 1, light: { primry: "#000000", primary: "red" }, radius: -1, "font-heading": 'x"; }' }), (error: Error) => {
    for (const part of ['"theme" is "perl"', '"colour" isn\'t part', '"primry" isn\'t a colour', '"primary" is "red"', '"primary" has no dark colour', '"radius" is -1', '"font-heading"']) assert.ok(error.message.includes(part), part);
    return true;
  });
});

test("a platform that misses the look is found in its pictures", () => {
  const pearl = read({ theme: "pearl" });
  const good = [{ name: "light", png: png("#ffffff", ["#0066cc", "#0066cc"]) }, { name: "dark", png: png("#000000", ["#2997ff", "#2997ff"]) }];
  assert.deepEqual(unseen(pearl, good, built), []);
  // The web page of 30 December 2026: shadcn's starter greys.
  assert.deepEqual(unseen(pearl, [{ name: "light", png: png("#ffffff", ["#171717", "#171717"]) }, { name: "dark", png: png("#0a0a0a", ["#e5e5e5"]) }], built), [
    "dark: its page is #0a0a0a. The look's is #ffffff in light and #000000 in dark.",
    "The main button's colour in light, #0066cc, isn't in any of these:",
    "light: after the page, what it has most of is #171717.",
  ]);
  assert.match(unseen(pearl, [good[0]!, good[0]!], built).join(), /None of the pictures is dark/);
  // The pointer is over the button in the second picture, as after a press.
  assert.deepEqual(unseen(pearl, [...good, { name: "reacted", png: png("#ffffff", ["#0a6dcf", "#0a6dcf"]) }], built), []);
  // An app that looks the same in light and dark.
  const one = read({ theme: "pearl", light: { background: "#ffffff", primary: "#0066cc" }, dark: { background: "#ffffff", primary: "#0066cc" } });
  assert.deepEqual(unseen(one, [good[0]!, good[0]!], built), []);
  // White cards on a grey page, with the right button: the page is still wrong.
  const cards = Array.from({ length: 12 }, () => "#ffffff");
  assert.match(unseen(pearl, [{ name: "grey", png: png("#f5f5f7", [...cards, "#0066cc", "#0066cc"]) }], built).join(), /its page is #f5f5f7/);
  // Cookbook's main button isn't its primary on web and Apple. Android's is.
  const cookbook = built.themes.cookbook!.seen;
  for (const button of ["action", "primary"] as const) assert.deepEqual(unseen(read({ theme: "cookbook" }), (["light", "dark"] as const).map((mode) => ({ name: mode, png: png(cookbook[mode].background, [cookbook[mode][button]!]) })), built), [], button);
  // An app's own colours are what's looked for, not its theme's.
  assert.ok(unseen(own, good, built).length >= 2);
});

test("a picture reads the same however it was packed, and a step or two of colour doesn't matter", () => {
  const pearl = read({ theme: "pearl" });
  const dark = { name: "dark", png: png("#000000", ["#2997ff"]) };
  for (const alpha of [false, true]) {
    for (const filter of [0, 1, 2, 3, 4]) assert.deepEqual(unseen(pearl, [{ name: "light", png: png("#fefefe", ["#111111", "#0165cd"], { alpha, filter }) }, dark], built), [], `alpha ${alpha}, filter ${filter}`);
  }
  assert.deepEqual(unseen(pearl, [{ name: "x.png", png: Buffer.from("not a picture") }], built), ["x.png isn't a PNG."]);
});

test("the released file needs nothing beside it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ouro-look-"));
  const at = (name: string) => join(folder, name);
  writeFileSync(at("ouro-look.mts"), await renderLook("v1.2.3"));
  writeFileSync(at("look.json"), '{ "theme": "abyss" }');
  execFileSync(process.execPath, [at("ouro-look.mts"), "write", at("look.json"), "--web", at("web/look.css"), "--swift", at("Look.swift"), "--kotlin", at("Look.kt"), "--package", "com.example"]);
  assert.match(readFileSync(at("web/look.css"), "utf8"), /Ouro UI core v1\.2\.3's/);
  assert.match(readFileSync(at("Look.swift"), "utf8"), /\.abyss/);
  assert.match(readFileSync(at("Look.kt"), "utf8"), /OuroThemeName\.Abyss/);
  writeFileSync(at("look.json"), JSON.stringify({ theme: "coral", "control-radius": 9999, "font-heading": ["Avenir Next", "system-ui"] }));
  const android = spawnSync(process.execPath, [at("ouro-look.mts"), "write", at("look.json"), "--kotlin", at("Look.kt"), "--package", "com.example"], { encoding: "utf8" });
  assert.equal(android.status, 0, android.stderr);
  assert.equal(android.stderr, "");
  assert.match(readFileSync(at("Look.kt"), "utf8"), /controlRadius = 9999\.dp,\n\s+heading = listOf\("Avenir Next", "system-ui"\),/);
  writeFileSync(at("grey.png"), png("#ffffff"));
  const seen = spawnSync(process.execPath, [at("ouro-look.mts"), "seen", at("look.json"), at("grey.png")], { encoding: "utf8" });
  assert.equal(seen.status, 1);
  assert.match(seen.stderr, /don't show the look/);
  assert.equal(spawnSync(process.execPath, [at("ouro-look.mts"), "write", at("look.json"), "--kotlin", at("x.kt")]).status, 1);
});
