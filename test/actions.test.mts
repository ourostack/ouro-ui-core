import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACTIONS_VERSION,
  actionCallProblems,
  actionsReport,
  annotationsOf,
  CALL_DOORS,
  checkGenerated,
  compareMcp,
  main,
  defineAction,
  defineActions,
  driftOf,
  effectOf,
  isGateSource,
  field,
  inputSchema,
  names,
  PRESS_ORIGINS,
  refusal,
  renderActions,
  toCommand,
  toMcpTool,
  toWebMcpTool,
  type ActionCall,
  type InputOf,
} from "../src/actions.mts";
import shopping, { addShoppingListItem, getShoppingList, placeGroceryOrder, removeShoppingListItem, shareShoppingList } from "./fixtures/actions/shopping.actions.mts";

const base = {
  id: "pin_recipe",
  consent: "write" as const,
  label: "Pin",
  description: "Pin this recipe.",
  agent: "Pin a recipe to the top of the person's kitchen.",
  input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", arg: true }) },
  output: {},
};

test("names derive from a snake_case id", () => {
  assert.deepEqual(names("add_shopping_list_item"), { kebab: "add-shopping-list-item", camel: "addShoppingListItem", pascal: "AddShoppingListItem" });
});

test("a declaration's input type is inferred, optional fields optional", () => {
  const input: InputOf<typeof addShoppingListItem> = { name: "oat milk" };
  const full: InputOf<typeof addShoppingListItem> = { name: "flour", quantity: 500, unit: "g" };
  assert.equal(input.name, "oat milk");
  assert.equal(full.quantity, 500);
  // @ts-expect-error quantity is a number
  const wrong: InputOf<typeof addShoppingListItem> = { name: "flour", quantity: "lots" };
  // @ts-expect-error name is required
  const missing: InputOf<typeof addShoppingListItem> = { quantity: 1 };
  void wrong;
  void missing;
});

test("defineAction refuses a declaration that isn't one, with the fix", () => {
  assert.throws(() => defineAction({ ...base, id: "Pin-Recipe" }), /id .*snake_case.*Fix:/);
  assert.throws(() => defineAction({ ...base, consent: "person-only" }), /person-only.*personOnly.*Fix:/);
  assert.throws(() => defineAction({ ...base, consent: "person-only", personOnly: { reason: "Only they can.", how: "" } }), /who does it.*with Pay/);
  assert.throws(() => defineAction({ ...base, personOnly: { reason: "No.", how: "by hand" } }), /personOnly.*only.*person-only/);
  assert.throws(() => defineAction({ ...base, agent: "Two\nlines" }), /agent.*one line/);
  assert.throws(() => defineAction({ ...base, label: " " }), /label/);
  assert.throws(() => defineAction({ ...base, consent: "sometimes" as "write" }), /consent/);
  assert.throws(() => defineAction({ ...base, input: { x: field.enum({ label: "X", description: "x", values: [] }) } }), /values/);
  // arg only on a string or enum input, since a positional is one word on the command line.
  assert.throws(() => defineAction({ ...base, input: { n: field.integer({ label: "N", description: "n", arg: true } as never) } }), /n.*arg.*string/);
  // An input may not shadow web's kit's own flags or the App Intent's members; an output may use those names.
  for (const name of ["json", "help", "why", "whyFile", "dryRun", "agent", "quiet", "input", "perform"]) {
    assert.throws(() => defineAction({ ...base, input: { [name]: field.string({ label: "X", description: "x" }) } }), /taken by .*Fix:/, name);
  }
  assert.doesNotThrow(() => defineAction({ ...base, output: { id: field.string({ label: "Id", description: "x" }) } }));
  // Web reserves some ids for the person; only a person-only action may take one.
  assert.throws(() => defineAction({ ...base, id: "share" }), /web reserves "share" for the person.*Fix:/);
  // ask is Siri's one-line question for a missing input; protocolOnly is only for an optional input.
  assert.throws(() => defineAction({ ...base, input: { x: field.string({ label: "X", description: "x", ask: "Which\none?" }) } }), /x.*ask.*one line/);
  assert.throws(() => defineAction({ ...base, output: { x: field.string({ label: "X", description: "x", ask: "Which?" }) } }), /x.*ask/);
  assert.throws(() => defineAction({ ...base, input: { x: field.string({ label: "X", description: "x", protocolOnly: false as unknown as true }) } }), /x.*protocolOnly: true without arg/);
  assert.throws(() => defineAction({ ...base, output: { x: field.string({ label: "X", description: "x", optional: true, protocolOnly: true }) } }), /x.*protocolOnly/);
  assert.doesNotThrow(() => defineAction({ ...base, input: { ...base.input, key: field.string({ label: "Key", description: "k", optional: true, protocolOnly: true }) } }));
  assert.doesNotThrow(() => defineAction({ ...base, id: "share", consent: "person-only", personOnly: { reason: "Only they share.", how: "with Share" } }));
});

test("unknown action and nested field options name the nearest option", () => {
  assert.throws(() => defineAction({ ...base, confrim: "Sure?" } as never), /action "pin_recipe": confrim is not an option\. Fix: did you mean confirm\?/);
  assert.throws(() => defineAction({ ...base, input: { n: field.integer({ label: "N", description: "n", optinal: true } as never) } }), /input "n": optinal is not an option\. Fix: did you mean optional\?/);
  assert.throws(() => defineAction({ ...base, input: { n: field.integer({ label: "N", description: "n", maximum: 4 } as never) } }), /maximum is not an option\. Fix: did you mean max\?/);
  assert.throws(() => defineAction({ ...base, input: { n: field.string({ label: "N", description: "n", maxLenght: 4 } as never) } }), /maxLenght is not an option\. Fix: did you mean maxLength\?/);
  assert.throws(() => defineAction({ ...base, idempotant: true } as never), /idempotant is not an option\. Fix: did you mean idempotent\?/);
  assert.throws(() => defineAction({ ...base, input: { group: field.group({ label: "Group", description: "g", protocolOnly: true, fields: { n: field.integer({ label: "N", description: "n", maximum: 4 } as never) } }) } }), /maximum is not an option/);
  assert.throws(() => defineAction({ ...base, title: "Pin" } as never), /title is not an option\. Fix: drop title, or use one of id, /);
  assert.throws(() => defineAction({ ...base, errors: [{ code: "gone", means: "It is gone.", fix: "List them.", hint: "x" }] } as never), /error "gone": hint is not an option/);
  assert.throws(() => defineActions("pins", [], { tol: "pins" } as never), /tol is not an option\. Fix: did you mean tool\?/);
});

test("an option on a kind of field that doesn't take it is refused, wherever the field sits", () => {
  const n = field.integer({ label: "N", description: "n", maxLength: 4 } as never);
  assert.throws(() => defineAction({ ...base, input: { n } }), /input "n": maxLength is only for a string field, and this is an integer\. Fix: drop maxLength\./);
  assert.throws(() => defineAction({ ...base, input: { list: field.list({ label: "List", description: "l", protocolOnly: true, of: n }) } }), /maxLength is only for a string field/);
  assert.throws(() => defineAction({ ...base, input: { s: field.string({ label: "S", description: "s", max: 4 } as never) } }), /max is only for a number or integer field/);
});

test("a person-only how that starts a new sentence is refused, showing how the refusal would read", () => {
  const pay = (how: string) => defineAction({ ...base, id: "pay_fine", consent: "person-only", personOnly: { reason: "Paying is the person's to do.", how } });
  assert.throws(() => pay("Open Account and press Pay fine."), /"Ask the person, who does it Open Account and press Pay fine"\. Fix: .*with Pay in Account/);
  assert.match(refusal(pay("with Pay fine in Account.")).summary, /who does it with Pay fine in Account\.$/);
});

test("defineActions refuses two actions that collide on any surface, naming both", () => {
  const a = defineAction({ ...base, id: "pin_recipe" });
  const b = defineAction({ ...base, id: "pin_recipe_now", cli: "pin-recipe" });
  assert.throws(() => defineActions("x", [a, b]), /pin_recipe.*pin_recipe_now.*CLI words "pin-recipe"/);
  assert.throws(() => defineActions("x", [a, a]), /used twice/);
  assert.throws(() => defineActions("Bad Name", [a]), /set name/);
  // Two ids whose camelCase names agree would generate one Swift type and one Reins node.
  assert.throws(() => defineActions("x", [defineAction({ ...base, id: "add_item2" }), defineAction({ ...base, id: "add_item_2" })]), /add_item2.*add_item_2/);
  // get_list.itemsKind and get_list_items.kind would both be the Swift enum GetListItemsKindValue.
  const kind = (name: string) => ({ [name]: field.enum({ label: "Kind", description: "x", values: ["a"], optional: true }) });
  assert.throws(
    () => defineActions("x", [defineAction({ ...base, id: "get_list", input: kind("itemsKind") }), defineAction({ ...base, id: "get_list_items", input: kind("kind") })]),
    /get_list.*get_list_items.*Swift enum type "GetListItemsKindValue"/,
  );
});

test("MCP annotations are web's effectAnnotations for each consent class", () => {
  assert.deepEqual(annotationsOf(getShoppingList), { readOnlyHint: true, destructiveHint: false, openWorldHint: false });
  assert.deepEqual(annotationsOf(addShoppingListItem), { readOnlyHint: false, destructiveHint: false, openWorldHint: false });
  assert.deepEqual(annotationsOf(shareShoppingList), { readOnlyHint: false, destructiveHint: true, openWorldHint: true });
});

test("the typed refusal is web's refused outcome with a person-only error, named by the label a person knows", () => {
  const problem = "You can't place an order or pay for the person; only they can. Ask the person, who does it with Place order on the shopping list";
  const message = `Place order: ${problem}.`;
  // web's cli.ts answer to a person-only word under --json, outcome({ action, state: "refused", summary, error }), with
  // the label in place of the command words in what a person reads.
  assert.deepEqual(refusal(placeGroceryOrder), {
    ax: "outcome/1",
    action: "list order",
    effect: "private",
    audience: { only: true, who: "only you" },
    target: null,
    state: "refused",
    summary: message,
    postcondition: { checked: false, holds: null, how: "not checked" },
    receipt: null,
    next: [],
    error: { code: "person-only", exit: 2, thing: "list order", problem, fix: null, message },
  });
  assert.throws(() => refusal(addShoppingListItem), /not person-only/);
});

test("the input schema: types, descriptions, minimum, required only what is required, nothing extra", () => {
  assert.deepEqual(inputSchema(addShoppingListItem), {
    type: "object",
    properties: {
      name: { type: "string", description: 'What to buy, as the person said it, such as "oat milk".' },
      quantity: { type: "number", description: "How many or how much.", exclusiveMinimum: 0 },
      unit: { type: "string", description: "The unit of the quantity, such as g, cups or cans." },
      idempotencyKey: { type: "string", description: "Send the same key again when retrying this exact call, and the item is added once." },
    },
    required: ["name"],
    additionalProperties: false,
  });
  assert.deepEqual(inputSchema(placeGroceryOrder).properties, { store: { type: "string", description: "Which store delivers.", enum: ["corner", "market"] } });
});

test("the CLI projection is a defineCommand definition: args, optional flags, effect", () => {
  assert.deepEqual(toCommand(addShoppingListItem), {
    name: "list add",
    summary: addShoppingListItem.agent,
    effect: "private",
    args: [{ name: "name", description: 'What to buy, as the person said it, such as "oat milk".', required: true }],
    flags: {
      quantity: { type: "number", description: "How many or how much.", exclusiveMinimum: 0 },
      unit: { type: "string", description: "The unit of the quantity, such as g, cups or cans." },
      "idempotency-key": { type: "string", description: "Send the same key again when retrying this exact call, and the item is added once." },
    },
    output: "{ id, name }",
  });
  assert.equal(toCommand(getShoppingList).readOnly, true);
  assert.equal(toCommand(shareShoppingList).effect, "others");
  assert.deepEqual(toCommand(shareShoppingList).flags, {
    "can-edit": { type: "boolean", description: "Whether they may change the list, not only see it." },
    message: { type: "string", description: "A note to send with the invitation. It may run over several lines." },
  });
  assert.throws(() => toCommand(placeGroceryOrder), /person-only/);
});

