// A fetch that asks again when the server, not the request, is at fault: a 5xx, a 429 or a dropped connection.
// Anything else, a 404 included, comes back at once. After the last wait it returns, or throws, what it got.
const waits = [1000, 2000, 4000, 8000];

export async function fetchAgain(
  url: string,
  get: (url: string) => Promise<Response> = fetch,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<Response> {
  for (const ms of waits) {
    try {
      const response = await get(url);
      if (response.status < 500 && response.status !== 429) return response;
      await response.body?.cancel();
    } catch {
      // The connection dropped: ask again.
    }
    await wait(ms);
  }
  return get(url);
}
