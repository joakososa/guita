// The API of the app, behind Cloudflare Access.

export class SessionExpired extends Error {}
export class Offline extends Error {}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      redirect: "manual", // Access answers an expired session with a redirect to its login page
    });
  } catch {
    throw new Offline();
  }
  if (response.type === "opaqueredirect" || response.status === 401 || response.status === 403) throw new SessionExpired();
  return response;
}

/** @returns {Promise<{ status: number, data: any }>} */
export async function api(method, path, body) {
  const response = await request(method, path, body);
  return { status: response.status, data: await response.json().catch(() => null) };
}

/** An answer to keep as a file. */
export async function file(method, path) {
  const response = await request(method, path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.blob();
}

/** The answer of a GET, or an error if the server had a problem. */
export async function read(path) {
  const { status, data } = await api("GET", path);
  if (status !== 200) throw new Error(`${path}: ${status}`);
  return data;
}
