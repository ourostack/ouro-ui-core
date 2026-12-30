// Follows the adopter guides (docs/guides/actions.md, a2ui.md, fluid.md) in an empty folder, as an app team would: runs
// their commands and their TypeScript examples, and checks what they give. An example's free names, such as `server` or
// `bot`, are the reader's own, so each run stands in for them.
//
//   node scripts/guide-release.mts              the files `pnpm tokens` built here, so a pull request can teach what it adds
//   node scripts/guide-release.mts --released   the latest release, by the guides' own download commands
//   ... --web                                   also builds web's OuroMcpApp view, from ouro-ui's newest release
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readReleaseAssets } from "./release-assets.mts";

const { values: options } = parseArgs({ options: { released: { type: "boolean", default: false }, web: { type: "boolean", default: false } } });
const repo = fileURLToPath(new URL("..", import.meta.url));
const TOOLS = "tools/ouro-actions";

class Guide {
  readonly name: string;
  readonly text: string;
  readonly used = new Set<string>();
  constructor(name: string) {
    this.name = name;
    this.text = readFileSync(join(repo, `docs/guides/${name}.md`), "utf8");
  }
  blocks(language: string): string[] {
    return [...this.text.matchAll(new RegExp(`^\`\`\`${language}\\n([\\s\\S]*?)^\`\`\``, "gm"))].map((m) => m[1]!);
  }
  /** The one TypeScript or JSON example that holds `text`. */
  example(text: string, language = "ts"): string {
    const found = this.blocks(language).filter((block) => block.includes(text));
    assert.equal(found.length, 1, `${this.name}.md has ${found.length} ${language} examples with ${text}. Fix: this check, or the example.`);
    this.used.add(found[0]!);
    return found[0]!;
  }
  command(starts: string): string {
    const line = this.blocks("sh").join("").replace(/\\\n\s*/g, " ").split("\n").find((l) => l.startsWith(starts));
    assert.ok(line, `${this.name}.md has no command that starts ${starts}. Fix: this check, or the guide.`);
    return line;
  }
  finish(): void {
    const left = this.blocks("ts").filter((block) => !this.used.has(block));
    assert.deepEqual(left, [], `${this.name}.md has examples nothing runs. Fix: run each in scripts/guide-release.mts.`);
    console.log(`${this.name}.md: its commands and examples work on ${options.released ? "the latest release" : "this build"}`);
  }
}

const root = mkdtempSync(join(tmpdir(), "ouro-guides-"));
const app = join(root, "kitchen");
const at = (path: string) => join(app, path);
const write = (path: string, text: string) => {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
};
const json = (path: string) => JSON.parse(readFileSync(at(path), "utf8"));
const sh = (line: string, cwd = app) => execFileSync("sh", ["-c", line], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, GITHUB_SHA: process.env["GITHUB_SHA"] ?? "local" } });
/** Runs an example as a file of the app's own: `before` stands in for the reader's names, and `after` checks the result. */
const runExample = (path: string, before: string, example: string, after: string) => {
  write(path, `import assert from "node:assert/strict";\n${before}\n${example}\n${after}\n`);
  sh(`node ${path}`);
};

/** Runs a `gh release download`, or copies the files it names from this build. */
function download(line: string, dir = TOOLS): void {
  if (options.released) {
    sh(`${line} --clobber`);
    const { version } = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
    if (line.includes("dist-manifest.json")) assert.equal(json(`${TOOLS}/dist-manifest.json`).coreTag, `v${version}`, "the guides' command downloads another release than this one");
    return;
  }
  const patterns = [...line.matchAll(/--pattern '?([^' ]+)'?/g)].map((m) => m[1]!);
  assert.ok(patterns.length && line.endsWith(`--dir ${dir}`), `can't read the download command: ${line}`);
  mkdirSync(at(dir), { recursive: true });
  const assets = Object.entries(readReleaseAssets());
  for (const pattern of patterns) {
    const matches = new RegExp(`^${pattern.replaceAll(".", "\\.").replaceAll("*", ".*")}$`);
    const found = assets.filter(([, name]) => matches.test(name));
    assert.ok(found.length, `no release file matches ${pattern}`);
    for (const [path, name] of found) copyFileSync(join(repo, path), at(`${dir}/${name}`));
  }
}

