// pnpm tokens: writes every platform's output from tokens/ into dist/.
//   dist/web/**.css               Ouro HX for web (byte-identical to web's files; see tokens:parity)
//   dist/apple/OuroTokens.swift   Ouro HX for Apple
//   dist/android/OuroTokens.kt    Ouro HX for Android (Jetpack Compose)
//   dist/windows/OuroTokens.cs    Ouro HX for Windows (WinUI 3), every theme
//   dist/windows/OuroTokens.xaml  Ouro HX for Windows: the default theme as a ResourceDictionary, with HighContrast
//   dist/swatches.html            every theme's resolved colours, to look at
//   dist/ax/apple.claims.json     Ouro AX for Apple's claim set, byte for byte from standard/ax/surfaces/
//   dist/hx/components/*.json     Ouro HX's component specs and their schema, byte for byte from standard/hx/components/
//   dist/hx/components.claims.json  Ouro HX's component claims, byte for byte from standard/hx/
//   dist/hx/ouro-replay.mts       Ouro HX's comparison of what a kit observes as it replays a spec's behaviour cases with what each case says, byte for byte from src/replay.mts, for kits and apps to vendor
//   dist/hx/replay.cases.json     the comparison's cases, which every kit's copy of it passes, byte for byte from standard/hx/
//   dist/hx/ouro-turn.mts         Ouro HX's ring and turn rule, byte for byte from src/turn.mts
//   dist/hx/turn.cases.json       the rule's cases, byte for byte from standard/hx/
//   dist/hx/reader-place.cases.json  the reader-place cases, byte for byte from standard/hx/
//   dist/hx/ouro-look.mts         writes each platform's theme from an app's one look, and checks its pictures: src/look.mts with every theme's values in it
//   dist/hx/ouro-ideas.mts        Ouro HX's idea board: how it reads its page and what it says, byte for byte from src/ideas.mts
//   dist/hx/ideas.cases.json      its words and cases, byte for byte from standard/hx/
//   dist/hx/ouro-app-host.mts     the preview app-host protocol
//   dist/hx/app-host.cases.json   its cases, byte for byte from standard/hx/
//   dist/hx/ouro-accessible-name.mts  Ouro HX's accessible-name rule, byte for byte from src/accessible-name.mts, for kits and apps to vendor
//   dist/hx/accessible-names.cases.json  the rule's cases, which every kit's copy of it passes, byte for byte from standard/hx/
//   dist/hx/ouro-same-tree.mts    Ouro HX's comparison of a case's accessibility trees across themes, light and dark, and increased contrast, byte for byte from src/same-tree.mts, for kits and apps to vendor
//   dist/hx/same-tree.cases.json  the comparison's cases, which every kit's copy of it passes, byte for byte from standard/hx/
//   dist/hx/ouro-same-screen.mts  Ouro HX's comparison of a native screen's reading with web's, and its CLI, byte for byte from src/same-screen.mts, for kits to vendor
//   dist/hx/same-screen.cases.json  that comparison's cases, which every kit's copy of it passes, byte for byte from standard/hx/
//   dist/hx/journeys/*.json       the journeys every kit runs, and web's readings of them, byte for byte from standard/hx/journeys/
//   dist/feel/feel.spec.json      Ouro Feel's spec, byte for byte from standard/feel/
//   dist/actions/ouro-actions.mts the one action model's generator, byte for byte from src/actions.mts, for apps to vendor
//   dist/actions/ouro-actions-windows.mts  the Windows projections (App Actions, the MCP bundle, OuroActions.g.cs), from src/actions-windows.mts importing ./ouro-actions.mts
//   dist/actions/ouro-actions-android.mts  the Android projection (AppFunctions, doors.json, OuroActions.kt), from src/actions-android.mts importing ./ouro-actions.mts
//   dist/actions/ouro-actions-tools.mts    the in-turn tools projection (tools.json: function tools with their Ouro AX cards), from src/actions-tools.mts importing ./ouro-actions.mts
//   dist/ax/actions.claims.json   Ouro AX's action claims, byte for byte from standard/ax/
//   dist/composed/ouro-composed.mts  Ouro's composed UI: components, consent rules, the tree and its validator, byte for byte from src/composed.mts
//   dist/composed/ouro-mcp-app.mts   the MCP Apps adapter, from src/mcp-app.mts with its imports renamed to the vendored files
//   dist/composed/ouro-chat-approval.mts  the chat adapter for approval cards (Telegram, Teams, text), from src/chat-approval.mts
//   dist/composed/ouro-chat-choice.mts    the chat adapter for choice cards of 1 to 5 options (Telegram, Teams, text) and their reader, byte for byte from src/chat-choice.mts
//   dist/composed/ouro-fluid.mts     Ouro Fluid, a surface's behaviour as data lowered to the composed tree, from src/fluid.mts with its imports renamed
//   dist/composed/ouro-fluid.js      the same with the composed module and its MCP Apps and A2UI adapters, as one plain script setting globalThis.OuroFluid
//   dist/composed/ouro-screen.mts    the parts of an app's own screens and their events (a preview), from src/screen.mts with its imports renamed
//   dist/hx/screens.cases.json       their cases, byte for byte from standard/hx/composed/screens/
//   dist/hx/fluid/                   Ouro Fluid's program schema and conformance cases, byte for byte from standard/hx/fluid/
//   dist/a2ui/ouro-a2ui.mts       the A2UI adapter, from src/a2ui.mts with its imports renamed to the vendored files
//   dist/a2ui/ouro-a2ui-catalog.mts  the catalog generator, from src/a2ui-catalog.mts with its imports renamed to the vendored files
//   dist/hx/a2ui/catalog.json     Ouro HX's A2UI catalog, byte for byte from standard/hx/a2ui/
//   dist/standard/**.md           the standard's pages, byte for byte from standard/: the rules, some of which have no claims file
//   dist/dist-manifest.json       { coreTag, files: { "dist/<path>": sha256 } }, for core-provenance.json
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { sep } from "node:path";
import { ACTIONS_VERSION } from "../src/actions.mts";
import { loadActionClaimSet } from "../src/action-claims.mts";
import { loadAppleClaimSet } from "../src/ax-claims.mts";
import { loadFeelSpec } from "../src/feel-spec.mts";
import { nameProblems } from "../src/accessible-name.mts";
import { loadHxClaimSet } from "../src/hx-claims.mts";
import { checkSpec, type ComponentSpec } from "../src/hx-specs.mts";
import { replayDifferences, type BehaviourStep, type ReplayDifference, type StepObservation } from "../src/replay.mts";
import { readScreenCases, screenResults } from "./screen-conformance.mts";
import { turnCaseDifferences, type TurnCases } from "../src/turn.mts";
import { pressCaseDifferences, type PressCases } from "../src/press.mts";
import { springCaseDifferences, type SpringCases } from "../src/spring.mts";
import { hapticsCaseDifferences, type HapticsCases } from "../src/haptics.mts";
import { gesturesCaseDifferences, type GesturesCases } from "../src/gestures.mts";
import { actionReportsCaseDifferences, runActionReportsCase, type ActionReportsCases } from "../src/action-reports.mts";
import { ideasCaseDifferences, type IdeasCases } from "../src/ideas.mts";
import { checkReferenceCases, type ReferenceCases } from "../src/app-host-reference.mts";
import { parseAppHostCases } from "../src/app-host.mts";
import { SAME_TREE_SETTINGS, caseReadings, treeDifferences, type SameTreeCase } from "../src/same-tree.mts";
import { BOX_TOLERANCE, compareScreens, journeyProblems, readingProblems, type Journey, type PlatformAllowances, type ScreenSteps } from "../src/same-screen.mts";
import { renderAndroid } from "../src/android.mts";
import { renderApple } from "../src/apple.mts";
import { renderLook } from "../src/look-release.mts";
import { renderSwatches } from "../src/swatches.mts";
import { renderWindowsCs, renderWindowsXaml } from "../src/windows.mts";
import { renderWeb } from "../src/web.mts";
import { nameRuleCopies } from "./hx-names.mts";
import { readReleaseAssets, releaseAssetProblems } from "./release-assets.mts";
import { fluidSchema, fluidScript, readCases as readFluidCases, replayCase } from "./fluid-conformance.mts";

