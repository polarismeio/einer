import { connection } from "./connection.js";

export const backendConnection = value => connection(value, "pdf-server");

async function request(config, path, file, contentType = "application/pdf") {
  let response;
  try {
    response = await fetch("http://127.0.0.1:8765" + path, {
      method: file ? "POST" : "GET",
      headers: { Authorization: "Bearer " + config.token, ...(file && { "Content-Type": contentType }) },
      body: file, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(180000),
    });
  } catch { throw new Error("Could not reach the Einer server. Check your SSH tunnel."); }
  if (response.status === 401) throw new Error("Check the Einer server token in Settings.");
  if (path === "/jobs" && !response.ok) {
    throw new Error(response.status === 400 ? "Choose a valid job URL of up to 2,000 characters." : "Could not save the job to Notion. Check the server connection and try again.");
  }
  if (response.status === 422) throw new Error("Text unavailable. Enter the details manually.");
  if (response.status === 501 && path === "/linkedin-pdfs/openai") return request(config, "/linkedin-pdfs", file);
  if (response.status === 502 || response.status === 503) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || "Profile processing unavailable. Choose the file again to retry.");
  }
  if (!response.ok) throw new Error("PDF server returned HTTP " + response.status + ".");
  return response.json();
}

export const checkBackend = config => request(config, "/health");
export const uploadPdf = (config, file) => request(config, "/linkedin-pdfs/openai", file);

export async function saveJob(url) {
  const config = await backendConnection();
  if (!config) throw new Error("Connect your Einer server in Settings to save jobs.");
  const result = await request(config, "/jobs", JSON.stringify({ url }), "application/json");
  return result.message;
}