function followActions(): void {
  const guide = new Guide("actions");
  const declaration = guide.example("export default defineActions(");
  download(guide.command("gh release download "));
  write("actions/shopping.actions.mts", declaration);
  sh(guide.command("node tools/ouro-actions/ouro-actions.mts generate "));
  sh(guide.command("node tools/ouro-actions/ouro-actions.mts check "));
  const share = json("actions/generated/mcp.json").tools.find((t: { name: string }) => t.name === "share_shopping_list");
  assert.equal(share._meta["ouro.bot/confirm"], "Share your shopping list?");
  assert.equal(share.inputSchema.properties.recipient.default, "family");
  assert.match(readFileSync(at("actions/generated/OuroActions.swift"), "utf8"), /Share your shopping list\?/);
  copyFileSync(at("actions/generated/mcp.json"), at("tools-list.json"));
  sh(guide.command("node tools/ouro-actions/ouro-actions.mts compare-mcp "));
  sh(guide.command("node tools/ouro-actions/ouro-actions.mts check actions/shopping.actions.mts actions/generated --report "));
  assert.equal(json("xray/actions/report.json").summary.mustHolding, json("xray/actions/report.json").summary.must);

  // The in-turn example is section 2's first action with its own `when`, `errors` and `tools`.
  const turn = guide.example("export const tools = ").split("\n");
  const own = turn.filter((line) => /^ {2}(when|errors):/.test(line));
  assert.equal(own.length, 2, "the in-turn example no longer gives when and errors, one line each");
  const when = /^ {2}when: .*$/m;
  assert.match(declaration, when);
  write("actions/shopping.actions.mts", `${declaration.replace(when, () => own.join("\n"))}\n${turn.find((line) => line.startsWith("export const tools"))}\n`);
  sh(guide.command("node tools/ouro-actions/ouro-actions-tools.mts generate "));
  sh(guide.command("node tools/ouro-actions/ouro-actions-tools.mts check "));
  const cards = json("actions/generated-tools/tools.json").tools as { function: { name: string }; ax: Record<string, any> }[];
  const add = cards.find((t) => t.function.name === "add_shopping_list_item")!.ax;
  assert.equal(add["group"], "turn-shopping");
  assert.ok(add["errors"].some((e: { code: string }) => e.code === "name-too-long"));
  assert.equal(cards.find((t) => t.function.name === "share_shopping_list")!.ax["approvalSource"], "https://example.com/sharing");
  guide.finish();
  write("actions/kitchen.actions.mts", declaration);
}

function followA2ui(): void {
  const guide = new Guide("a2ui");
  download(guide.command("gh release download "));
  write("actions/kitchen.actions.mts", `${readFileSync(at("actions/kitchen.actions.mts"), "utf8")}\n${guide.example("export const components = ")}`);
  sh(guide.command("node tools/ouro-actions/ouro-a2ui-catalog.mts catalog "));
  sh(guide.command("node tools/ouro-actions/ouro-a2ui-catalog.mts check "));
  const messages = [{ version: "1.0", createSurface: { surfaceId: "wine", catalogId: json("a2ui/catalog.json").catalogId, components: [{ id: "root", component: "WineCard", name: "Fiano" }] } }];
  write("messages.json", JSON.stringify(messages));
  sh(guide.command("node tools/ouro-actions/ouro-a2ui-catalog.mts validate "));

  // The guide names these files in words: "vendored beside `ouro-composed.mts`".
  download(`gh release download --repo ourostack/ouro-ui-core --pattern ouro-screen.mts --pattern 'ouro-chat-*.mts' --pattern ouro-fluid.mts --dir ${TOOLS}`);
  runExample(`${TOOLS}/screen-example.mts`, "", guide.example("screenCatalog({"), `
    const tree = { id: "wheel", component: "App.Wheel", props: { name: "What to have", options: ["soup", "salad"] }, children: [] };
    assert.deepEqual(screenTreeProblems(catalog, tree), []);
    const pick = (option) => screenEventProblems(catalog, tree, { id: "wheel", event: "pick", value: { option } }, tree);
    assert.deepEqual(pick("soup"), []);
    assert.notDeepEqual(pick("cake"), []);`);

  if (options.web) buildView(guide);
  else write("a2ui/view.html", "<!doctype html><title>Kitchen</title>");
  runExample("server/show-recipe.mts", `
    const messages = ${JSON.stringify(messages)};
    let answer;
    const server = { registerTool: (name, options, run) => { assert.equal(options._meta.ui.resourceUri, "ui://kitchen/card"); answer = run; } };`,
    guide.example("mcpAppResource({"), `
    assert.equal(card.contents.text, ouroMcpAppHtml);
    const result = await answer({ recipe: "Lemon orzo" });
    assert.equal(result.content[0].text, "Here is Lemon orzo.");
    assert.deepEqual(result.structuredContent.a2ui.messages, messages);`);

  runExample(`${TOOLS}/approval-example.mts`, `
    const prepared = { recipient: "Sam" }, approvalId = "a1", chatId = 1, query = { data: "ouro:y:a1" }, sent = [], ran = [];
    const bot = { sendMessage: async (chat, message) => sent.push(message) }, run = async (press) => ran.push(press);`,
    guide.example("approvalCard(catalog"), `
    assert.match(sent[0].text, /Share your shopping list\\?/);
    assert.equal(sent[0].reply_markup.inline_keyboard[0][0].callback_data, query.data);
    assert.equal(answer.decision, "approve");
    assert.match(JSON.stringify(ran), /Sam/);`);

  runExample(`${TOOLS}/choice-example.mts`, `
    const saved = [], user = { id: 7 }, chatId = 1, expiresAt = new Date(Date.now() + 60_000).toISOString(), recorded = [];
    let kept;
    const query = { id: "q", from: { id: 7 }, data: "" };
    const bot = { sendMessage: async (chat, message) => { query.data = message.reply_markup.inline_keyboard[1][0].callback_data; }, answerCallbackQuery: async () => {} };
    const save = (waiting) => { kept = waiting; }, record = (answer) => recorded.push(answer);`,
    guide.example("choiceReader({"), `
    assert.deepEqual(recorded.map(({ id, option }) => ({ id, option })), [{ id: "L7", option: 2 }]);
    assert.deepEqual(kept, []);`);
  guide.finish();
}

