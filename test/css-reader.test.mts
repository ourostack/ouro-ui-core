// Web's token stylesheets change without core: the reader must read what they hold, and must refuse
// a block it cannot place, so core cannot drift from web without a red check.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fetchAgain } from "../scripts/fetch-again.mts";
import { readDeclarations } from "../src/css-reader.mts";

test("a base-layer rule that applies a token is not a token", () => {
  const css = [":root {", "  --ouro-corner-shape: squircle;", "}", "@layer base {", "  :where([data-ouro])[class*=\"rounded\"] {", "    --corner-shape: var(--ouro-corner-shape);", "    corner-shape: var(--ouro-corner-shape);", "  }", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-corner-shape"]);
});

test("a rule under @supports that sets element-level properties is not a token (web's squircle fallback, v1.3.89)", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", "@supports not (corner-shape: squircle) {", "  [data-ouro-surface] {", "    --ouro-sq-m: max(0px, calc(var(--ouro-sq-r) - var(--ouro-sq-w)));", "    display: block;", "  }", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
});

test("a Tailwind @utility that sets element-level properties is not a token (web rounded-full, v1.3.189)", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", "@utility rounded-full {", "  --corner-shape: round;", "  corner-shape: round;", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
});

test("a media query within a Tailwind @utility sets element-level properties, not tokens (web bdw, v1.3.829)", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", "@utility bdw {", "  --sq-seam: var(--sq-p, 0.6px);", "  @media (min-resolution: 2dppx) {", "    --sq-p: -0.5px;", "  }", "}", ":root {", "  --ouro-y: 2px;", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x", "--ouro-y"]);
});

test("custom properties set in keyframes are animation values, not theme tokens", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", "@keyframes ouro-reveal {", "  from {", "    --ouro-inset: 1px;", "  }", "  to {", "    --ouro-inset: 0;", "  }", "}", "@layer utilities {", "  @keyframes ouro-fade {", "    50% {", "      --ouro-inset: 2px;", "    }", "  }", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
});

test("one of Ouro's own classes that sets element-level properties is not a token (web's static skip link, v1.3.204)", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", ".ouro-skip-link {", "  --corner-shape: var(--ouro-corner-shape);", "  corner-shape: var(--ouro-corner-shape);", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
});

test("a container style query that sets element-level properties is not a token (web's capsule clip, v1.3.444)", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", "@container style(--corner-shape: superellipse(1.05)) {", "  [data-ouro-squircle] > [data-ouro-surface] {", "    --ouro-sq-o: 0 0;", "  }", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
});

test("a bare :root in the base layer follows the screen and is not a token, and its :root, .dark is (web's stroke rounding)", () => {
  const css = ["@layer base {", "  :root, .dark {", "    --ouro-x: 1px;", "  }", "  :root {", "    --ouro-sf: round(100%, 1px);", "  }", "  @media (min-resolution: 2dppx) {", "    :root {", "      --ouro-sf: round(100%, 0.5px);", "    }", "  }", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
});

test("a custom property in any other block is refused, naming the block", () => {
  assert.throws(() => readDeclarations(".other {\n  --x: 1;\n}"), /--x sits in a block with no colour mode: \.other/);
  assert.throws(() => readDeclarations("@media print {\n  .a {\n    --x: 1;\n  }\n}"), /no colour mode/);
});

test("the reader reads every token stylesheet of web's latest release", async (t) => {
  const { webRepo, files } = JSON.parse(await readFile(new URL("../parity.json", import.meta.url), "utf8")) as { webRepo: string; files: Record<string, string> };
  const headers = { accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const latest = await fetch(`https://api.github.com/repos/${webRepo}/releases/latest`, { headers }).catch(() => null);
  if (!latest?.ok) return t.skip("web's latest release could not be read (offline or rate limited)");
  const tag = ((await latest.json()) as { tag_name: string }).tag_name;
  for (const path of Object.values(files)) {
    const response = await fetchAgain(`https://raw.githubusercontent.com/${webRepo}/${tag}/${path}`);
    assert.ok(response.ok, `${path} at ${tag}: HTTP ${response.status}`);
    const text = await response.text();
    assert.doesNotThrow(() => readDeclarations(text), `${path} at ${tag}: add it to src/css-reader.mts and rerun pnpm tokens:import`);
  }
});

test("a comment that spans lines is prose, though a wrapped line begins with a property's name (web's ouro-base.css, v1.3.270)", () => {
  const css = [":root {", "  /* shadcn init writes shadcn's own", "     --radius-* steps into an app's theme, and shadcn add never replaces a variable the app has, so", "     Ouro's corners use their own steps. */", "  --ouro-x: 1px;", "  /* one line */", "  --ouro-y: 2px;", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x", "--ouro-y"]);
});

test("a transition spanning lines can name a custom property without declaring it (web's ouro-base.css, v1.3.829)", () => {
  const css = [":root {", "  --ouro-x: 1px;", "}", "@utility press {", "  transition:", "    scale var(--ouro-duration-press) var(--ouro-ease-out),", "    opacity var(--ouro-duration-fast) ease,", "    --ouro-state var(--ouro-state-duration, var(--ouro-duration-fast)) ease;", "}", ":root {", "  --ouro-y: 2px;", "}"].join("\n");
  const result = readDeclarations(css);
  assert.deepEqual(result.lines, css.split("\n"));
  assert.deepEqual(result.declarations.map(({ line, name, value }) => ({ line, name, value })), [
    { line: 1, name: "--ouro-x", value: "1px" },
    { line: 10, name: "--ouro-y", value: "2px" },
  ]);
});

test("a multiline value ends at its semicolon, including after a comment", () => {
  const css = [":root {", "  transition: opacity 1s ease,", "    --first 1s ease,", "    /* state transitions */", "    --second 2s ease; /* done */", "  --ouro-x: 1px;", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.name), ["--ouro-x"]);
  assert.throws(() => readDeclarations(":root {\n  transition: opacity 1s;\n  --broken value;\n}"), /a custom property this reader cannot split/);
});

test("a :root rule under @supports overrides a token for an engine and is not a second value of it (web's --ouro-corner-fallback)", () => {
  const css = [":root {", "  --ouro-corner-fallback: 1;", "}", "@supports not (corner-shape: squircle) {", "  :root {", "    --ouro-corner-fallback: 0.7;", "  }", "}"].join("\n");
  assert.deepEqual(readDeclarations(css).declarations.map((d) => d.value), ["1"]);
});