test("an optional word is an args entry without required, after the required ones, and its usage is bracketed", () => {
  const find = defineAction({
    ...base,
    id: "find_recipe",
    cli: "recipe find",
    input: {
      recipe: field.string({ label: "Recipe", description: "The recipe's id.", arg: true }),
      sort: field.enum({ label: "Sort", description: "How to order the results.", values: ["newest", "name"], optional: true, arg: true }),
      cook: field.string({ label: "Cook", description: "Whose cooking to show.", optional: true, arg: true }),
    },
  });
  assert.deepEqual(toCommand(find).args, [
    { name: "recipe", description: "The recipe's id.", required: true },
    { name: "sort", description: "How to order the results.", values: ["newest", "name"] },
    { name: "cook", description: "Whose cooking to show." },
  ]);
  assert.match(renderActions(defineActions("kitchen", [find], { tool: "kitchen" })).get("web.ts")!, /"find-recipe": "kitchen recipe find <recipe> \[<sort>\] \[<cook>\]"/);
});

test("a required word after an optional one is refused, naming both with the fix; optional words may follow each other", () => {
  const word = (label: string, optional = false) => field.string({ label, description: `The ${label.toLowerCase()}.`, arg: true, ...(optional ? { optional: true } : {}) });
  assert.throws(
    () => defineAction({ ...base, input: { app: word("App", true), item: word("Item") } }),
    /"item": a required arg comes after the optional arg "app"; a positional can't be skipped\. Fix: make "item" optional, or put it before "app"\./,
  );
  // A flag between them doesn't make the required word skippable: only the order of the words counts.
  assert.throws(
    () => defineAction({ ...base, input: { app: word("App", true), quantity: field.number({ label: "Quantity", description: "How many.", optional: true }), item: word("Item") } }),
    /"item": a required arg comes after the optional arg "app"/,
  );
  assert.doesNotThrow(() => defineAction({ ...base, input: { item: word("Item"), app: word("App", true), store: word("Store", true) } }));
});

