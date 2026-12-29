import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const actions = await readFile(new URL("../docs/guides/actions.md", import.meta.url), "utf8");
const a2ui = await readFile(new URL("../docs/guides/a2ui.md", import.meta.url), "utf8");
const blocks = (page: string, language: string) => [...page.matchAll(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``, "g"))].map((match) => match[1]!);
const command = (page: string, starts: string) => {
  const line = blocks(page, "sh").flatMap((block) => block.split("\n")).find((item) => item.startsWith(starts));
  assert.ok(line, `guide command missing: ${starts}`);
  return line;
};
const example = blocks(actions, "ts").find((block) => block.includes('export default defineActions("shopping"'));
assert.ok(example, "shopping declaration missing");

const root = await mkdtemp(join(tmpdir(), "ouro-guides-"));
try {
  for (const [name, page] of [["actions", actions], ["a2ui", a2ui]] as const) {
    const cwd = join(root, name);
    await mkdir(join(cwd, "actions"), { recursive: true });
    await mkdir(join(cwd, "a2ui"), { recursive: true });
    const run = (line: string) => execFileSync("sh", ["-c", line], { cwd, encoding: "utf8", stdio: "pipe" });
    run(command(page, "gh release download "));
    await writeFile(join(cwd, "actions", name === "actions" ? "shopping.actions.mts" : "kitchen.actions.mts"), example);
    if (name === "actions") {
      run(command(page, "node tools/ouro-actions/ouro-actions.mts generate "));
      run(command(page, "node tools/ouro-actions/ouro-actions.mts check "));
      const mcp = JSON.parse(await readFile(join(cwd, "actions/generated/mcp.json"), "utf8"));
      const share = mcp.tools.find((tool: { name: string }) => tool.name === "share_shopping_list");
      assert.equal(share._meta["ouro.bot/confirm"], "Share your shopping list?");
      assert.equal(share.inputSchema.properties.recipient.default, "family");
      assert.match(await readFile(join(cwd, "actions/generated/OuroActions.swift"), "utf8"), /Share your shopping list\?/);
      assert.match(await readFile(join(cwd, "actions/generated/commands.json"), "utf8"), /"default": "family"/);
      assert.match(await readFile(join(cwd, "actions/generated/actions.json"), "utf8"), /https:\/\/example.com\/sharing/);
      await writeFile(join(cwd, "tools-list.json"), JSON.stringify(mcp));
      run(command(page, "node tools/ouro-actions/ouro-actions.mts compare-mcp "));
      run(command(page, "node tools/ouro-actions/ouro-actions.mts check actions/shopping.actions.mts actions/generated --report "));
      run(command(page, "node tools/ouro-actions/ouro-actions-tools.mts generate "));
      run(command(page, "node tools/ouro-actions/ouro-actions-tools.mts check "));
      const tools = JSON.parse(await readFile(join(cwd, "actions/generated-tools/tools.json"), "utf8"));
      const card = tools.tools.find((tool: { function: { name: string } }) => tool.function.name === "share_shopping_list").ax;
      assert.equal(card.confirm, "Share your shopping list?");
      assert.equal(card.approvalSource, "https://example.com/sharing");
    } else {
      run(command(page, "node tools/ouro-actions/ouro-a2ui-catalog.mts catalog "));
      run(command(page, "node tools/ouro-actions/ouro-a2ui-catalog.mts check "));
      const { loadCatalog } = await import(pathToFileURL(join(cwd, "tools/ouro-actions/ouro-a2ui.mts")).href);
      const { mcpAppTreeUpdateResult } = await import(pathToFileURL(join(cwd, "tools/ouro-actions/ouro-mcp-app.mts")).href);
      const catalog = loadCatalog(JSON.parse(await readFile(join(cwd, "a2ui/catalog.json"), "utf8")));
      const update = { data: [{ path: "/message", value: "Hello" }] };
      assert.deepEqual(mcpAppTreeUpdateResult({ text: "Updated", catalog, update }).structuredContent.ouro.update, update);
      await writeFile(join(cwd, "messages.json"), JSON.stringify([{ version: "1.0", createSurface: { surfaceId: "note", catalogId: catalog.catalogId, components: [{ id: "root", component: "Text", text: "Hello" }] } }]));
      run(command(page, "node tools/ouro-actions/ouro-a2ui-catalog.mts validate "));
    }
    console.log(`${name}: guide commands and examples pass on the downloaded release`);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
