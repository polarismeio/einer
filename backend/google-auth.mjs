import { readFile, writeFile, rename } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import { join } from "node:path";

let pending;
const callback = "http://localhost:8765/oauth/google/callback";
async function client() {
  const path = join(process.env.CREDENTIALS_DIRECTORY, "google-oauth.json");
  const { web } = JSON.parse(await readFile(path, "utf8"));
  if (!web?.redirect_uris?.includes(callback)) throw new Error("Google redirect URI missing");
  return web;
}

export async function authorizationUrl() {
  const config = await client();
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(32).toString("base64url");
  pending = { verifier, state, expires: Date.now() + 30 * 60 * 1000 };
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.client_id, redirect_uri: callback, response_type: "code",
    scope: "https://www.googleapis.com/auth/drive.file", access_type: "offline",
    prompt: "consent", state, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  return url.href;
}

export async function finishAuthorization(url, directory) {
  const attempt = pending;
  if (!attempt || attempt.expires < Date.now() || url.searchParams.get("state") !== attempt.state) {
    throw new Error("Authorization expired or invalid. Request a new connection link.");
  }
  pending = undefined;
  if (url.searchParams.has("error")) throw new Error("Google authorization was declined.");
  const code = url.searchParams.get("code");
  if (!code) throw new Error("Google authorization code missing.");
  const config = await client();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      client_id: config.client_id, client_secret: config.client_secret, code,
      redirect_uri: callback, grant_type: "authorization_code", code_verifier: attempt.verifier,
    }),
  });
  if (!response.ok) throw new Error("Google token exchange failed. Request a new connection link.");
  const tokens = await response.json();
  if (!tokens.refresh_token || !tokens.scope?.split(" ").includes("https://www.googleapis.com/auth/drive.file")) {
    throw new Error("Google did not grant persistent file access. Request a new connection link.");
  }
  const target = join(directory, "google-tokens.json");
  await writeFile(target + ".tmp", JSON.stringify(tokens), { mode: 0o600 });
  await rename(target + ".tmp", target);
}
