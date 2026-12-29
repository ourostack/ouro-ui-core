import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("the actions and A2UI guides download the latest release and CI checks it", async () => {
  for (const name of ["actions", "a2ui"]) {
    const guide = await readFile(new URL(`../docs/guides/${name}.md`, import.meta.url), "utf8");
    assert.match(guide, /^gh release download --repo ourostack\/ouro-ui-core /m);
  }
  const workflow = await readFile(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  assert.match(workflow, /run: pnpm guides:check/);
});
