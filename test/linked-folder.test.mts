// Each command an app vendors, started through a linked folder. Node follows links for import.meta.url but leaves
// process.argv[1] as it was typed, so a file that compares the two as they are prints nothing and exits 0 there, and a
// check built on it passes without checking (#392).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "ouro-linked-folder-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
const link = join(scratch, "linked");
// Windows lets anyone make a junction; every other system ignores the type.
symlinkSync(src, link, "junction");

const run = (args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: scratch, encoding: "utf8", env: { ...process.env, NODE_NO_WARNINGS: "1" } });
  return { status, stdout, stderr };
};

const commands = readdirSync(src).filter((file) => file.endsWith(".mts") && readFileSync(join(src, file), "utf8").includes("process.argv"));

test("the commands apps vendor are found", () => {
  for (const file of ["actions.mts", "look.mts", "same-screen.mts"]) assert.ok(commands.includes(file), file);
});

for (const file of commands) {
  test(`${file} says and exits the same through a linked folder`, () => {
    const direct = run([join(src, file), "no-such-command"]);
    assert.notEqual(direct.stdout + direct.stderr, "", "run directly, it prints something");
    assert.doesNotMatch(direct.stderr, /ERR_MODULE_NOT_FOUND|SyntaxError/, "run directly, it loads");
    assert.deepEqual(run([join(link, file), "no-such-command"]), direct);
  });

  test(`${file} runs nothing when it is imported`, () => {
    const url = pathToFileURL(join(link, file)).href;
    assert.deepEqual(run(["--input-type=module", "--eval", `await import(${JSON.stringify(url)})`, "not-a-file"]), { status: 0, stdout: "", stderr: "" });
  });
}
