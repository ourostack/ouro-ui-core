import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchAgain, fromApi } from "../scripts/fetch-again.mts";

/** Answers with each status in turn, "dropped" as a failed connection, and counts what was asked and waited. */
function server(...answers: (number | "dropped")[]) {
  const seen = { asked: 0, waited: 0 };
  const get = async () => {
    const answer = answers[Math.min(seen.asked++, answers.length - 1)]!;
    if (answer === "dropped") throw new TypeError("fetch failed");
    return new Response("body", { status: answer });
  };
  const wait = async (ms: number) => void (seen.waited += ms);
  return { seen, ask: () => fetchAgain("https://example.test/file", get, wait) };
}

test("asks again after a 503, a 429 and a dropped connection, and gives the answer that follows", async () => {
  const { seen, ask } = server(503, 429, "dropped", 200);
  const response = await ask();
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "body");
  assert.equal(seen.asked, 4);
});

test("a 404 comes back at once", async () => {
  const { seen, ask } = server(404);
  assert.equal((await ask()).status, 404);
  assert.deepEqual(seen, { asked: 1, waited: 0 });
});

test("a server that stays down is still a failure, after 15 s of asking", async () => {
  const down = server(503);
  assert.equal((await down.ask()).status, 503);
  assert.deepEqual(down.seen, { asked: 5, waited: 15000 });
  await assert.rejects(server("dropped").ask(), /fetch failed/);
});

const raw = "https://raw.githubusercontent.com/ourostack/ouro-ui/v1.3.685/site/public/css/ouro-theme.css";
const now = async () => {};

test("a file host that stays down is not the end: the file comes from GitHub's API", async () => {
  const asked: string[] = [];
  const api = (url: string) =>
    fromApi(url, async (from, init) => {
      asked.push(`${from} ${new Headers(init?.headers).get("accept")}`);
      return new Response("the file");
    });
  const down = async () => new Response("", { status: 503 });
  const dropped = async () => Promise.reject(new TypeError("fetch failed"));
  assert.equal(await (await fetchAgain(raw, down, now, api)).text(), "the file");
  assert.equal(await (await fetchAgain(raw, dropped, now, api)).text(), "the file");
  const once = "https://api.github.com/repos/ourostack/ouro-ui/contents/site/public/css/ouro-theme.css?ref=v1.3.685 application/vnd.github.raw+json";
  assert.deepEqual(asked, [once, once]);
});

test("when the API fails too, the file host's own answer comes back", async () => {
  const refused = (url: string) => fromApi(url, async () => new Response("", { status: 403 }));
  const unreachable = (url: string) => fromApi(url, async () => Promise.reject(new TypeError("no route")));
  const down = async () => new Response("", { status: 503 });
  assert.equal((await fetchAgain(raw, down, now, refused)).status, 503);
  assert.equal((await fetchAgain(raw, down, now, unreachable)).status, 503);
  await assert.rejects(fetchAgain(raw, async () => Promise.reject(new TypeError("fetch failed")), now, refused), /fetch failed/);
});
