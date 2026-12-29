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
  const check = await readFile(new URL("../scripts/guide-release.mts", import.meta.url), "utf8");
  assert.match(check, /ouro-actions-tools\.mts generate/);
  assert.match(check, /ouro-actions-tools\.mts check/);
  assert.match(check, /--report/);
});

test("the guides explain person-only fragments, loaded catalogs and structured fields", async () => {
  const actions = await readFile(new URL("../docs/guides/actions.md", import.meta.url), "utf8");
  const fluid = await readFile(new URL("../docs/guides/fluid.md", import.meta.url), "utf8");
  assert.match(actions, /who does it.*with Pay/);
  assert.doesNotMatch(actions, /Fields today are flat/);
  assert.match(fluid, /loadCatalog\(.*\)/);
});
