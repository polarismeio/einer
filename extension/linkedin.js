import { profileHeader } from "./profile-header.js";
import { backendConnection, uploadPdf } from "./backend.js";
import { pdfPages } from "./import.js";

export async function readLinkedInPdf(file) {
  if (!/\.pdf$/i.test(file.name)) throw new Error("Choose a LinkedIn profile PDF.");
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error("Choose a nonempty file of 5 MB or less.");
  const config = await backendConnection();
  if (config) return uploadPdf(config, file);
  const [items] = await pdfPages(file, 1);
  return profileHeader(items);
}
