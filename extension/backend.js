import { connection } from "./notion.js";

export const backendConnection = value => connection(value, "pdf-server");

async function request(config, path, file) {
  let response;
  try {
    response = await fetch("http://127.0.0.1:8765" + path, {
      method: file ? "POST" : "GET",
      headers: { Authorization: "Bearer " + config.token, ...(file && { "Content-Type": "application/pdf" }) },
      body: file, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(60000),
    });
  } catch { throw new Error("Could not reach the Einer PDF server. Check your SSH tunnel."); }
  if (response.status === 401) throw new Error("Check the Einer server token in Settings.");
  if (response.status === 422) throw new Error("Text unavailable. Enter the details manually.");
  if (response.status === 501 && path === "/linkedin-pdfs/openai") return request(config, "/linkedin-pdfs", file);
  if (response.status === 502) throw new Error("OpenAI analysis unavailable. Choose the file again to retry.");
  if (!response.ok) throw new Error("PDF server returned HTTP " + response.status + ".");
  return response.json();
}

export const checkBackend = config => request(config, "/health");
export const uploadPdf = (config, file) => request(config, "/linkedin-pdfs/openai", file);