test("arg is refused on a number, boolean, output, nullable word, or a structured field, and allowed on an optional enum", () => {
  const at = (input: Record<string, unknown>) => () => defineAction({ ...base, input: input as never });
  assert.throws(at({ n: field.number({ label: "N", description: "n", arg: true }) }), /n.*arg is only for an input string or enum field.*Fix: drop arg/);
  assert.throws(at({ b: field.boolean({ label: "B", description: "b", arg: true }) }), /b.*arg is only for an input string or enum field/);
  assert.throws(at({ s: field.string({ label: "S", description: "s", arg: true, optional: true, nullable: true }) }), /s.*a positional arg can't be nullable.*Fix:/);
  assert.throws(() => defineAction({ ...base, output: { x: field.string({ label: "X", description: "x", arg: true }) } }), /x.*arg is only for an input/);
  assert.throws(at({ xs: field.list({ label: "Xs", description: "xs", of: field.string({ label: "X", description: "x" }), arg: true, protocolOnly: true } as never) }), /never a CLI argument/);
  assert.throws(at({ g: field.group({ label: "G", description: "g", fields: {}, arg: true, protocolOnly: true } as never) }), /never a CLI argument/);
  assert.throws(
    at({ o: field.oneOf({ label: "O", description: "o", options: [field.integer({ label: "Days", description: "Days." }), field.boolean({ label: "Yes", description: "Yes." })], arg: true, protocolOnly: true } as never) }),
    /never a CLI argument/,
  );
  assert.doesNotThrow(at({ sort: field.enum({ label: "Sort", description: "How to order.", values: ["newest"], optional: true, arg: true }) }));
});

test("the fixture's optional words are optional on the CLI, MCP and WebMCP, and an enum word keeps its values", () => {
  assert.deepEqual(toCommand(getShoppingList).args, [
    { name: "sort", description: "How to order the items.", values: ["added", "name"], default: "added" },
    { name: "store", description: "Only the items for this store, by its name; every store when left out." },
  ]);
  assert.deepEqual(inputSchema(getShoppingList).required, []);
  assert.deepEqual(inputSchema(getShoppingList).properties.sort, { type: "string", description: "How to order the items.", enum: ["added", "name"], default: "added" });
  assert.deepEqual(toWebMcpTool(getShoppingList).inputSchema.properties.store, { type: "string", description: "Only the items for this store, by its name; every store when left out." });
  assert.equal(JSON.parse(renderActions(shopping).get("commands.json")!).commands[0].args.every((a: { required?: boolean }) => a.required === undefined), true);
});

test("MCP and WebMCP tools carry the agent's description and the consent hints", () => {
  const tool = toMcpTool(addShoppingListItem);
  assert.equal(tool.name, "add_shopping_list_item");
  assert.equal(tool.title, "Add to list");
  assert.equal(tool.description, addShoppingListItem.agent);
  assert.deepEqual(tool.inputSchema, inputSchema(addShoppingListItem));
  assert.deepEqual(tool.outputSchema?.required, ["id", "name"]);
  assert.equal(toMcpTool(shareShoppingList).outputSchema, undefined);
  assert.deepEqual(toWebMcpTool(shareShoppingList).annotations, { readOnlyHint: false, consequentialHint: true });
  assert.deepEqual(toWebMcpTool(getShoppingList).annotations, { readOnlyHint: true, consequentialHint: false });
});

test("the generated JSON lists person-only actions only as refusals, on every agent door", () => {
  const files = renderActions(shopping);
  const mcp = JSON.parse(files.get("mcp.json")!);
  assert.deepEqual(mcp.tools.map((t: { name: string }) => t.name), ["get_shopping_list", "add_shopping_list_item", "remove_shopping_list_item", "share_shopping_list"]);
  assert.deepEqual(mcp.refusals, { place_grocery_order: refusal(placeGroceryOrder) });
  const web = JSON.parse(files.get("webmcp.json")!);
  assert.equal(web.tools.length, 4);
  assert.deepEqual(web.refusals, mcp.refusals);
  const cli = JSON.parse(files.get("commands.json")!);
  assert.deepEqual(cli.personOnly, { "list order": { reason: placeGroceryOrder.personOnly!.reason, how: placeGroceryOrder.personOnly!.how, source: placeGroceryOrder.source } });
  assert.equal(cli.commands.length, 4);
  assert.deepEqual(JSON.parse(files.get("actions.json")!).actions.map((a: { id: string }) => a.id), shopping.actions.map((a) => a.id));
});

test("the web projection feeds defineComponentAx and bindAx, and gives each control its props", () => {
  const web = renderActions(shopping).get("web.ts")!;
  assert.match(web, /"data-ax-action": "add-shopping-list-item"/);
  assert.match(web, /\{ id: "place-grocery-order", summary: "Order everything on your list and pay for it\.", effect: "private", personOnly: "You can't place an order or pay for the person; only they can\." \}/);
  assert.match(web, /\{ id: "share-shopping-list", summary: "Share your shopping list with someone in your household\.", effect: "others", agent: true \}/);
  assert.match(web, /"add-shopping-list-item": "shop list add <name>"/);
  assert.match(web, /refuseAs: \{\s*"place-grocery-order": "shop list order"/);
});

test("fromCli gives a CLI run() the declaration's field names, so every door calls one handler", async () => {
  const web = (await import("./fixtures/actions/generated/web.ts")) as {
    fromCli: (action: string, input: Record<string, unknown>) => Record<string, unknown>;
  };
  assert.deepEqual(web.fromCli("share-shopping-list", { with: "sam", "can-edit": true }), { with: "sam", canEdit: true });
  assert.deepEqual(web.fromCli("add-shopping-list-item", { name: "flour", quantity: 2 }), { name: "flour", quantity: 2 });
});

test("every generated file names its generator and set, and renders the same twice", () => {
  const a = renderActions(shopping);
  const b = renderActions(shopping);
  assert.deepEqual([...a.keys()].sort(), ["OuroActions.swift", "OuroActionsReins.swift", "actions.json", "commands.json", "mcp.json", "web.ts", "webmcp.json"]);
  for (const [path, text] of a) {
    assert.equal(text, b.get(path));
    assert.match(text, /ouro-actions \d+\.\d+\.\d+/, `${path} has no header`);
    assert.match(text, /"?shopping"?/, `${path} doesn't name its set`);
  }
});

test("the drift check passes the committed fixture and names every drift: changed, missing, extra", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const dir = new URL("./fixtures/actions/generated/", import.meta.url);
  const committed = new Map<string, string>();
  for (const name of (await readdir(dir)).sort()) committed.set(name, await readFile(new URL(name, dir), "utf8"));
  assert.deepEqual(checkGenerated(shopping, committed), []);

  const drifted = new Map(committed);
  drifted.set("mcp.json", committed.get("mcp.json")!.replace('"readOnlyHint": true', '"readOnlyHint": false'));
  drifted.delete("web.ts");
  drifted.set("extra.json", "{}");
  const problems = checkGenerated(shopping, drifted);
  assert.equal(problems.length, 3);
  assert.match(problems[0]!, /^mcp\.json:\d+: drifted from its declaration: expected ".*readOnlyHint\\": true.*", found ".*readOnlyHint\\": false/);
  assert.match(problems[1]!, /^web\.ts: missing/);
  assert.match(problems[2]!, /^extra\.json: not generated from any declaration/);
});

test("compareMcp passes the generated tools and names each way a live server drifts", () => {
  const generated = JSON.parse(renderActions(shopping).get("mcp.json")!);
  assert.deepEqual(compareMcp(shopping, generated), []);
  assert.deepEqual(compareMcp(shopping, generated.tools), []);
  const tools = structuredClone(generated.tools) as Record<string, unknown>[];
  tools[1]!["description"] = "Adds an item.";
  (tools[1]!["inputSchema"] as { required: string[] }).required = [];
  tools[3]!["annotations"] = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  tools.splice(0, 1);
  tools.push({ name: "place_grocery_order", description: "", inputSchema: {} }, { name: "secret_tool", description: "", inputSchema: {} });
  const problems = compareMcp(shopping, { tools });
  const starts = [
    "get_shopping_list: declared but the server doesn't list it",
    "add_shopping_list_item: description drifted",
    "add_shopping_list_item: input schema drifted",
    "share_shopping_list: annotation destructiveHint",
    "share_shopping_list: annotation openWorldHint",
    "place_grocery_order: is person-only but the server lists it",
    "secret_tool: the server lists a tool no declaration has",
  ];
  assert.equal(problems.length, starts.length, problems.join("\n"));
  starts.forEach((start, i) => assert.ok(problems[i]!.startsWith(start), `${problems[i]} should start with ${start}`));
  assert.match(compareMcp(shopping, { nope: 1 })[0]!, /not a tools\/list result/);

  // A missing hint is MCP's default (readOnlyHint false, destructiveHint and openWorldHint true), which is right for a
  // consequential action and wrong for a read; a null entry and a tool listed twice are named, not thrown.
  const defaults = structuredClone(generated.tools) as Record<string, unknown>[];
  delete defaults[3]!["annotations"];
  assert.deepEqual(compareMcp(shopping, { tools: defaults }), []);
  delete defaults[0]!["annotations"];
  assert.ok(compareMcp(shopping, { tools: defaults }).some((p) => p.startsWith("get_shopping_list: annotation readOnlyHint")));
  const odd = [...(structuredClone(generated.tools) as unknown[]), null, structuredClone(generated.tools[1])];
  const oddProblems = compareMcp(shopping, { tools: odd });
  assert.ok(oddProblems.some((p) => /^tools\[\d+\]: is not a tool with a name/.test(p)), oddProblems.join("\n"));
  assert.ok(oddProblems.some((p) => p.startsWith("add_shopping_list_item: the server lists it twice")), oddProblems.join("\n"));
});

test("the CLI: check exits 0 on the fixture and 1 with findings on drift; usage exits 2", async () => {
  const { mkdtemp, cp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const decl = new URL("./fixtures/actions/shopping.actions.mts", import.meta.url).pathname;
  const gen = new URL("./fixtures/actions/generated", import.meta.url).pathname;
  const run = async (argv: string[]) => {
    let out = "";
    let err = "";
    const code = await main(argv, { out: (s) => void (out += s), err: (s) => void (err += s) });
    return { code, out, err };
  };
  const ok = await run(["check", decl, gen]);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /5 actions, every projection matches its declaration/);

  const tmp = await mkdtemp(join(tmpdir(), "ouro-actions-"));
  try {
    await cp(gen, tmp, { recursive: true });
    await writeFile(join(tmp, "webmcp.json"), "{}\n");
    const bad = await run(["check", decl, tmp]);
    assert.equal(bad.code, 1);
    assert.match(bad.err, /^ouro-actions: webmcp\.json:1: drifted/);
    const fresh = join(tmp, "fresh");
    assert.equal((await run(["generate", decl, fresh])).code, 0);
    assert.equal((await run(["check", decl, fresh])).code, 0);
    // A subfolder of the generated folder is not a generated file, and reading it doesn't throw.
    const withSub = await run(["check", decl, tmp]);
    assert.equal(withSub.code, 1);
    assert.doesNotMatch(withSub.err, /fresh|EISDIR/);
    await writeFile(join(tmp, "tools.json"), JSON.stringify({ tools: [] }));
    assert.equal((await run(["compare-mcp", decl, join(tmp, "tools.json")])).code, 1);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  assert.equal((await run(["frobnicate"])).code, 2);
});

test("the generator's version is core's version", async () => {
  const { readFile } = await import("node:fs/promises");
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  assert.equal(ACTIONS_VERSION, pkg.version);
});

test("the Rust crate install pin includes its MCP server and work events", async () => {
  const { readFile } = await import("node:fs/promises");
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  const readme = await readFile(new URL("../rust/ouro-ax/README.md", import.meta.url), "utf8");
  assert.match(readme, new RegExp(`tag = "v${pkg.version}"`));
  // The pin follows each release; the first release with the server stays the one that shipped it.
  assert.match(readme, /`v1\.14\.0` is the first release that includes the MCP server and work events\./);
});

test("Swift: one App Intent per agent door, the person's button, confirmation only when consequential, escaped strings", () => {
  const swift = renderActions(shopping).get("OuroActions.swift")!;
  assert.match(swift, /public struct AddShoppingListItemIntent: AppIntent \{/);
  assert.match(swift, /public var quantity: Double\?/);
  assert.match(swift, /public struct AddShoppingListItemButton<Label: View>: View \{/);
  // Only the consequential intent asks: both of its requestConfirmation calls (one form per OS range, #214) and no other.
  const shareIntent = swift.match(/public struct ShareShoppingListIntent: AppIntent \{[\s\S]*?\n\}/)![0];
  assert.equal(shareIntent.match(/requestConfirmation\(/g)?.length, 2);
  assert.equal(swift.match(/requestConfirmation\(/g)?.length, 2);
  // The confirmation goes through a hook a test sets, only for a consequential action, and the declared question is its default.
  assert.match(swift, /public enum ShareShoppingListAction \{[\s\S]*?public static var confirm: \(@MainActor @Sendable \(ShareShoppingListInput\) async throws -> Void\)\?/);
  assert.match(shareIntent, /if let confirm = ShareShoppingListAction\.confirm \{\n\s+try await confirm\(self\.input\)\n\s+\} else if #available/);
  assert.equal(swift.match(/static var confirm/g)?.length, 1);
  assert.doesNotMatch(swift, /PlaceGroceryOrderIntent/);
  assert.match(swift, /IntentDescription\("Add an item to your shopping list\./);
  assert.match(swift, /description: "What to buy, as the person said it, such as \\"oat milk\\"\."/);
  // An enum's Swift type is the action, the field and "Value", so it can't clash with another generated type.
  assert.match(swift, /public enum GetShoppingListShowValue: String/);
  const tricky = defineActions("tricky", [defineAction({ ...base, label: 'Pin \\ "it"', description: "A \\ path." })]);
  const trickySwift = renderActions(tricky).get("OuroActions.swift")!;
  assert.match(trickySwift, /LocalizedStringResource = "Pin \\\\ \\"it\\""/);
  const reins = renderActions(shopping).get("OuroActionsReins.swift")!;
  assert.match(reins, /public static func addShoppingListItem\(\) -> ReinsAction/);
  assert.match(reins, /public static func placeGroceryOrder\(\) -> ReinsAction/);
});

test("Swift: a consequential intent asks with requestConfirmation(dialog:) from iOS 18 and macOS 15, and with the deprecated form only before them (#214)", () => {
  const swift = renderActions(shopping).get("OuroActions.swift")!;
  const intent = swift.match(/public struct ShareShoppingListIntent: AppIntent \{[\s\S]*?\n\}/)![0];
  // The replacement starts at exactly these versions (AppIntents' swiftinterface in Xcode 27.2). Swift doesn't warn about
  // the else at a deployment target that meets them, so the file builds there with no warning (scripts/apple-check.sh).
  assert.ok(intent.includes([
    "        // Consequential: the person says yes before it acts.",
    "        if let confirm = ShareShoppingListAction.confirm {",
    "            try await confirm(self.input)",
    "        } else if #available(iOS 18.0, macOS 15.0, watchOS 11.0, tvOS 18.0, visionOS 2.0, *) {",
    "            try await requestConfirmation(dialog: IntentDialog(ShareShoppingListAction.confirmation))",
    "        } else {",
    "            // Before iOS 18 and macOS 15, every form that asks in the app's words is deprecated (Xcode 27.2), so an",
    "            // app that supports those systems gets this one warning.",
    "            try await requestConfirmation(result: .result(dialog: IntentDialog(ShareShoppingListAction.confirmation)))",
    "        }",
    "        let input = self.input",
  ].join("\n")), "the hook first, then the current form behind #available, then the deprecated one");
  assert.equal(swift.match(/requestConfirmation\(dialog:/g)?.length, 1);
  assert.equal(swift.match(/requestConfirmation\(result:/g)?.length, 1);
});

test("Swift: a protocol-only field stays off the App Intent and Reins, ask becomes Siri's question, and the intent speaks", () => {
  const swift = renderActions(shopping).get("OuroActions.swift")!;
  const intent = swift.match(/public struct AddShoppingListItemIntent: AppIntent \{[\s\S]*?\n\}/)![0];
  // The input keeps it, so every door hands the handler one type; the person's doors never set it.
  assert.match(swift, /public struct AddShoppingListItemInput[\s\S]*?public var idempotencyKey: String\?/);
  assert.doesNotMatch(intent, /idempotencyKey/);
  assert.match(intent, /AddShoppingListItemInput\(name: name, quantity: quantity, unit: unit\)/);
  assert.match(intent, /@Parameter\(title: "Item", description: "[^"]*\\"oat milk\\"\.", requestValueDialog: "What should I add to your list\?"\)/);
  assert.equal(swift.match(/requestValueDialog/g)?.length, 1);
  // The intent always provides a dialog: the app's words for the result or the error, else "Done." and a throw.
  assert.match(intent, /some IntentResult & ProvidesDialog/);
  assert.match(intent, /if let dialog = AddShoppingListItemAction\.dialog \{ return \.result\(dialog: try await dialog\(input, result\)\) \}/);
  assert.match(intent, /_ = try result\.get\(\)\n\s+return \.result\(dialog: "Done\."\)/);
  assert.match(swift, /public static var dialog: \(@MainActor @Sendable \(AddShoppingListItemInput, Result<AddShoppingListItemOutput, any Error>\) async throws -> IntentDialog\)\?/);
  // A person-only action has no intent, so nothing to speak.
  assert.doesNotMatch(swift, /PlaceGroceryOrderInput, Result</);
  const reins = renderActions(shopping).get("OuroActionsReins.swift")!;
  assert.match(reins, /extension AddShoppingListItemInput: ReinsInput \{\n.*\["name": \.string, "quantity": \.number, "unit": \.string\], required: \["name"\]/);
});

test("the press origins and the call doors are core's names, in order, and frozen", () => {
  assert.deepEqual(PRESS_ORIGINS, ["pointer", "keyboard", "assistive-technology"]);
  assert.deepEqual(CALL_DOORS, ["person", "agent"]);
  assert.ok(Object.isFrozen(PRESS_ORIGINS) && Object.isFrozen(CALL_DOORS));
});

test("the Rust work event's press origins are the action model's, in order", async () => {
  const { readFile } = await import("node:fs/promises");
  const rust = await readFile(new URL("../rust/ouro-ax/src/work_event.rs", import.meta.url), "utf8");
  const declared = /pub const PRESS_ORIGINS: \[&str; (\d+)\] = \[([^\]]*)\];/.exec(rust);
  assert.ok(declared, "rust/ouro-ax/src/work_event.rs declares PRESS_ORIGINS");
  const rustOrigins = [...declared[2]!.matchAll(/"([^"]*)"/g)].map((origin) => origin[1]);
  assert.deepEqual(rustOrigins, [...PRESS_ORIGINS]);
  assert.equal(Number(declared[1]), PRESS_ORIGINS.length);
});

test("a call's record: a person's press has an origin, an agent's call has none, and each broken rule names its fix", () => {
  const presses: ActionCall[] = PRESS_ORIGINS.map((origin) => ({ action: "add_shopping_list_item", door: "person", origin }));
  for (const call of presses) assert.deepEqual(actionCallProblems(call), [], `a press by ${call.origin}`);
  assert.deepEqual(actionCallProblems({ action: "add_shopping_list_item", door: "agent", origin: null } satisfies ActionCall), []);
  assert.deepEqual(actionCallProblems({ action: "add_shopping_list_item", door: "agent" }), [], "an agent's call may leave origin out");
  // An audit entry carries more than the call; the rules read only action, door and origin.
  assert.deepEqual(actionCallProblems({ at: "2026-12-13T12:00:00Z", action: "share_shopping_list", door: "person", origin: "keyboard", state: "done" }), []);
  const broken: [unknown, RegExp][] = [
    [{ action: "add_shopping_list_item", door: "person" }, /^a press at the person's door has origin missing\. Fix: one of pointer, keyboard, assistive-technology, the one the kit saw\.$/],
    [{ action: "add_shopping_list_item", door: "person", origin: null }, /has origin null\. Fix: one of pointer, keyboard, assistive-technology/],
    [{ action: "add_shopping_list_item", door: "person", origin: "mouse" }, /has origin "mouse"\. Fix/],
    [{ action: "add_shopping_list_item", door: "agent", origin: "pointer" }, /^an agent's call has origin "pointer", and only a person's press has one\. Fix: origin: null\.$/],
    [{ action: "add_shopping_list_item", door: "mcp", origin: null }, /^door is "mcp"\. Fix: "person" for the person's own press, or "agent" for any agent door\.$/],
    [{ action: "add_shopping_list_item", origin: null }, /^door is missing\. Fix/],
    [{ action: "Add item", door: "agent", origin: null }, /^action is "Add item"\. Fix: the action's snake_case id, such as "add_shopping_list_item"\.$/],
    [{ door: "agent", origin: null }, /^action is missing\. Fix/],
    [null, /^a call is null, not an object\. Fix: \{ action: "<id>", door: "person", origin: "pointer" \}, or \{ action: "<id>", door: "agent", origin: null \}\.$/],
    [undefined, /^a call is undefined, not an object\./],
    [["person", "pointer"], /^a call is \["person","pointer"\], not an object\./],
    ["pointer", /^a call is "pointer", not an object\./],
  ];
  for (const [call, problem] of broken) {
    const problems = actionCallProblems(call);
    assert.equal(problems.length, 1, `one problem for ${JSON.stringify(call)}: ${problems.join(" | ")}`);
    assert.match(problems[0]!, problem);
  }
  assert.equal(actionCallProblems({ action: "x y", door: "robot", origin: "pointer" }).length, 2, "each broken rule is its own problem");
});

test("Swift: a press by any origin runs one handler with the same input; only the call's record has the door and origin", () => {
  const swift = renderActions(shopping).get("OuroActions.swift")!;
  // Core's names, and one record hook the app sets.
  assert.match(swift, /public enum OuroPressOrigin: String, Codable, Sendable, Hashable, CaseIterable \{\n {4}case pointer, keyboard\n {4}case assistiveTechnology = "assistive-technology"\n/);
  assert.match(swift, /public enum OuroActionDoor: Sendable, Hashable \{\n {4}case person\(OuroPressOrigin\)\n {4}case agent\n\}/);
  assert.match(swift, /@MainActor public static var called: \(@MainActor @Sendable \(OuroActionCall, \(any Error\)\?\) -> Void\)\?/);
  assert.equal(swift.match(/static var called/g)?.length, 1);
  // macOS tells a key press from a click by the event that ran the action; elsewhere it is a pointer.
  assert.match(swift, /#if os\(macOS\)\n\s+return NSApp\?\.currentEvent\?\.type == \.keyDown \? \.keyboard : \.pointer\n\s+#else\n\s+return \.pointer\n\s+#endif/);
  for (const a of shopping.actions) {
    const P = a.names.pascal;
    const button = swift.match(new RegExp(`public struct ${P}Button<Label: View>: View \\{[\\s\\S]*?\\n\\}`))![0];
    // Every button, a person-only one too, is the person's door: it runs no App Intent, and every origin goes to one press.
    assert.doesNotMatch(button, /Button\(intent:/, `${a.id}'s button runs no App Intent`);
    assert.match(button, /let origin = OuroPressOrigin\.ofButtonAction\(\)\n\s+Task \{ await press\(origin\) \}/, `${a.id}: a pointer or the keyboard`);
    assert.match(button, /\.accessibilityAction \{ Task \{ await press\(\.assistiveTechnology\) \} \}/, `${a.id}: assistive technology`);
    assert.match(button, new RegExp(`do \\{ _ = try await ${P}Action\\.press\\(input, origin: origin\\) \\} catch \\{ ${P}Action\\.failed\\?\\(error\\) \\}`), `${a.id}: one press, with the button's input`);
    // The press reaches the handler through the person's door, and the handler gets the input alone.
    assert.match(swift, new RegExp(`public static func press\\(_ input: ${P}Input, origin: OuroPressOrigin\\) async throws -> ${P}Output \\{\\n\\s+try await run\\(input, door: \\.person\\(origin\\)\\)`));
    assert.match(swift, new RegExp(`public static var perform: \\(@MainActor @Sendable \\(${P}Input\\) async throws -> ${P}Output\\)\\?`));
    assert.match(swift, new RegExp(`public enum ${P}Action \\{[\\s\\S]*?public static var failed: `));
  }
  // An App Intent is an agent's door; every door's call is recorded, success or error; Reins calls the handler alone.
  assert.equal(swift.match(/\.run\(input, door: \.agent\)/g)?.length, shopping.actions.filter((a) => a.consent !== "person-only").length);
  assert.equal(swift.match(/OuroActions\.called\?\(call, (nil|error)\)/g)?.length, shopping.actions.length * 2);
  const reins = renderActions(shopping).get("OuroActionsReins.swift")!;
  assert.match(reins, /\{ input in _ = try await AddShoppingListItemAction\.run\(input\) \}/);
  assert.doesNotMatch(reins, /door: \.|\.press\(/);
});

test("compareMcp's undeclared list lets an app move tool by tool, and it can only shrink", () => {
  const generated = JSON.parse(renderActions(shopping).get("mcp.json")!);
  const legacy = { name: "get_recipe", description: "Read a recipe.", inputSchema: { type: "object" } };
  const tools = [...generated.tools, legacy];
  assert.deepEqual(compareMcp(shopping, { tools }), ["get_recipe: the server lists a tool no declaration has. Fix: declare it with defineAction."]);
  assert.deepEqual(compareMcp(shopping, { tools }, { undeclared: ["get_recipe"] }), []);
  // A declared tool still drifts as before, undeclared list or not.
  const drifted = structuredClone(tools);
  drifted[1].description = "Adds.";
  assert.ok(compareMcp(shopping, { tools: drifted }, { undeclared: ["get_recipe"] })[0]!.startsWith("add_shopping_list_item: description drifted"));
  assert.deepEqual(compareMcp(shopping, { tools }, { undeclared: ["get_recipe", "add_shopping_list_item", "gone_tool"] }), [
    "add_shopping_list_item: is declared, so it isn't undeclared any more. Fix: take it off the undeclared list.",
    "gone_tool: is on the undeclared list but the server doesn't list it. Fix: take it off the undeclared list.",
  ]);
});

test("the CLI: compare-mcp takes --undeclared <names.json>; anything else after it is a usage error", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const decl = new URL("./fixtures/actions/shopping.actions.mts", import.meta.url).pathname;
  const run = async (argv: string[]) => {
    let out = "";
    let err = "";
    const code = await main(argv, { out: (s) => void (out += s), err: (s) => void (err += s) });
    return { code, out, err };
  };
  const tmp = await mkdtemp(join(tmpdir(), "ouro-actions-"));
  try {
    const generated = JSON.parse(renderActions(shopping).get("mcp.json")!);
    await writeFile(join(tmp, "tools.json"), JSON.stringify({ tools: [...generated.tools, { name: "get_recipe", description: "", inputSchema: {} }] }));
    await writeFile(join(tmp, "undeclared.json"), JSON.stringify(["get_recipe"]));
    await writeFile(join(tmp, "bad.json"), JSON.stringify({ get_recipe: true }));
    assert.equal((await run(["compare-mcp", decl, join(tmp, "tools.json")])).code, 1);
    const ok = await run(["compare-mcp", decl, join(tmp, "tools.json"), "--undeclared", join(tmp, "undeclared.json")]);
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /the live tools match their declarations/);
    const bad = await run(["compare-mcp", decl, join(tmp, "tools.json"), "--undeclared", join(tmp, "bad.json")]);
    assert.equal(bad.code, 2);
    assert.match(bad.err, /not a JSON array of tool names/);
    assert.equal((await run(["compare-mcp", decl, join(tmp, "tools.json"), "--undeclared"])).code, 2);
    assert.equal((await run(["check", decl, tmp, "--undeclared", join(tmp, "undeclared.json")])).code, 2);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("Swift: an intent can take an App Entity, return a value to Shortcuts and open the app", () => {
  const swift = renderActions(shopping).get("OuroActions.swift")!;
  // get_shopping_list: opensApp, and one `returned` output handed to Shortcuts along with the dialog.
  assert.match(swift, /public struct GetShoppingListIntent: AppIntent \{[\s\S]*?public static let openAppWhenRun = true/);
  assert.match(swift, /public func perform\(\) async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog \{[\s\S]*?let said: IntentDialog = try await GetShoppingListAction\.dialog\?\(input, result\) \?\? "Done\."\n        return \.result\(value: try result\.get\(\)\.items, dialog: said\)/);
  // An intent that declares neither returns a dialog only and does not open the app.
  assert.match(swift, /public func perform\(\) async throws -> some IntentResult & ProvidesDialog \{/);
  assert.equal(swift.match(/openAppWhenRun/g)?.length, 1);
  assert.equal(swift.match(/ReturnsValue</g)?.length, 1);
  // share_shopping_list: `with` is a HouseholdMemberEntity in the intent and a plain string in Input, MCP and the CLI.
  assert.match(swift, /@Parameter\(title: "With", description: [^\n]*\)\n    public var with: HouseholdMemberEntity\n/);
  assert.match(swift, /self\.with = HouseholdMemberEntity\(id: input\.with\)/);
  assert.match(swift, /ShareShoppingListInput\(with: with\.id, canEdit: canEdit, message: message\)/);
  assert.match(swift, /public struct ShareShoppingListInput: Codable, Sendable, Hashable \{\n    public var with: String\n/);
  assert.equal((inputSchema(shareShoppingList).properties["with"] as { type: string }).type, "string");
  // An optional entity is optional on both sides.
  const optional = defineActions("optional", [defineAction({ ...base, input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", optional: true, entity: "RecipeEntity" }) } })]);
  const optionalSwift = renderActions(optional).get("OuroActions.swift")!;
  assert.match(optionalSwift, /public var recipe: RecipeEntity\?/);
  assert.match(optionalSwift, /self\.recipe = input\.recipe\.map \{ RecipeEntity\(id: \$0\) \}/);
  assert.match(optionalSwift, /PinRecipeInput\(recipe: recipe\?\.id\)/);
});

test("defineAction refuses what the intent options can't carry, with the fix", () => {
  const throwsWith = (def: object, pattern: RegExp) => assert.throws(() => defineAction({ ...base, ...def } as never), pattern);
  throwsWith({ output: { a: field.string({ label: "A", description: "One.", returned: true }), b: field.string({ label: "B", description: "Two.", returned: true }) } }, /only one output field can be returned/);
  throwsWith({ output: { a: field.string({ label: "A", description: "One.", returned: true, optional: true }) } }, /returned must be required/);
  throwsWith({ output: { a: field.enum({ label: "A", description: "One.", values: ["x"], returned: true }) } }, /returned must be a string, number, integer or boolean/);
  throwsWith({ input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", returned: true }) } }, /returned is only for an output field/);
  throwsWith({ output: { a: { ...field.string({ label: "A", description: "One." }), entity: "RecipeEntity" } } }, /entity is only for an input string field/);
  throwsWith({ input: { n: field.number({ label: "N", description: "A number.", entity: "RecipeEntity" } as never) } }, /entity is only for an input string field/);
  throwsWith({ input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", entity: "recipe" }) } }, /entity is not a Swift type name/);
  throwsWith({ input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", optional: true, protocolOnly: true, entity: "RecipeEntity" }) } }, /entity is for the person's doors/);
  throwsWith({ opensApp: "yes" }, /opensApp is "yes". Fix: true or false/);
});

test("felt number: one declaration, seven projections", () => {
  const files = renderActions(shopping);
  const surfaces = [
    JSON.parse(files.get("commands.json")!).commands.some((c: { name: string }) => c.name === "list add"),
    JSON.parse(files.get("mcp.json")!).tools.some((t: { name: string }) => t.name === "add_shopping_list_item"),
    JSON.parse(files.get("webmcp.json")!).tools.some((t: { name: string }) => t.name === "add_shopping_list_item"),
    files.get("web.ts")!.includes('id: "add-shopping-list-item"'),
    files.get("OuroActions.swift")!.includes("struct AddShoppingListItemIntent: AppIntent"),
    files.get("OuroActions.swift")!.includes("try await AddShoppingListItemAction.press(input, origin: origin)"),
    files.get("OuroActionsReins.swift")!.includes("static func addShoppingListItem()"),
  ];
  assert.deepEqual(surfaces, Array(7).fill(true));
});

test("the generator runs alone, as an app vendors it: copied into an empty folder, it generates and checks", async () => {
  const { mkdtemp, copyFile, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { execFileSync, spawnSync } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "ouro-actions-vendored-"));
  try {
    await copyFile(new URL("../src/actions.mts", import.meta.url), join(dir, "ouro-actions.mts"));
    await writeFile(
      join(dir, "pins.actions.mts"),
      [
        'import { defineAction, defineActions, field } from "./ouro-actions.mts";',
        "export default defineActions(\"pins\", [defineAction({ id: \"pin_recipe\", consent: \"write\", label: \"Pin\", description: \"Pin this recipe.\",",
        "  agent: \"Pin a recipe to the top of the person's kitchen.\", input: { recipe: field.string({ label: \"Recipe\", description: \"The recipe's id.\", arg: true }) }, output: {} })]);",
        "",
      ].join("\n"),
    );
    const node = (...args: string[]) => execFileSync(process.execPath, ["ouro-actions.mts", ...args], { cwd: dir, encoding: "utf8" });
    assert.match(node("generate", "pins.actions.mts", "generated"), /wrote 7 files for 1 action into generated/);
    assert.match(node("check", "pins.actions.mts", "generated"), /1 action, every projection matches/);
    await writeFile(join(dir, "bad.actions.mts"), [
      'import { defineAction, defineActions } from "./ouro-actions.mts";',
      'export default defineActions("pins", [defineAction({ id: "pin_recipe", consent: "write", label: "Pin", description: "Pin it.", agent: "Pin it.", input: {}, output: {}, confrim: "Sure?" })]);',
    ].join("\n"));
    for (const command of ["generate", "check"]) {
      const result = spawnSync(process.execPath, ["ouro-actions.mts", command, "bad.actions.mts", "generated"], { cwd: dir, encoding: "utf8" });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /confrim is not an option\. Fix: did you mean confirm\?/);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a multiline input says so on every door that has words for it", () => {
  const message = { type: "string", description: "A note to send with the invitation. It may run over several lines." };
  assert.deepEqual(inputSchema(shareShoppingList).properties.message, message);
  assert.deepEqual(toWebMcpTool(shareShoppingList).inputSchema.properties.message, message);
  assert.deepEqual(toMcpTool(shareShoppingList).inputSchema.properties.message, message);
  // The App Intent's parameter opens a multiline editor; a single-line field has no input options.
  const swift = renderActions(shopping).get("OuroActions.swift")!;
  assert.match(swift, /@Parameter\(title: "Note", description: "A note to send with the invitation\. It may run over several lines\.", inputOptions: String\.IntentInputOptions\(multiline: true\)\)/);
  assert.equal((swift.match(/IntentInputOptions/g) ?? []).length, 1);
});

test("multiline is only for an optional-or-required input string that is not a positional argument or an entity", () => {
  const field1 = (o: object) => ({ ...base, input: { x: field.string({ label: "X", description: "x", ...o } as never) } });
  assert.doesNotThrow(() => defineAction(field1({ multiline: true })));
  assert.throws(() => defineAction(field1({ multiline: true, arg: true })), /x.*multiline.*arg/);
  assert.throws(() => defineAction(field1({ multiline: true, entity: "RecipeEntity" })), /x.*multiline.*entity/);
  assert.throws(() => defineAction({ ...base, output: { x: field.string({ label: "X", description: "x", multiline: true } as never) } }), /x.*multiline.*input/);
  assert.throws(() => defineAction({ ...base, input: { x: field.integer({ label: "X", description: "x", multiline: true } as never) } }), /x.*multiline.*string/);
  assert.throws(() => defineAction(field1({ multiline: true, protocolOnly: true, optional: true })), /x.*multiline.*protocolOnly/);
});

test("shownAs names the sibling input that holds the person's word for an id", () => {
  const f = (fields: object) => ({ ...base, input: fields as never });
  const title = field.string({ label: "Title", description: "The title.", optional: true });
  const ok = { recipe: field.string({ label: "Recipe", description: "The id.", arg: true, shownAs: "title" }), title };
  assert.doesNotThrow(() => defineAction(f(ok)));
  assert.throws(() => defineAction(f({ recipe: field.string({ label: "Recipe", description: "The id.", shownAs: "nope" }) })), /recipe.*shownAs.*"nope".*another input/);
  assert.throws(() => defineAction(f({ recipe: field.string({ label: "R", description: "r", shownAs: "recipe" }) })), /recipe.*shownAs.*itself/);
  assert.throws(() => defineAction(f({ recipe: field.string({ label: "R", description: "r", shownAs: "n" }), n: field.integer({ label: "N", description: "n", optional: true }) })), /recipe.*shownAs.*optional string/);
  assert.throws(() => defineAction(f({ recipe: field.string({ label: "R", description: "r", shownAs: "title" }), title: field.string({ label: "T", description: "t" }) })), /recipe.*shownAs.*optional string/);
  assert.throws(() => defineAction(f({ recipe: field.string({ label: "R", description: "r", shownAs: "title" }), title: field.string({ label: "T", description: "t", optional: true, protocolOnly: true }) })), /recipe.*shownAs.*protocolOnly/);
  assert.throws(() => defineAction(f({ recipe: field.string({ label: "R", description: "r", shownAs: "title" }), title: field.string({ label: "T", description: "t", optional: true, shownAs: "recipe" }) })), /title.*shownAs.*chain|recipe.*shownAs.*is itself shown/);
  assert.throws(() => defineAction({ ...base, output: { x: field.string({ label: "X", description: "x", shownAs: "y" } as never), y: field.string({ label: "Y", description: "y" }) } }), /x.*shownAs.*input/);
  assert.throws(() => defineAction(f({ n: field.integer({ label: "N", description: "n", shownAs: "t" } as never), t: field.string({ label: "T", description: "t", optional: true }) })), /n.*shownAs.*string/);
  // It is a catalog and docs matter, not a door's: MCP's schema is unchanged.
  assert.deepEqual(Object.keys(inputSchema(defineAction(f(ok))).properties), ["recipe", "title"]);
});

test("a write can be destructive, and a write or consequential action idempotent: MCP's destructiveHint and idempotentHint", () => {
  assert.deepEqual(annotationsOf(removeShoppingListItem), { readOnlyHint: false, destructiveHint: true, openWorldHint: false, idempotentHint: true });
  assert.deepEqual(annotationsOf(defineAction({ ...base, consent: "consequential", idempotent: true })), { readOnlyHint: false, destructiveHint: true, openWorldHint: true, idempotentHint: true });
  // Declared hints change only MCP: the effect class, the CLI and WebMCP stay the consent class's.
  assert.equal(toCommand(removeShoppingListItem).effect, "private");
  assert.deepEqual(toWebMcpTool(removeShoppingListItem).annotations, { readOnlyHint: false, consequentialHint: false });
  assert.throws(() => defineAction({ ...base, consent: "read", destructive: true }), /destructive is for a write.*Fix:/);
  assert.throws(() => defineAction({ ...base, consent: "consequential", destructive: true }), /consequential action is destructive already/);
  assert.throws(() => defineAction({ ...base, consent: "read", idempotent: true }), /idempotent.*a read is idempotent already.*Fix:/);
  assert.throws(() => defineAction({ ...base, destructive: false as unknown as true }), /destructive/);
  const tools = JSON.parse(renderActions(shopping).get("mcp.json")!).tools as { name: string; annotations: Record<string, unknown> }[];
  const live = structuredClone(tools);
  delete live.find((t) => t.name === "remove_shopping_list_item")!.annotations["idempotentHint"];
  assert.deepEqual(compareMcp(shopping, { tools: live }), [
    'remove_shopping_list_item: annotation idempotentHint is missing (MCP\'s default, false), the declaration (consent "write", destructive, idempotent) says true. Fix: serve the declaration\'s annotations.',
  ]);
  const claimed = tools.map((t) => (t.name === "add_shopping_list_item" ? { ...t, annotations: { ...t.annotations, idempotentHint: true } } : t));
  assert.match(compareMcp(shopping, { tools: claimed })[0]!, /^add_shopping_list_item: annotation idempotentHint is true, the declaration \(consent "write"\) says false/);
});

test("a free-form list or group is any JSON array or object, a program-only field with no shape", () => {
  const a = defineAction({
    ...base,
    input: {
      provenance: field.group({ label: "Provenance", description: "Attribution.", optional: true, protocolOnly: true }),
      participants: field.list({ label: "Participants", description: "Who took part.", protocolOnly: true }),
    },
  });
  assert.deepEqual(inputSchema(a).properties, {
    provenance: { type: "object", description: "Attribution." },
    participants: { type: "array", description: "Who took part." },
  });
  assert.throws(() => defineAction({ ...base, input: { x: field.list({ label: "X", description: "x" }) } }), /a list field is only for programs.*protocolOnly: true/);
  assert.throws(() => defineAction({ ...base, input: { x: field.group({ label: "X", description: "x" }) } }), /a group field is only for programs.*protocolOnly: true/);
  assert.throws(() => defineAction({ ...base, output: { x: field.list({ label: "X", description: "x" }) } }), /output field can't be a list/);
});

test("openInput: an action's input schema is the open one an MCP server serves, without an empty required list or additionalProperties", () => {
  const open = defineAction({ ...base, openInput: true, input: { note: field.string({ label: "Note", description: "The note.", optional: true }) } });
  assert.deepEqual(inputSchema(open), { type: "object", properties: { note: { type: "string", description: "The note." } } });
  const openRequired = defineAction({ ...base, openInput: true, input: { friendId: field.string({ label: "Friend", description: "Who.", arg: true }) } });
  assert.deepEqual(inputSchema(openRequired), { type: "object", properties: { friendId: { type: "string", description: "Who." } }, required: ["friendId"] });
  assert.deepEqual(inputSchema(defineAction({ ...base, input: {} })), { type: "object", properties: {}, required: [], additionalProperties: false });
  assert.throws(() => defineAction({ ...base, openInput: "yes" as unknown as true }), /openInput is "yes"/);
});

test("an enum value may join words with a colon, as notes:safe: MCP keeps it, and Swift names its case notesSafe", () => {
  const a = defineAction({ ...base, input: { scope: field.enum({ label: "Scope", description: "What to share.", values: ["notes:safe", "notes:all", "outcomes"] }) } });
  assert.deepEqual(inputSchema(a).properties, { scope: { type: "string", description: "What to share.", enum: ["notes:safe", "notes:all", "outcomes"] } });
  const swift = renderActions(defineActions("pins", [a])).get("OuroActions.swift")!;
  assert.match(swift, /case notesSafe = "notes:safe"\n    case notesAll = "notes:all"/);
  assert.throws(() => defineAction({ ...base, input: { scope: field.enum({ label: "Scope", description: "x", values: ["Notes:safe"] }) } }), /values is empty or not lowercase words/);
});

test("constrained fields: a string's maxLength and format, a nullable value, a boolean that must be true, enum values with separators", () => {
  const a = defineAction({
    ...base,
    input: {
      recipe: field.string({ label: "Recipe", description: "The recipe's id.", arg: true }),
      prompt: field.string({ label: "Prompt", description: "What to add.", optional: true, maxLength: 240 }),
      cookedAt: field.string({ label: "Cooked", description: "When.", optional: true, format: "date-time" }),
      photo: field.string({ label: "Photo", description: "Its URL; null clears it.", optional: true, nullable: true }),
      confirm: field.boolean({ label: "Confirm", description: "Say yes.", const: true }),
      mimeType: field.enum({ label: "Type", description: "The image's type.", values: ["image/jpeg", "image/png", "shopping-list", "a_b", "v1.2"] }),
    },
  });
  assert.deepEqual(inputSchema(a).properties, {
    recipe: { type: "string", description: "The recipe's id." },
    prompt: { type: "string", description: "What to add.", maxLength: 240 },
    cookedAt: { type: "string", description: "When.", format: "date-time" },
    photo: { type: ["string", "null"], description: "Its URL; null clears it." },
    confirm: { type: "boolean", description: "Say yes.", const: true },
    mimeType: { type: "string", description: "The image's type.", enum: ["image/jpeg", "image/png", "shopping-list", "a_b", "v1.2"] },
  });
  assert.deepEqual(inputSchema(a).required, ["recipe", "confirm", "mimeType"]);
  const swift = renderActions(defineActions("pins", [a])).get("OuroActions.swift")!;
  assert.match(swift, /case imageJpeg = "image\/jpeg"\n    case imagePng = "image\/png"\n    case shoppingList = "shopping-list"\n    case aB = "a_b"\n    case v12 = "v1.2"/);
  const value: InputOf<typeof a> = { recipe: "r1", confirm: true, mimeType: "image/png", photo: null };
  assert.equal(value.photo, null);
  const at = (input: Record<string, unknown>) => () => defineAction({ ...base, input: input as never });
  assert.throws(at({ x: field.string({ label: "X", description: "x", maxLength: 0 }) }), /maxLength.*whole number above 0/);
  assert.throws(at({ x: field.string({ label: "X", description: "x", format: "phone" as "date" }) }), /format.*date-time, date, uri, email/);
  assert.throws(at({ x: field.string({ label: "X", description: "x", nullable: true }) }), /nullable.*optional/);
  assert.throws(at({ x: field.enum({ label: "X", description: "x", values: ["a"], optional: true, nullable: true }) }), /nullable/);
  assert.throws(at({ x: field.boolean({ label: "X", description: "x", const: false as unknown as true }) }), /const.*const: true/);
  assert.throws(at({ x: field.enum({ label: "X", description: "x", values: ["Image/JPEG"] }) }), /values.*lowercase.*image\/jpeg/);
  assert.throws(at({ x: field.enum({ label: "X", description: "x", values: ["a-b", "a/b"] }) }), /values "a-b" and "a\/b" are the same Swift case, aB/);
});

test("structured fields: a list, a group and a one-of are protocol-only, carry their JSON Schema, and come in on the CLI as JSON", async () => {
  const ingredient = field.group({
    label: "Ingredient",
    description: "One ingredient.",
    fields: {
      name: field.string({ label: "Name", description: "What it is." }),
      quantity: field.number({ label: "Quantity", description: "How much.", optional: true }),
    },
  });
  const a = defineAction({
    ...base,
    input: {
      recipe: field.string({ label: "Recipe", description: "The recipe's id.", arg: true }),
      steps: field.list({
        label: "Steps",
        description: "The recipe's steps, in order.",
        optional: true,
        protocolOnly: true,
        of: field.group({
          label: "Step",
          description: "One step.",
          fields: {
            text: field.string({ label: "Text", description: "What to do." }),
            uses: field.list({ label: "Uses", description: "Earlier step numbers it uses.", optional: true, of: field.integer({ label: "Step", description: "A step number.", min: 1 }) }),
            ingredients: field.list({ label: "Ingredients", description: "What it needs.", optional: true, of: ingredient }),
          },
        }),
      }),
      expiresInDays: field.oneOf({
        label: "Expires",
        description: "Days until it expires, or never.",
        optional: true,
        protocolOnly: true,
        nullable: true,
        options: [
          field.integer({ label: "Days", description: "1 to 365 days.", min: 1, max: 365 }),
          field.enum({ label: "Never", description: "It never expires.", values: ["never"] }),
        ],
      }),
      dryRun: field.boolean({ label: "Plan only", description: "Check the input and change nothing.", optional: true, protocolOnly: true, flag: "plan-only" }),
    },
  });
  const props = inputSchema(a).properties as Record<string, unknown>;
  assert.deepEqual(props["steps"], {
    type: "array",
    description: "The recipe's steps, in order.",
    items: {
      type: "object",
      description: "One step.",
      properties: {
        text: { type: "string", description: "What to do." },
        uses: { type: "array", description: "Earlier step numbers it uses.", items: { type: "integer", description: "A step number.", minimum: 1 } },
        ingredients: {
          type: "array",
          description: "What it needs.",
          items: {
            type: "object",
            description: "One ingredient.",
            properties: { name: { type: "string", description: "What it is." }, quantity: { type: "number", description: "How much." } },
            required: ["name"],
            additionalProperties: false,
          },
        },
      },
      required: ["text"],
      additionalProperties: false,
    },
  });
  assert.deepEqual(props["expiresInDays"], {
    oneOf: [{ type: "integer", description: "1 to 365 days.", minimum: 1, maximum: 365 }, { type: "string", description: "It never expires.", enum: ["never"] }, { type: "null" }],
    description: "Days until it expires, or never.",
  });
  assert.deepEqual(props["dryRun"], { type: "boolean", description: "Check the input and change nothing." });
  const value: InputOf<typeof a> = { recipe: "r1", steps: [{ text: "Boil.", uses: [1], ingredients: [{ name: "salt" }] }], expiresInDays: null };
  assert.equal(value.steps?.[0]?.ingredients?.[0]?.name, "salt");
  // @ts-expect-error a step needs its text
  const wrong: InputOf<typeof a> = { recipe: "r1", steps: [{}] };
  void wrong;
  // The CLI: a structured field is one JSON string, a field whose flag the kit takes has its own, and fromCli undoes both.
  assert.deepEqual(toCommand(a).flags, {
    steps: { type: "string", description: "The recipe's steps, in order, as JSON." },
    "expires-in-days": { type: "string", description: "Days until it expires, or never, as JSON." },
    "plan-only": { type: "boolean", description: "Check the input and change nothing." },
  });
  const web = renderActions(defineActions("pins", [a])).get("web.ts")!;
  assert.match(web, /"pin-recipe": \{ "expires-in-days": "expiresInDays", "plan-only": "dryRun" \},/);
  assert.match(web, /"pin-recipe": \["steps", "expiresInDays"\],/);
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "ouro-actions-web-"));
  try {
    await writeFile(join(dir, "web.ts"), web);
    const { fromCli } = (await import(join(dir, "web.ts"))) as { fromCli: (action: string, input: Record<string, unknown>) => Record<string, unknown> };
    assert.deepEqual(fromCli("pin-recipe", { recipe: "r1", steps: '[{"text":"Boil."}]', "expires-in-days": "30", "plan-only": true }), { recipe: "r1", steps: [{ text: "Boil." }], expiresInDays: 30, dryRun: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  // Swift: the structured fields stay off the input, the App Intent and Reins; the plain protocol-only one stays on the input.
  const files = renderActions(defineActions("pins", [a]));
  assert.match(files.get("OuroActions.swift")!, /public struct PinRecipeInput: Codable, Sendable, Hashable \{\n    public var recipe: String\n    public var dryRun: Bool\?\n/);
  assert.doesNotMatch(files.get("OuroActions.swift")! + files.get("OuroActionsReins.swift")!, /steps|expiresInDays/);
});

test("a required protocol-only field stays required on MCP and the CLI, and is optional and off the person's doors in Swift", () => {
  const a = defineAction({ ...base, input: { ...base.input, key: field.string({ label: "Key", description: "A retry key.", protocolOnly: true }) } });
  assert.deepEqual(inputSchema(a).required, ["recipe", "key"]);
  assert.deepEqual(toCommand(a).flags, { key: { type: "string", description: "A retry key.", required: true } });
  const files = renderActions(defineActions("pins", [a]));
  assert.match(files.get("OuroActions.swift")!, /public var key: String\?\n    public init\(recipe: String, key: String\? = nil\)/);
  assert.match(files.get("OuroActions.swift")!, /PinRecipeInput\(recipe: recipe\)/);
  assert.doesNotMatch(files.get("OuroActionsReins.swift")!, /"key"/);
  assert.throws(() => defineAction({ ...base, input: { recipe: field.string({ label: "R", description: "r", arg: true, protocolOnly: true }) } }), /protocolOnly.*never a CLI argument/);
});

test("defineAction refuses a structured field a door can't carry, with the fix", () => {
  const item = field.string({ label: "Item", description: "An item." });
  const at = (input: Record<string, unknown>, output: Record<string, unknown> = {}) => () => defineAction({ ...base, input: input as never, output: output as never });
  assert.throws(at({ xs: field.list({ label: "Xs", description: "xs", of: item, optional: true }) }), /xs.*a list field is only for programs.*protocolOnly: true/);
  assert.doesNotThrow(at({ xs: field.list({ label: "Xs", description: "xs", of: item, protocolOnly: true }) }));
  assert.throws(at({}, { xs: field.list({ label: "Xs", description: "xs", of: item }) }), /output field can't be a list.*JSON/);
  assert.throws(at({ xs: field.list({ label: "Xs", description: "xs", of: { ...item, optional: true }, optional: true, protocolOnly: true }) }), /item: an item can't be optional/);
  assert.throws(at({ xs: field.list({ label: "Xs", description: "xs", of: { ...item, protocolOnly: true }, optional: true, protocolOnly: true }) }), /item: protocolOnly is for an action's own input/);
  assert.throws(at({ xs: field.list({ label: "Xs", description: "xs", of: { ...item, description: "" }, optional: true, protocolOnly: true }) }), /item: description is empty/);
  assert.throws(at({ g: field.group({ label: "G", description: "g", fields: { Bad: item }, optional: true, protocolOnly: true }) }), /"Bad": a field name is camelCase/);
  assert.throws(at({ o: field.oneOf({ label: "O", description: "o", options: [item], optional: true, protocolOnly: true }) }), /options needs two shapes or more/);
  assert.throws(at({ o: field.oneOf({ label: "O", description: "o", options: [item, { ...item, optional: true }], optional: true, protocolOnly: true }) }), /option 2: an option can't be optional/);
  assert.throws(at({ dryRun: field.boolean({ label: "D", description: "d", optional: true, flag: "Plan Only" }) }), /flag.*kebab case/);
  assert.throws(at({ planOnly: field.boolean({ label: "P", description: "p", optional: true }), dryRun: field.boolean({ label: "D", description: "d", optional: true, flag: "plan-only" }) }), /"planOnly" and "dryRun" share the CLI flag --plan-only/);
  assert.throws(at({ x: field.string({ label: "X", description: "x", flag: "json" }) }), /--json is taken by web's kit/);
});

test("the reviewer's four: nullable const, overlapping one-of options, nested enum cases and output enums", () => {
  const consentWrite = { id: "do_it", consent: "write", label: "Do it", description: "Does it.", agent: "Does it.", output: {} } as const;
  assert.throws(
    () => defineAction({ ...consentWrite, input: { ok: field.boolean({ label: "OK", description: "Confirm.", optional: true, nullable: true, const: true, protocolOnly: true }) } }),
    /a const field can't be nullable/,
  );
  assert.throws(
    () => defineAction({ ...consentWrite, input: { days: field.oneOf({ label: "Days", description: "Days.", optional: true, protocolOnly: true, options: [field.string({ label: "Text", description: "Any." }), field.enum({ label: "Never", description: "Never.", values: ["never"] })] }) } }),
    /both can take the same string value/,
  );
  assert.throws(
    () => defineAction({ ...consentWrite, input: { n: field.oneOf({ label: "N", description: "N.", optional: true, protocolOnly: true, options: [field.number({ label: "Num", description: "Num." }), field.integer({ label: "Int", description: "Int." })] }) } }),
    /both can take the same number value/,
  );
  // An enum inside a group never becomes a Swift enum, so values that would share a Swift case are fine there.
  defineAction({ ...consentWrite, input: { g: field.group({ label: "G", description: "G.", protocolOnly: true, fields: { k: field.enum({ label: "K", description: "K.", values: ["a1", "a.1"] }) } }) } });
  assert.throws(
    () => defineAction({ ...consentWrite, consent: "read", input: {}, output: { st: field.enum({ label: "State", description: "State.", values: ["on", "off"] }) } }),
    /an output field can't be an enum/,
  );
});

test("check --report proves the action claims on the committed projections, as an X-ray-shaped report", async () => {
  const { readFile: read, readdir: list } = await import("node:fs/promises");
  const gen = new URL("./fixtures/actions/generated/", import.meta.url);
  const found = new Map<string, string>();
  for (const name of await list(gen)) found.set(name, await read(new URL(name, gen), "utf8"));
  const claimSet = JSON.parse(await read(new URL("../standard/ax/actions.claims.json", import.meta.url), "utf8")) as { version: string; claims: { id: string; tier: "must" | "should"; rule: string }[] };
  const at = () => new Date("2026-11-16T00:00:00Z");
  const good = actionsReport(shopping, found, claimSet.claims, { claimSetVersion: claimSet.version, app: "Shopping", commit: "abc", now: at });
  assert.deepEqual(good.summary, { claims: claimSet.claims.length, holding: claimSet.claims.length, must: 4, mustHolding: 4, checks: claimSet.claims.length });
  assert.deepEqual([good.tool, good.target.app.name, good.target.commit, good.claimSet.version, good.at], ["ouro-actions", "Shopping", "abc", claimSet.version, "2026-11-16T00:00:00.000Z"]);

  // A person-only action offered as an MCP tool, and a consequential one no longer marked so on WebMCP.
  const mcp = JSON.parse(found.get("mcp.json")!);
  mcp.tools.push({ ...mcp.tools[0], name: "place_grocery_order" });
  const webmcp = JSON.parse(found.get("webmcp.json")!);
  webmcp.tools.find((t: { name: string }) => t.name === "share_shopping_list").annotations.consequentialHint = false;
  const tampered = new Map(found).set("mcp.json", JSON.stringify(mcp)).set("webmcp.json", JSON.stringify(webmcp));
  const bad = actionsReport(shopping, tampered, claimSet.claims, { claimSetVersion: claimSet.version, now: at });
  const verdict = Object.fromEntries(bad.claims.map((c) => [c.id, c.holds]));
  assert.equal(verdict["action.projections-match"], false);
  assert.equal(verdict["action.person-only-refuses"], false);
  assert.equal(verdict["action.consequential-confirms"], false);
  assert.match(bad.claims.find((c) => c.id === "action.person-only-refuses")!.problems[0]!, /place_grocery_order: mcp\.json offers it as a tool/);
  assert.deepEqual([bad.summary.must, bad.summary.mustHolding], [4, 1]);
  assert.equal(bad.target.app.name, shopping.tool ?? shopping.name, "the app is named for the set's tool when --app is not given");

  // A claim this ouro-actions has no proof for never passes.
  const unknown = actionsReport(shopping, found, [{ id: "action.new-claim", tier: "must", rule: "x" }], { claimSetVersion: "9.9.9", now: at });
  assert.equal(unknown.summary.mustHolding, 0);
});

test("the CLI: check --report writes the report and exits 1 on drift or a must claim that does not hold; its options are checked", async () => {
  const { mkdtemp, readFile: read, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const decl = new URL("./fixtures/actions/shopping.actions.mts", import.meta.url).pathname;
  const gen = new URL("./fixtures/actions/generated", import.meta.url).pathname;
  const claims = new URL("../standard/ax/actions.claims.json", import.meta.url).pathname;
  const run = async (argv: string[]) => {
    let out = "";
    let err = "";
    const code = await main(argv, { out: (s) => void (out += s), err: (s) => void (err += s) });
    return { code, out, err };
  };
  const tmp = await mkdtemp(join(tmpdir(), "ouro-actions-report-"));
  try {
    const file = join(tmp, "xray", "report.json");
    const ok = await run(["check", decl, gen, "--report", file, "--claims", claims, "--app", "Shopping", "--commit", "abc"]);
    assert.equal(ok.code, 0);
    assert.match(ok.out, /4 of 4 must claims and 6 of 6 claims hold; wrote /);
    const written = JSON.parse(await read(file, "utf8"));
    assert.deepEqual([written.target.app.name, written.target.commit, written.summary.mustHolding], ["Shopping", "abc", 4]);
    // A must claim that does not hold fails the check, even with no drift, and the error names it.
    const extra = join(tmp, "claims.json");
    const set = JSON.parse(await read(claims, "utf8"));
    set.claims.push({ id: "action.new-claim", tier: "must", rule: "x" });
    const { writeFile: write } = await import("node:fs/promises");
    await write(extra, JSON.stringify(set));
    const failing = await run(["check", decl, gen, "--report", file, "--claims", extra]);
    assert.equal(failing.code, 1);
    assert.match(failing.out, /4 of 5 must claims/);
    assert.match(failing.err, /must claim action\.new-claim does not hold/);
    for (const argv of [["check", decl, gen, "--claims", claims], ["check", decl, gen, "--report"], ["check", decl, gen, "--report", file, "--report", file], ["check", decl, gen, "--app", "x", "--report"], ["generate", decl, gen, "--report", file]]) {
      assert.equal((await run(argv)).code, 2, argv.join(" "));
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("ourostack/desk: a wire name puts the JSON property under the tool's own name, and the declaration keeps its camelCase name", () => {
  const desk = defineAction({
    ...base,
    input: {
      hasInstructions: field.boolean({ label: "Instructions", description: "Whether an answer already gave them.", optional: true, wire: "has_instructions" }),
      claimId: field.string({ label: "Claim", description: "The claim the card was taken under.", wire: "claim_id" }),
    },
  });
  assert.deepEqual(Object.keys(desk.input), ["hasInstructions", "claimId"]);
  assert.deepEqual(Object.keys(inputSchema(desk).properties), ["has_instructions", "claim_id"]);
  assert.deepEqual(inputSchema(desk).required, ["claim_id"]);
  assert.deepEqual(Object.keys(toMcpTool(desk).inputSchema.properties), ["has_instructions", "claim_id"]);
  assert.throws(
    () => defineAction({ ...base, input: { claimId: field.string({ label: "Claim", description: "A claim.", wire: "claim id" }) } }),
    /wire is not a JSON property name\. Fix: letters, digits and underscores/u,
  );
  assert.throws(
    () => defineAction({ ...base, input: { claimId: field.string({ label: "Claim", description: "A claim.", wire: "claim_id" }), other: field.string({ label: "Other", description: "Another.", wire: "claim_id" }) } }),
    /both named "claim_id" on the wire/u,
  );
});

test("ourostack/desk: an anyOf takes one value or a list, with the field's description once and no option descriptions", () => {
  const track = (label: string) => field.string({ label, description: "Track name or names." });
  const desk = defineAction({
    ...base,
    input: {
      track: field.oneOf({
        label: "Track",
        description: "Track name or names.",
        combinator: "anyOf",
        protocolOnly: true,
        optional: true,
        options: [track("Track"), field.list({ label: "Tracks", description: "Track name or names.", of: track("Track") })],
      }),
    },
  });
  assert.deepEqual(inputSchema(desk).properties, {
    track: { anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }], description: "Track name or names." },
  });
  const oneOf = defineAction({ ...base, input: { track: field.oneOf({ label: "Track", description: "Track name or names.", protocolOnly: true, optional: true, options: [track("Track"), field.integer({ label: "Days", description: "A number of days." })] }) } });
  assert.deepEqual(Object.keys(inputSchema(oneOf).properties.track as object), ["oneOf", "description"]);
  assert.throws(
    () => defineAction({ ...base, input: { track: field.oneOf({ label: "Track", description: "Track name or names.", combinator: "allOf" as "anyOf", protocolOnly: true, optional: true, options: [track("Track"), field.list({ label: "Tracks", description: "Track name or names.", of: track("Track") })] }) } }),
    /combinator is not "oneOf" or "anyOf"/u,
  );
});

test("ourostack/desk: --targets generates and checks only the projections a product serves, and names unknown ones", async () => {
  const { mkdtemp, readdir, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { targetFiles, checkGenerated: check } = await import("../src/actions.mts");
  const decl = new URL("./fixtures/actions/shopping.actions.mts", import.meta.url).pathname;
  const run = async (argv: string[]) => {
    let out = "";
    let err = "";
    const code = await main(argv, { out: (s) => void (out += s), err: (s) => void (err += s) });
    return { code, out, err };
  };
  assert.deepEqual([...targetFiles("mcp,actions")!].sort(), ["actions.json", "mcp.json"]);
  assert.equal(targetFiles(undefined), undefined);
  assert.throws(() => targetFiles("mcp,swfit"), /swfit is not a projection\. Fix: use any of actions, commands, mcp, webmcp, web, swift, reins/u);
  const tmp = await mkdtemp(join(tmpdir(), "ouro-actions-targets-"));
  try {
    const out = join(tmp, "desk");
    assert.equal((await run(["generate", decl, out, "--targets", "mcp,actions"])).code, 0);
    assert.deepEqual((await readdir(out)).sort(), ["actions.json", "mcp.json"]);
    assert.equal((await run(["check", decl, out, "--targets", "mcp,actions"])).code, 0);
    const partial = await run(["check", decl, out]);
    assert.equal(partial.code, 1);
    assert.match(partial.err, /commands\.json: missing/u);
    assert.equal((await run(["generate", decl, out, "--targets", "mcp,swfit"])).code, 2);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("ourostack/desk: a string's pattern and a list's bounds are its JSON Schema, and a bad one is refused with the fix", () => {
  const desk = defineAction({
    ...base,
    input: {
      contextId: field.string({ label: "Context", description: "The context's id.", pattern: "^[0-9a-f]{8}$" }),
      args: field.list({ label: "Args", description: "The command and its arguments.", protocolOnly: true, minItems: 1, maxItems: 256, of: field.string({ label: "Argument", description: "One argument.", maxLength: 65536 }) }),
    },
  });
  assert.deepEqual(inputSchema(desk).properties, {
    contextId: { type: "string", description: "The context's id.", pattern: "^[0-9a-f]{8}$" },
    args: { type: "array", description: "The command and its arguments.", minItems: 1, maxItems: 256, items: { type: "string", description: "One argument.", maxLength: 65536 } },
  });
  assert.deepEqual(inputSchema(desk).required, ["contextId", "args"]);
  assert.throws(
    () => defineAction({ ...base, input: { contextId: field.string({ label: "Context", description: "An id.", pattern: "([" }) } }),
    /pattern "\(\[" is not a regular expression\. Fix:/u,
  );
  assert.throws(
    () => defineAction({ ...base, input: { args: field.list({ label: "Args", description: "Arguments.", protocolOnly: true, minItems: 3, maxItems: 1, of: field.string({ label: "Argument", description: "One." }) }) } }),
    /minItems 3 is above maxItems 1\. Fix:/u,
  );
});

test("check accepts projections an older ouro-actions stamped, so updating the generator alone does not drift", async () => {
  const { readFile: read, readdir: list } = await import("node:fs/promises");
  const gen = new URL("./fixtures/actions/generated/", import.meta.url);
  const found = new Map<string, string>();
  for (const name of await list(gen)) found.set(name, (await read(new URL(name, gen), "utf8")).replace(/ouro-actions \d+\.\d+\.\d+/g, "ouro-actions 0.1.0"));
  assert.deepEqual(checkGenerated(shopping, found), []);
  const edited = new Map(found).set("mcp.json", found.get("mcp.json")!.replace("shopping", "shoping"));
  assert.match(checkGenerated(shopping, edited)[0]!, /^mcp\.json:\d+: drifted from its declaration/);
});

test("check names the first real difference in a projection an older ouro-actions stamped, not its generator line (ouro-ui-core#123)", async () => {
  const { readFile: read } = await import("node:fs/promises");
  const current = await read(new URL("./fixtures/actions/generated/mcp.json", import.meta.url), "utf8");
  const older = current.replace(/ouro-actions \d+\.\d+\.\d+/g, "ouro-actions 0.16.0");
  const at = older.split("\n").findIndex((line) => line.includes("shopping") && !line.includes("generator"));
  assert.ok(at > 1, "the fixture names the set after its generator line");
  const lines = older.split("\n");
  lines[at] = lines[at]!.replace("shopping", "shoping");
  const [problem] = checkGenerated(shopping, new Map([["mcp.json", lines.join("\n")]]), new Set(["mcp.json"]));
  assert.match(problem!, new RegExp(`^mcp\\.json:${at + 1}: drifted from its declaration: expected ".*shopping.*", found ".*shoping.*"`));
  assert.doesNotMatch(problem!, /generator/);
});

test("driftOf sets each projection's generator stamp aside, and still names a real difference on the stamp's line (ouro-ui-core#123)", () => {
  for (const generator of ["ouro-actions", "ouro-actions-windows", "ouro-actions-android", "ouro-actions-tools"]) {
    const expected = [`// Generated by ${generator} ${ACTIONS_VERSION} from the "shopping" action set.`, `{ "generator": "${generator} ${ACTIONS_VERSION}", "set": "shopping" }`, "end", ""].join("\n");
    const older = expected.replaceAll(`${generator} ${ACTIONS_VERSION}`, `${generator} 1.4.0`);
    assert.notEqual(older, expected, `${generator}: the file carries a stamp`);
    assert.equal(driftOf("f", expected, expected), undefined);
    assert.equal(driftOf("f", expected, older), undefined, `${generator}: an older stamp alone is not drift`);
    const crlf = (text: string) => text.replace(/\n/g, "\r\n");
    assert.equal(driftOf("f", expected, crlf(expected)), undefined, `${generator}: CRLF alone is not drift`);
    assert.equal(driftOf("f", expected, crlf(older)), undefined, `${generator}: CRLF and an older stamp are not drift`);
    assert.equal(
      driftOf("f", expected, older.replace("end", "and")),
      'f:3: drifted from its declaration: expected "end", found "and". Fix: change the declaration and run generate; never edit a generated file.',
      `${generator}: a real drift is named at its own line, not the stamp's`,
    );
    assert.equal(
      driftOf("f", expected, crlf(older.replace("end", "and"))),
      'f:3: drifted from its declaration: expected "end", found "and". Fix: change the declaration and run generate; never edit a generated file.',
      `${generator}: CRLF does not hide or alter a real drift`,
    );
    assert.match(driftOf("f", expected, older.replace('"shopping" action', '"shoping" action'))!, /^f:1: drifted/, `${generator}: a change beside the stamp still drifts`);
  }
  assert.match(driftOf("doors.json", '"generator": "ouro-actions-windows 1.14.10"\n', '"generator": "ouro-actions-android 1.14.10"\n')!, /^doors\.json:1: drifted/, "another projection's file drifts");
  assert.match(driftOf("manifest.json", '"version": "1.0.1"\n', '"version": "1.0.0"\n')!, /^manifest\.json:1: drifted/, "only a generator's version is a stamp");
});

test("driftOf sets the A2UI catalog's ouro-a2ui stamp aside too, and words a drift as its caller asks (ouro-ui-core#209)", () => {
  const expected = ["{", `  "generator": "ouro-a2ui ${ACTIONS_VERSION}",`, '  "set": "recipe"', "}", ""].join("\n");
  const older = expected.replace(`ouro-a2ui ${ACTIONS_VERSION}`, "ouro-a2ui 1.4.0");
  assert.notEqual(older, expected, "the catalog carries a stamp");
  assert.equal(driftOf("catalog.json", expected, older), undefined, "an older stamp alone is not drift");
  assert.equal(
    driftOf("catalog.json", expected, older.replace('"recipe"', '"recipes"'), { from: "what catalog writes", fix: "run catalog; never edit it by hand" }),
    `catalog.json:3: drifted from what catalog writes: expected ${JSON.stringify('  "set": "recipe"')}, found ${JSON.stringify('  "set": "recipes"')}. Fix: run catalog; never edit it by hand.`,
  );
  assert.match(driftOf("catalog.json", expected, expected.replace("ouro-a2ui", "ouro-actions"))!, /^catalog\.json:2: drifted from its declaration/, "another generator's stamp is not this one's");
});

test("a default appears typed in commands.json, MCP and WebMCP, and only where it is declared", () => {
  const defaultOf = (property: unknown) => (property as { default?: unknown }).default;
  const commands = JSON.parse(renderActions(shopping).get("commands.json")!);
  const list = commands.commands.find((c: { name: string }) => c.name === "list show");
  assert.deepEqual(list.args[0], { name: "sort", description: "How to order the items.", values: ["added", "name"], default: "added" });
  assert.equal("default" in list.args[1], false);
  assert.deepEqual(list.flags.limit, { type: "number", description: "The most items to list.", min: 1, max: 100, default: 50 });
  assert.equal(typeof list.flags.limit.default, "number");
  assert.deepEqual(inputSchema(getShoppingList).properties.limit, { type: "number", description: "The most items to list.", minimum: 1, maximum: 100, default: 50 });
  assert.equal(defaultOf(toMcpTool(getShoppingList).inputSchema.properties.sort), "added");
  assert.equal(defaultOf(toWebMcpTool(getShoppingList).inputSchema.properties.limit), 50);
  assert.equal(defaultOf(inputSchema(addShoppingListItem).properties.quantity), undefined);
});

test("an optional word with a default shows it in the usage line, bracketed as [<name>=<default>]", () => {
  assert.match(renderActions(shopping).get("web.ts")!, /"get-shopping-list": "shop list show \[<sort>=added\] \[<store>\]"/);
});

test("a default on a required field is refused, with the fix", () => {
  assert.throws(
    () => defineAction({ ...base, input: { recipe: field.string({ label: "Recipe", description: "The recipe's id.", arg: true, default: "rcp_lemon" }) } }),
    /input "recipe": a default on a required field, which every call sends\. Fix: make it optional: true, or drop the default\./,
  );
});

test("a default is refused where no value stands for left out: output, list, group, one-of, entity, protocol-only, a list item, a one-of option", () => {
  const at = (input: Record<string, unknown>) => () => defineAction({ ...base, input: input as never });
  assert.throws(() => defineAction({ ...base, output: { id: field.string({ label: "ID", description: "The id.", default: "x" }) } }), /output "id": default is for an input field.*Fix: drop default\./);
  assert.throws(
    at({ ids: field.list({ label: "Ids", description: "Ids.", of: field.string({ label: "Id", description: "An id." }), optional: true, protocolOnly: true, default: [] } as never) }),
    /"ids": a list field takes no default.*Fix: drop default\./,
  );
  assert.throws(
    at({ g: field.group({ label: "G", description: "g", fields: {}, optional: true, protocolOnly: true, default: {} } as never) }),
    /"g": a group field takes no default/,
  );
  assert.throws(
    at({ o: field.oneOf({ label: "O", description: "o", options: [field.integer({ label: "Days", description: "Days." }), field.boolean({ label: "Yes", description: "Yes." })], optional: true, protocolOnly: true, default: 3 } as never) }),
    /"o": a one-of field takes no default/,
  );
  assert.throws(
    at({ store: field.string({ label: "Store", description: "A store.", optional: true, entity: "StoreEntity", default: "corner" }) }),
    /"store": an entity takes no default, since the person picks it\. Fix: drop default, or drop entity\./,
  );
  assert.throws(
    at({ note: field.string({ label: "Note", description: "A note.", optional: true, protocolOnly: true, default: "" }) }),
    /"note": a protocol-only field takes no default/,
  );
  assert.throws(
    at({ ids: field.list({ label: "Ids", description: "Ids.", optional: true, protocolOnly: true, of: field.string({ label: "Id", description: "An id.", default: "x" }) }) }),
    /"ids" item: an item takes no default, since each value is sent\. Fix: drop default from of\./,
  );
  assert.throws(
    at({ o: field.oneOf({ label: "O", description: "o", optional: true, protocolOnly: true, options: [field.integer({ label: "Days", description: "Days.", default: 3 }), field.boolean({ label: "Yes", description: "Yes." })] }) }),
    /"o" option 1: an option takes no default, since the value itself picks the option\. Fix: drop default from the option\./,
  );
});

test("a default must fit its field: its type, enum values, min and max, maxLength, pattern and const are checked, with the fix", () => {
  const at = (input: Record<string, unknown>) => () => defineAction({ ...base, input: input as never });
  assert.throws(at({ s: field.string({ label: "S", description: "s", optional: true, default: 3 as never }) }), /"s": default 3 is not a string\. Fix: a string, or drop default\./);
  assert.throws(at({ n: field.number({ label: "N", description: "n", optional: true, default: "3" as never }) }), /"n": default "3" is not a number\. Fix:/);
  assert.throws(at({ i: field.integer({ label: "I", description: "i", optional: true, default: 2.5 }) }), /"i": default 2\.5 is not a whole number\. Fix:/);
  assert.throws(at({ n: field.number({ label: "N", description: "n", min: 1, max: 100, optional: true, default: 500 }) }), /"n": default 500 is above max 100\. Fix: a default of 100 or less, or a higher max\./);
  assert.throws(at({ n: field.number({ label: "N", description: "n", min: 1, optional: true, default: 0 }) }), /"n": default 0 is below min 1\. Fix: a default of 1 or more, or a lower min\./);
  assert.throws(at({ b: field.boolean({ label: "B", description: "b", optional: true, default: "yes" as never }) }), /"b": default "yes" is not a boolean\. Fix:/);
  assert.throws(at({ c: field.boolean({ label: "C", description: "c", const: true, optional: true, default: false }) }), /"c": default false is not the one value const allows, true\. Fix: default: true, or drop default\./);
  assert.throws(at({ e: field.enum({ label: "E", description: "e", values: ["small", "large"], optional: true, default: "medium" as never }) }), /"e": default "medium" is not one of its values\. Fix: one of "small", "large", or drop default\./);
  assert.throws(at({ s: field.string({ label: "S", description: "s", maxLength: 3, optional: true, default: "oat milk" }) }), /"s": default is 8 characters, over maxLength 3\. Fix:/);
  assert.throws(at({ s: field.string({ label: "S", description: "s", pattern: "^[a-z]+$", optional: true, default: "Oat" }) }), /"s": default "Oat" doesn't match pattern \^\[a-z\]\+\$\. Fix:/);
});

test("exclusiveMinimum: a number must be more than it, in every schema, and a declaration that can't hold is refused with the fix", () => {
  const at = (n: unknown) => () => defineAction({ ...base, input: { n } as never });
  const words = { label: "N", description: "n", optional: true } as const;
  assert.throws(at(field.number({ ...words, min: 0, exclusiveMinimum: 0 })), /"n": has both min and exclusiveMinimum, two lower limits\. Fix: min for "at least", or exclusiveMinimum for "more than"\./);
  assert.throws(at(field.number({ ...words, exclusiveMinimum: "0" as never })), /"n": exclusiveMinimum is "0"\. Fix: a number the value must be more than/);
  assert.throws(at(field.integer({ ...words, exclusiveMinimum: 0.5 })), /"n": exclusiveMinimum is 0\.5\. Fix: a whole number/);
  assert.throws(at(field.number({ ...words, exclusiveMinimum: 5, max: 5 })), /"n": max 5 leaves no value more than exclusiveMinimum 5\./);
  assert.throws(at(field.integer({ ...words, exclusiveMinimum: 0, max: 0.5 })), /"n": max 0\.5 leaves no value more than exclusiveMinimum 0\./);
  assert.throws(at(field.integer({ ...words, exclusiveMinimum: -1e21 })), /Fix: a whole number/, "Swift writes it as an Int");
  assert.throws(at(field.string({ ...words, exclusiveMinimum: 0 } as never)), /"n": exclusiveMinimum is only for a number or integer field\./);
  assert.throws(at(field.number({ ...words, exclusiveMinimum: 0, default: 0 })), /"n": default 0 is not more than exclusiveMinimum 0\. Fix: a default above 0/);
  assert.doesNotThrow(at(field.number({ ...words, exclusiveMinimum: 0, max: 10, default: 0.5 })));
  // Inside a list too, where only the schemas carry it.
  const nested = defineAction({ ...base, input: { ns: field.list({ ...words, protocolOnly: true, of: field.integer({ label: "N", description: "n", exclusiveMinimum: 0 }) }) } });
  assert.deepEqual(inputSchema(nested).properties["ns"], { type: "array", description: "n", items: { type: "integer", description: "n", exclusiveMinimum: 0 } });
});

test("the Swift refuses a value that isn't more than exclusiveMinimum: before the handler, and before a consequential intent asks", () => {
  const scale = (consent: "write" | "consequential") =>
    defineAction({
      ...base,
      consent,
      ...(consent === "consequential" ? { confirm: "Scale it?" } : {}),
      input: { factor: field.number({ label: "Scale", description: "The factor.", exclusiveMinimum: 0 }), extra: field.integer({ label: "Extra", description: "More.", optional: true, exclusiveMinimum: -2 }) },
    } as never);
  const swift = (consent: "write" | "consequential") => renderActions(defineActions("scaling", [scale(consent)])).get("OuroActions.swift")!;
  const write = swift("write");
  assert.match(write, /try check\(input\)\n {8}return try await perform\(input\)/);
  assert.match(write, /if !\(input\.factor > 0\) \{\n {12}throw OuroActionOutOfRange\(action: id, field: "factor", message: "Scale must be more than 0\."\)/);
  assert.match(write, /if let value = input\.extra, !\(value > -2\) \{/);
  const asks = swift("consequential");
  const check = asks.indexOf("Action.check(self.input)");
  assert.ok(check > 0 && check < asks.indexOf("Action.confirm {"), "the check comes before the app's own question and the system's");
});

test("a default that fits is accepted for each kind, a nullable one too", () => {
  const at = (input: Record<string, unknown>) => () => defineAction({ ...base, input: input as never });
  assert.doesNotThrow(
    at({
      s: field.string({ label: "S", description: "s", optional: true, maxLength: 8, pattern: "^[a-z]+$", default: "oat" }),
      ns: field.string({ label: "NS", description: "ns", optional: true, nullable: true, default: "x" }),
      n: field.number({ label: "N", description: "n", optional: true, min: 0, max: 10, default: 2.5 }),
      i: field.integer({ label: "I", description: "i", optional: true, default: 0 }),
      b: field.boolean({ label: "B", description: "b", optional: true, default: false }),
      c: field.boolean({ label: "C", description: "c", const: true, optional: true, default: true }),
      e: field.enum({ label: "E", description: "e", values: ["small", "large"], optional: true, default: "large" }),
    }),
  );
});

test("a default is typed as its field's value: an enum's is one of its values, a number's a number, and a list takes none", () => {
  assert.equal(field.enum({ label: "Size", description: "The size.", values: ["small", "large"], optional: true, default: "small" }).default, "small");
  assert.equal(field.number({ label: "Count", description: "How many.", optional: true, default: 3 }).default, 3);
  // Type-only checks: tsc refuses each marked line; the function is never called.
  const refused = () => {
    // @ts-expect-error a default is one of the enum's values
    field.enum({ label: "Size", description: "The size.", values: ["small", "large"], optional: true, default: "medium" });
    // @ts-expect-error a number's default is a number
    field.number({ label: "Count", description: "How many.", optional: true, default: "3" });
    // @ts-expect-error a list takes no default
    field.list({ label: "Ids", description: "Ids.", of: field.string({ label: "Id", description: "An id." }), optional: true, default: [] });
  };
  assert.equal(typeof refused, "function");
});

test("a stop links to whose decision it is: source on a consequential or person-only action, and a write that reaches others asks nobody", async () => {
  const page = "https://github.com/acme/shop/issues/3";
  for (const ok of [page, "https://example.test/#rule"]) assert.equal(isGateSource(ok), true, ok);
  for (const bad of [undefined, "", "someone asked", "http://example.test/policy", "https://example.test/", "https://u:p@example.test/x"]) assert.equal(isGateSource(bad), false, String(bad));
  const base = { label: "Send it", description: "Send it.", agent: "Send it.", input: {}, output: {} };
  assert.throws(() => defineAction({ ...base, id: "send_it", consent: "write", source: page }), /source is only for consent "consequential" or "person-only"/);
  assert.throws(() => defineAction({ ...base, id: "send_it", consent: "consequential", source: "the owner asked" }), /source is "the owner asked", not a link to a page that shows whose decision the stop is\. Fix: source: "https:\/\/<the page that shows it>", or make it a write\./);
  assert.throws(() => defineAction({ ...base, id: "send_it", consent: "read", reaches: "others" }), /reaches is only for consent "write" or "person-only"/);
  const loud = defineAction({ ...base, id: "send_it", consent: "write", reaches: "others" });
  assert.equal(effectOf(loud), "others");
  assert.equal(toCommand(loud).effect, "others", "the CLI says that other people see it");
  assert.equal(renderActions(defineActions("loud", [loud])).get("OuroActions.swift")!.includes("requestConfirmation("), false, "and nobody is asked first");
  const asks = defineAction({ ...base, id: "ask_first", consent: "consequential" });
  const report = actionsReport(defineActions("loud", [loud, asks]), renderActions(defineActions("loud", [loud, asks])), [{ id: "action.gate-source", tier: "must", rule: "x" }], { claimSetVersion: "0.2.0" });
  assert.deepEqual(report.claims[0]!.problems, ['ask_first: it is consequential, so it can stop the agent, and no source links to a page that shows whose decision that is. Fix: source: "https://<the page that shows it>", or consent "write" with reaches: "others".']);
  const sourced = defineAction({ ...base, id: "ask_first", consent: "consequential", source: page });
  const files = renderActions(defineActions("loud", [sourced]));
  assert.equal(actionsReport(defineActions("loud", [sourced]), files, [{ id: "action.gate-source", tier: "must", rule: "x" }], { claimSetVersion: "0.2.0" }).claims[0]!.holds, true);
  assert.equal(JSON.parse(files.get("actions.json")!).actions[0].source, page);
});