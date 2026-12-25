import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchAgain } from "../scripts/fetch-again.mts";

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
