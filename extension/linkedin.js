import { backendConnection, uploadPdf } from "./backend.js";

export async function readLinkedInPdf(file) {
  if (!/\.pdf$/i.test(file.name)) throw new Error("Choose a LinkedIn profile PDF.");
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error("Choose a nonempty file of 5 MB or less.");
  const config = await backendConnection();
  if (!config) throw new Error("Sign in to Astra in Settings before uploading your LinkedIn PDF.");
  return uploadPdf(config, file);
}