const root = new URL("../", import.meta.url);
const { version } = JSON.parse(await readFile(new URL("package.json", root), "utf8")) as { version: string };
const tag = `v${version}`;

const files = new Map<string, string>(await renderWeb());
files.set("apple/OuroTokens.swift", await renderApple(tag));
files.set("android/OuroTokens.kt", await renderAndroid(tag));
files.set("windows/OuroTokens.cs", await renderWindowsCs(tag));
files.set("windows/OuroTokens.xaml", await renderWindowsXaml(tag));
files.set("swatches.html", await renderSwatches(tag));

// The claim set is published as written, after checking it, so a platform pins the bytes it was reviewed as.
const appleClaims = await readFile(new URL("standard/ax/surfaces/apple.claims.json", root), "utf8");
loadAppleClaimSet(JSON.parse(appleClaims));
files.set("ax/apple.claims.json", appleClaims);
const hxClaims = await readFile(new URL("standard/hx/components.claims.json", root), "utf8");
loadHxClaimSet(JSON.parse(hxClaims));
files.set("hx/components.claims.json", hxClaims);
for (const name of (await readdir(new URL("standard/hx/components/", root))).filter((n) => n.endsWith(".json")).sort()) {
  const text = await readFile(new URL(`standard/hx/components/${name}`, root), "utf8");
  const problems = name.endsWith(".spec.json") ? checkSpec(JSON.parse(text) as ComponentSpec, loadHxClaimSet(JSON.parse(hxClaims))) : [];
  if (problems.length) throw new Error(`standard/hx/components/${name}:\n${problems.join("\n")}`);
  files.set(`hx/components/${name}`, text);
}
const feelSpec = await readFile(new URL("standard/feel/feel.spec.json", root), "utf8");
loadFeelSpec(JSON.parse(feelSpec));
files.set("feel/feel.spec.json", feelSpec);
const actionClaims = await readFile(new URL("standard/ax/actions.claims.json", root), "utf8");
loadActionClaimSet(JSON.parse(actionClaims));
files.set("ax/actions.claims.json", actionClaims);
// Apps vendor the generator itself; it imports only node: modules, so the file runs on its own.
if (ACTIONS_VERSION !== version) throw new Error(`src/actions.mts says ${ACTIONS_VERSION} but package.json says ${version}. Fix: make them agree.`);
const actions = await readFile(new URL("src/actions.mts", root), "utf8");
if (/^(?:import|export)\b[^;]*?\bfrom\s+["'](?!node:)/m.test(actions)) throw new Error("src/actions.mts imports something other than node: modules, so a vendored copy can't run alone. Fix: inline it.");
files.set("actions/ouro-actions.mts", actions);
// Ouro's composed UI imports nothing at all, so web and Apple can vendor or port it whole. Each adapter imports only
// the composed module and other adapters, renamed to the names the release ships them under.
const vendored = async (src: string, allowed: readonly string[]): Promise<string> => {
  let text = await readFile(new URL(src, root), "utf8");
  for (const name of allowed) text = text.replaceAll(`from "./${name}.mts"`, `from "./ouro-${name}.mts"`);
  const stray = [...text.matchAll(/^(?:import|export)\b[^;]*?\bfrom\s+["']([^"']+)["']/gm)].map((m) => m[1]!).filter((from) => !allowed.some((name) => from === `./ouro-${name}.mts`));
  if (stray.length) throw new Error(`${src} imports ${stray.join(", ")}, which the release doesn't ship beside it. Fix: import only ${allowed.length ? allowed.map((n) => `./${n}.mts`).join(" and ") : "nothing"}.`);
  return text;
};
files.set("composed/ouro-composed.mts", await vendored("src/composed.mts", []));
files.set("composed/ouro-mcp-app.mts", await vendored("src/mcp-app.mts", ["composed"]));
files.set("composed/ouro-chat-approval.mts", await vendored("src/chat-approval.mts", ["composed"]));
files.set("composed/ouro-chat-choice.mts", await vendored("src/chat-choice.mts", []));
// Ouro Fluid imports only the composed module. Its schema ships only when its tables give it, and its cases only when
// the reference runtime replays every one of them to its expect, so a kit that ports it tests against what core passes.
files.set("composed/ouro-fluid.mts", await vendored("src/fluid.mts", ["composed"]));
files.set("composed/ouro-fluid.js", fluidScript(tag));
// Ouro's screen parts import only the composed module too, and their cases ship only when the rules give every one.
files.set("composed/ouro-screen.mts", await vendored("src/screen.mts", ["composed"]));
const screens = await readScreenCases();
for (const { why, expected, got } of screenResults(screens.cases)) {
  if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error(`standard/hx/composed/screens/screens.cases.json: the rules don't give the case "${why}" its problems. Fix: the rule or the case.`);
}
files.set("hx/screens.cases.json", screens.text);
const fluidSchemaText = await readFile(new URL("standard/hx/fluid/program.schema.json", root), "utf8");
if (fluidSchemaText.replace(/\r\n/g, "\n") !== `${JSON.stringify(fluidSchema(), null, 2)}\n`) throw new Error("standard/hx/fluid/program.schema.json differs from what src/fluid.mts's tables give. Fix: pnpm fluid:generate.");
files.set("hx/fluid/program.schema.json", fluidSchemaText);
for (const { name, c, catalog } of await readFluidCases()) {
  if (JSON.stringify(replayCase(catalog, c)) !== JSON.stringify(c.expect)) throw new Error(`standard/hx/fluid/cases/${name}: the reference runtime doesn't give its expect. Fix: pnpm fluid:generate and review the diff.`);
  files.set(`hx/fluid/cases/${name}`, await readFile(new URL(`standard/hx/fluid/cases/${name}`, root), "utf8"));
}
// Ouro HX's accessible-name rule imports nothing either. The modules that carry a copy of it must carry it unchanged, and
// its cases ship only when the rule gives every one of them, so a kit that ports the rule tests against what core passes.
const staleNames = (await nameRuleCopies()).filter((c) => !c.same).map((c) => c.file);
if (staleNames.length) throw new Error(`${staleNames.join(", ")} carry an old copy of the accessible-name rule. Fix: pnpm hx:names.`);
files.set("hx/ouro-accessible-name.mts", await vendored("src/accessible-name.mts", []));
const nameCases = await readFile(new URL("standard/hx/accessible-names.cases.json", root), "utf8");
for (const c of (JSON.parse(nameCases) as { cases: { why: string; name: string; visible?: string; problems: string[] }[] }).cases) {
  if (JSON.stringify(nameProblems(c.name, c.visible)) !== JSON.stringify(c.problems)) throw new Error(`standard/hx/accessible-names.cases.json: the rule doesn't give the case "${c.why}" its problems. Fix: the rule or the case.`);
}
files.set("hx/accessible-names.cases.json", nameCases);
// Ouro HX's behaviour cases' comparison imports nothing either, and its cases ship only when it gives every one of them.
files.set("hx/ouro-replay.mts", await vendored("src/replay.mts", []));
const replayCases = await readFile(new URL("standard/hx/replay.cases.json", root), "utf8");
for (const c of (JSON.parse(replayCases) as { cases: { why: string; steps: BehaviourStep[]; observed: StepObservation[]; differences: ReplayDifference[] }[] }).cases) {
  if (JSON.stringify(replayDifferences(c, c.observed)) !== JSON.stringify(c.differences)) throw new Error(`standard/hx/replay.cases.json: the comparison doesn't give the case "${c.why}" its differences. Fix: the comparison or the case.`);
}
files.set("hx/replay.cases.json", replayCases);
files.set("hx/ouro-turn.mts", await vendored("src/turn.mts", []));
const turnCases = await readFile(new URL("standard/hx/turn.cases.json", root), "utf8");
const turnVector = JSON.parse(turnCases) as TurnCases;
for (const c of turnVector.cases) {
  const differences = turnCaseDifferences(c, turnVector.tolerance);
  if (differences.length) throw new Error(`standard/hx/turn.cases.json: the rule doesn't give the case "${c.why}" its expected result: ${differences.join(", ")}. Fix: the rule or the case.`);
}
files.set("hx/turn.cases.json", turnCases);
for (const piece of ["press", "spring", "haptics", "gestures"] as const) {
  files.set(`hx/ouro-${piece}.mts`, await vendored(`src/${piece}.mts`, []));
  const text = await readFile(new URL(`standard/hx/${piece}.cases.json`, root), "utf8");
  let differences: string[];
  switch (piece) {
    case "press": {
      const vector = JSON.parse(text) as PressCases;
      differences = vector.cases.flatMap((c) => pressCaseDifferences(c, vector.tolerance).map((d) => `${c.id}: ${d}`));
      break;
    }
    case "spring": {
      const vector = JSON.parse(text) as SpringCases;
      differences = vector.cases.flatMap((c) => springCaseDifferences(c, vector.tolerance).map((d) => `${c.id}: ${d}`));
      break;
    }
    case "haptics":
      differences = (JSON.parse(text) as HapticsCases).cases.flatMap((c) => hapticsCaseDifferences(c).map((d) => `${c.id}: ${d}`));
      break;
    case "gestures": {
      const vector = JSON.parse(text) as GesturesCases;
      differences = vector.cases.flatMap((c) => gesturesCaseDifferences(c, vector.tolerance).map((d) => `${c.id}: ${d}`));
      break;
    }
  }
  if (differences.length) throw new Error(`standard/hx/${piece}.cases.json: the rule doesn't give its cases their expected results: ${differences.join(", ")}. Fix: the rule or the cases.`);
  files.set(`hx/${piece}.cases.json`, text);
}
files.set("hx/ouro-action-reports.mts", await vendored("src/action-reports.mts", []));
const reportCases = await readFile(new URL("standard/hx/action-reports.cases.json", root), "utf8");
for (const c of (JSON.parse(reportCases) as ActionReportsCases).cases) {
  const differences = actionReportsCaseDifferences(c, runActionReportsCase(c));
  if (differences.length) throw new Error(`standard/hx/action-reports.cases.json: the rule doesn't give the case "${c.id}" its expected result: ${differences.join(", ")}. Fix: the rule or the case.`);
}
files.set("hx/action-reports.cases.json", reportCases);
files.set("hx/reader-place.cases.json", await readFile(new URL("standard/hx/reader-place.cases.json", root), "utf8"));
files.set("hx/ouro-look.mts", await renderLook(tag));
files.set("hx/ouro-ideas.mts", await vendored("src/ideas.mts", []));
const ideasCases = await readFile(new URL("standard/hx/ideas.cases.json", root), "utf8");
for (const c of (JSON.parse(ideasCases) as IdeasCases).cases) {
  const differences = ideasCaseDifferences(c);
  if (differences.length) throw new Error(`standard/hx/ideas.cases.json: the rule doesn't give the case "${c.why}" its expected result: ${differences.join(", ")}. Fix: the rule or the case.`);
}
files.set("hx/ideas.cases.json", ideasCases);
const appHost = (await readFile(new URL("src/app-host.mts", root), "utf8"))
  .replaceAll('from "./composed.mts"', 'from "../composed/ouro-composed.mts"')
  .replaceAll('from "./screen.mts"', 'from "../composed/ouro-screen.mts"');
if (/^(?:import|export)\b[^;]*?\bfrom\s+["'](?!\.\.\/composed\/ouro-(?:composed|screen)\.mts["'])/m.test(appHost)) throw new Error("src/app-host.mts imports a file the release doesn't ship beside it. Fix: import only ./composed.mts and ./screen.mts.");
files.set("hx/ouro-app-host.mts", appHost);
const hostCases = await readFile(new URL("standard/hx/app-host.cases.json", root), "utf8");
const hostProblems = checkReferenceCases(parseAppHostCases(hostCases) as ReferenceCases);
if (hostProblems.length) throw new Error(`standard/hx/app-host.cases.json:\n${hostProblems.join("\n")}`);
files.set("hx/app-host.cases.json", hostCases);
// Ouro HX's theme rule's comparison imports nothing either, and its cases ship only when it gives every one of them.
files.set("hx/ouro-same-tree.mts", await vendored("src/same-tree.mts", []));
const treeCases = await readFile(new URL("standard/hx/same-tree.cases.json", root), "utf8");
const treeVector = JSON.parse(treeCases) as { settings: string[]; cases: SameTreeCase[] };
if (JSON.stringify(treeVector.settings) !== JSON.stringify(SAME_TREE_SETTINGS)) throw new Error("standard/hx/same-tree.cases.json: its settings aren't SAME_TREE_SETTINGS. Fix: make them src/same-tree.mts's, in its order.");
for (const c of treeVector.cases) {
  if (JSON.stringify(treeDifferences(caseReadings(c))) !== JSON.stringify(c.differences)) throw new Error(`standard/hx/same-tree.cases.json: the comparison doesn't give the case "${c.why}" its differences. Fix: the comparison or the case.`);
}
files.set("hx/same-tree.cases.json", treeCases);
// Ouro HX's same-screen comparison imports nothing too. Its cases ship only when it gives every one of them, and the
// journeys, and web's readings of them, only when they are well formed.
files.set("hx/ouro-same-screen.mts", await vendored("src/same-screen.mts", []));
const screenCases = await readFile(new URL("standard/hx/same-screen.cases.json", root), "utf8");
const screenVector = JSON.parse(screenCases) as { tolerance: number; cases: { why: string; web: ScreenSteps; native: ScreenSteps; allow?: PlatformAllowances; today?: string; differences: unknown[]; unused?: unknown[] }[] };
if (screenVector.tolerance !== BOX_TOLERANCE) throw new Error(`standard/hx/same-screen.cases.json: its tolerance isn't BOX_TOLERANCE, ${BOX_TOLERANCE}. Fix: make them agree.`);
for (const c of screenVector.cases) {
  if (JSON.stringify(compareScreens(c.web, c.native, c.allow, c.today)) !== JSON.stringify({ differences: c.differences, unused: c.unused ?? [] })) throw new Error(`standard/hx/same-screen.cases.json: the comparison doesn't give the case "${c.why}" its differences. Fix: the comparison or the case.`);
}
files.set("hx/same-screen.cases.json", screenCases);
const journeyFiles = (await readdir(new URL("standard/hx/journeys/", root))).filter((n) => n.endsWith(".json")).sort();
for (const name of journeyFiles.filter((n) => n.endsWith(".journey.json"))) {
  const text = await readFile(new URL(`standard/hx/journeys/${name}`, root), "utf8");
  const problems = journeyProblems(JSON.parse(text));
  if (problems.length) throw new Error(`standard/hx/journeys/${name}:\n${problems.join("\n")}`);
  files.set(`hx/journeys/${name}`, text);
}
for (const name of journeyFiles.filter((n) => !n.endsWith(".journey.json"))) {
  const journey = name.replace(/\.web\.json$/, ".journey.json");
  if (!name.endsWith(".web.json") || !files.has(`hx/journeys/${journey}`)) throw new Error(`standard/hx/journeys/${name} is neither a journey nor web's reading of one. Fix: name a journey <name>.journey.json, and web's reading of it <name>.web.json.`);
  const text = await readFile(new URL(`standard/hx/journeys/${name}`, root), "utf8");
  const reading = JSON.parse(text) as { platform?: unknown };
  const problems = [...readingProblems(JSON.parse(files.get(`hx/journeys/${journey}`)!) as Journey, reading), ...(reading.platform === "web" ? [] : [`Its platform is ${JSON.stringify(reading.platform)}. Fix: keep only web's reading here; a kit compares its own reading in its own tests.`])];
  if (problems.length) throw new Error(`standard/hx/journeys/${name}:\n${problems.join("\n")}`);
  files.set(`hx/journeys/${name}`, text);
}
files.set("a2ui/ouro-a2ui.mts", await vendored("src/a2ui.mts", ["composed", "mcp-app"]));
// The Windows projection runs as a CLI, so it imports node: modules too, and otherwise only the action model.
const actionsWindows = (await readFile(new URL("src/actions-windows.mts", root), "utf8")).replace('from "./actions.mts"', 'from "./ouro-actions.mts"');
if (/^(?:import|export)\b[^;]*?\bfrom\s+["'](?!node:|\.\/ouro-actions\.mts["'])/m.test(actionsWindows)) throw new Error("src/actions-windows.mts imports something other than node: modules and ./actions.mts, so a vendored copy can't run beside ouro-actions.mts alone. Fix: inline it.");
files.set("actions/ouro-actions-windows.mts", actionsWindows);
// The Android projection is a CLI on the same terms.
const actionsAndroid = (await readFile(new URL("src/actions-android.mts", root), "utf8")).replace('from "./actions.mts"', 'from "./ouro-actions.mts"');
if (/^(?:import|export)\b[^;]*?\bfrom\s+["'](?!node:|\.\/ouro-actions\.mts["'])/m.test(actionsAndroid)) throw new Error("src/actions-android.mts imports something other than node: modules and ./actions.mts, so a vendored copy can't run beside ouro-actions.mts alone. Fix: inline it.");
files.set("actions/ouro-actions-android.mts", actionsAndroid);
const actionsTools = (await readFile(new URL("src/actions-tools.mts", root), "utf8")).replace('from "./actions.mts"', 'from "./ouro-actions.mts"');
if (/^(?:import|export)\b[^;]*?\bfrom\s+["'](?!node:|\.\/ouro-actions\.mts["'])/m.test(actionsTools)) throw new Error("src/actions-tools.mts imports something other than node: modules and ./actions.mts, so a vendored copy can't run beside ouro-actions.mts alone. Fix: inline it.");
files.set("actions/ouro-actions-tools.mts", actionsTools);
const a2uiCatalog = (await readFile(new URL("src/a2ui-catalog.mts", root), "utf8")).replace('from "./actions.mts"', 'from "./ouro-actions.mts"').replace('from "./a2ui.mts"', 'from "./ouro-a2ui.mts"');
if (/from\s+["']\.\/(?!ouro-actions\.mts|ouro-a2ui\.mts)/.test(a2uiCatalog)) throw new Error("src/a2ui-catalog.mts imports a file the release doesn't ship. Fix: import only ./actions.mts and ./a2ui.mts.");
files.set("a2ui/ouro-a2ui-catalog.mts", a2uiCatalog);
files.set("hx/a2ui/catalog.json", await readFile(new URL("standard/hx/a2ui/catalog.json", root), "utf8"));
files.set("hx/appearance.case.json", await readFile(new URL("standard/hx/a2ui/conformance/cases/appearance.json", root), "utf8"));

// The standard's pages, so a release holds every rule, also one that is only words (standard/hx/opens-when-asked.md).
for (const path of (await readdir(new URL("standard/", root), { recursive: true })).map((p) => p.split(sep).join("/")).filter((p) => p.endsWith(".md")).sort()) {
  files.set(`standard/${path}`, await readFile(new URL(`standard/${path}`, root), "utf8"));
}

const manifest = {
  coreTag: tag,
  files: Object.fromEntries([...files].sort(([a], [b]) => a.localeCompare(b)).map(([path, text]) => [`dist/${path}`, createHash("sha256").update(text).digest("hex")])),
};
files.set("dist-manifest.json", JSON.stringify(manifest, null, 2) + "\n");
// Every file built here is a download of its own, or in the zip on purpose, so a new one can't be left out of a release.
const unreleased = releaseAssetProblems([...files.keys()].map((path) => `dist/${path}`), readReleaseAssets());
if (unreleased.length) throw new Error(unreleased.join("\n"));

for (const [path, text] of files) {
  const url = new URL(`dist/${path}`, root);
  await mkdir(new URL("./", url), { recursive: true });
  await writeFile(url, text);
}
console.log(`wrote ${files.size} files to dist/ for ${tag}`);