/** The guide's build of web's view, from a checkout beside the app at ouro-ui's newest release. */
function buildView(guide: Guide): void {
  const web = join(root, "ouro-ui");
  const tag = sh("gh release view --repo ourostack/ouro-ui --json tagName --jq .tagName").trim();
  sh(`git clone --quiet --depth 1 --branch ${tag} https://github.com/ourostack/ouro-ui.git ${web}`);
  sh("pnpm install --frozen-lockfile", web);
  sh(guide.command("node scripts/mcp-app.mts build "), web);
  const html = readFileSync(at("a2ui/view.html"), "utf8");
  assert.ok(html.includes("WineCard") && html.includes("https://kitchen.example.com/recipes?do={action}"), "the view lacks the app's catalog or its handoff address");
  console.log(`a2ui.md: web's view builds at ouro-ui ${tag}`);
}

function followFluid(): void {
  const guide = new Guide("fluid");
  const data = { recipe: { steps: [{ text: "Boil the water." }, { text: "Add the orzo." }], ingredients: [{ amount: "300 g", name: "Orzo" }, { amount: "2", name: "Lemon" }] } };
  const run = guide.example("startRun(");
  // The comments hold the calls a host makes later, each after what it answers.
  const later = (what: string) => {
    const line = run.split("\n").find((l) => l.startsWith(`// ${what}`));
    const call = line && /run = .*$/.exec(line)?.[0];
    assert.ok(call, `fluid.md no longer shows ${what}`);
    return call;
  };
  // In a folder of its own, with only the files this page names.
  const names = [...new Set(guide.text.match(/ouro-[a-z0-9-]+\.mts/g))];
  download(`gh release download --repo ourostack/ouro-ui-core ${names.map((name) => `--pattern ${name}`).join(" ")} --dir tools/fluid`, "tools/fluid");
  runExample("tools/fluid/fluid-example.mts", `
    import { carryRun, patchFluid, pressFluid, renderFluid, startRun, writeFluid } from "./ouro-fluid.mts";
    const program = ${guide.example('"start": "cook"', "json")};
    const data = ${JSON.stringify(data)}, newBlock = { text: "Now: {/recipe/steps/@step/text}", id: "instruction" };
    const press = (on, from) => ({ on, from, anchor: "instruction", value: undefined });`,
    `${guide.example("compileFluid(catalog, program)")}\n${run}`, `
    const seen = () => JSON.stringify(renderFluid(fluid, data, run, Date.now()).tree);
    assert.match(JSON.stringify(shown.tree), /Boil the water/);
    { const { on, from, anchor, value } = press("next", "next"); ${later("A ViewButton press")} }
    assert.match(seen(), /Add the orzo/);
    { const { on, from, anchor, value } = press("peekIngredients", "peek-ingredients"); ${later("A ViewButton press")} }
    { const pointer = "/@/query", value = "lem"; ${later("A field's answer")} }
    assert.match(seen(), /Lemon/);
    assert.doesNotMatch(seen(), /300 g/);
    ${later("The platform's own back")}
    ${guide.example("patchFluid(program")}
    assert.ok("fluid" in next, JSON.stringify(next));
    assert.match(JSON.stringify(renderFluid(next.fluid, data, run, Date.now()).tree), /Now: Add the orzo/);`);
  guide.finish();
}

try {
  mkdirSync(app);
  followActions();
  followA2ui();
  followFluid();
} finally {
  rmSync(root, { recursive: true, force: true });
}
