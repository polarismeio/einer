import { authorizationUrl, finishAuthorization } from "./google-auth.mjs";
import { captureJob } from "./notion.mjs";
import { analyze, model } from "./analyze.mjs";
import { createServer } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { fork } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const token = process.env.EINER_TOKEN;
if (!token || token.length < 32) throw new Error("Set EINER_TOKEN to a random secret of at least 32 characters.");
process.umask(0o077);
const dir = resolve(process.env.EINER_DATA_DIR || "backend-data");
mkdirSync(dir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(dir, "profiles.sqlite"));
db.exec("CREATE TABLE IF NOT EXISTS imports (digest TEXT PRIMARY KEY, pdf BLOB NOT NULL, fields TEXT NOT NULL)");
db.exec("CREATE TABLE IF NOT EXISTS ai_imports (digest TEXT, model TEXT, fields TEXT NOT NULL, PRIMARY KEY(digest, model))");
const findAI = db.prepare("SELECT fields FROM ai_imports WHERE digest = ? AND model = ?");
const saveAI = db.prepare("INSERT INTO ai_imports VALUES (?, ?, ?)");
const find = db.prepare("SELECT fields FROM imports WHERE digest = ?");
const save = db.prepare("INSERT INTO imports (digest, pdf, fields) VALUES (?, ?, ?) ON CONFLICT(digest) DO UPDATE SET fields=excluded.fields");
const digest = value => createHash("sha256").update(value).digest();
const credential = digest("Bearer " + token);
const limit = 5 * 1024 * 1024;

function extract(pdf, ai) {
  return new Promise((resolve, reject) => {
    const worker = fork(new URL("./extract.mjs", import.meta.url), ai ? ["--text"] : [], {
      execArgv: ["--max-old-space-size=192"], env: {}, timeout: 15000, killSignal: "SIGKILL",
      stdio: ["pipe", "ignore", "ignore", "ipc"],
    });
    let fields;
    worker.on("message", message => { fields = message; });
    worker.once("error", reject);
    worker.stdin.on("error", reject);
    worker.once("exit", code => code === 0 && fields ? resolve(fields) : reject(new Error("Unreadable PDF")));
    worker.stdin.end(pdf);
  });
}

let busy = false;
const server = createServer(async (req, res) => {
  const reply = (code, body = {}) => {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
  if (req.method === "GET" && req.url.startsWith("/oauth/google/callback?")) {
    try {
      await finishAuthorization(new URL(req.url, "http://localhost:8765"), dir);
      return reply(200, { message: "Google Drive connected to Einer. You can close this tab." });
    } catch (error) { return reply(400, { message: error.message }); }
  }
  if (!timingSafeEqual(credential, digest(req.headers.authorization || ""))) return reply(401);
  if (req.method === "POST" && req.url === "/google/authorize") {
    try { return reply(200, { url: await authorizationUrl() }); }
    catch { return reply(503, { message: "Google OAuth configuration unavailable." }); }
  }
  if (req.method === "GET" && req.url === "/health") return reply(200, { ok: true });
  if (req.method === "POST" && req.url === "/jobs") {
    if (req.headers["content-type"] !== "application/json") return reply(415);
    let url;
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 16384) return reply(413);
        chunks.push(chunk);
      }
      ({ url } = JSON.parse(Buffer.concat(chunks).toString()));
      if (typeof url !== "string" || url.length > 2000 || !["https:", "http:"].includes(new URL(url).protocol)) return reply(400);
    } catch { return reply(400); }
    try { return reply(200, { message: await captureJob(url) }); }
    catch { return reply(502, { message: "Could not save the job. Check the server’s Notion connection and try again." }); }
  }
  const ai = req.url === "/linkedin-pdfs/openai";
  if (req.method !== "POST" || (!ai && req.url !== "/linkedin-pdfs")) return reply(404);
  if (ai && !process.env.OPENAI_API_KEY) return reply(501);
  if (req.headers["content-type"] !== "application/pdf") return reply(415);
  if (Number(req.headers["content-length"]) > limit) return reply(413);
  if (busy) return reply(503);
  busy = true;
  try {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) return reply(413);
      chunks.push(chunk);
    }
    const pdf = Buffer.concat(chunks);
    if (pdf.subarray(0, 5).toString() !== "%PDF-") return reply(422);
    const key = digest(pdf).toString("hex");
    const cached = ai ? findAI.get(key, model) : find.get(key);
    if (cached && cached.fields !== "null") return reply(200, JSON.parse(cached.fields));
    let extracted;
    try { extracted = await extract(pdf, ai); } catch { return reply(422); }
    let fields = extracted;
    if (ai) {
      try { fields = await analyze(extracted); } catch { return reply(502); }
      db.exec("BEGIN");
      try {
        // Store the PDF once. A NULL-free sentinel allows a later local parse.
        if (!find.get(key)) save.run(key, pdf, "null");
        saveAI.run(key, model, JSON.stringify(fields));
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
    } else {
      save.run(key, pdf, JSON.stringify(fields));
    }
    reply(201, fields);
  } catch { if (!res.headersSent && !res.destroyed) reply(500); }
  finally { busy = false; }
});
server.requestTimeout = 20000;
server.listen(Number(process.env.PORT || 8765), "127.0.0.1");
