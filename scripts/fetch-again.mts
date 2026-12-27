// A fetch that asks again when the server, not the request, is at fault: a 5xx, a 429 or a dropped connection.
// Anything else, a 404 included, comes back at once. After the last wait, a file on raw.githubusercontent.com is asked for
// from GitHub's API, a different host that serves the same bytes; if that fails too, it returns, or throws, what it got.
const waits = [1000, 2000, 4000, 8000];

const theirFault = (response: Response) => response.status >= 500 || response.status === 429;

/** The same file from GitHub's API, or null when `url` isn't a file on raw.githubusercontent.com or the API doesn't give it. */
export async function fromApi(url: string, get: typeof fetch = fetch): Promise<Response | null> {
  const [, repo, ref, path] = url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/([^?#]+)$/) ?? [];
  if (!repo || !ref || !path) return null;
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  try {
    const response = await get(`https://api.github.com/repos/${repo}/contents/${path}?ref=${ref}`, {
      headers: { accept: "application/vnd.github.raw+json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(30_000),
    });
    if (response.ok) return response;
    await response.body?.cancel();
  } catch {
    // The API is out of reach too: the caller gets the first host's answer.
  }
  return null;
}

export async function fetchAgain(
  url: string,
  get: (url: string) => Promise<Response> = fetch,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms)),
  elsewhere: (url: string) => Promise<Response | null> = fromApi,
): Promise<Response> {
  for (const ms of waits) {
    try {
      const response = await get(url);
      if (!theirFault(response)) return response;
      await response.body?.cancel();
    } catch {
      // The connection dropped: ask again.
    }
    await wait(ms);
  }
  try {
    const response = await get(url);
    return theirFault(response) ? ((await elsewhere(url)) ?? response) : response;
  } catch (error) {
    const response = await elsewhere(url);
    if (response) return response;
    throw error;
  }
}
