import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { profileHeader } from "../extension/profile-header.js";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const task = getDocument({
  data: new Uint8Array(Buffer.concat(chunks)), isEvalSupported: false,
  useSystemFonts: false, verbosity: 0,
});
try {
  const page = await (await task.promise).getPage(1);
  const { items } = await page.getTextContent();
  if (process.argv.includes("--text")) {
    const text = items.map(item => (item.str || "") + (item.hasEOL ? "\n" : " ")).join("").trim().slice(0, 12000);
    if (!text) throw new Error("Empty page");
    process.send(text);
  } else {
    process.send(profileHeader(items));
  }
} catch {
  process.exitCode = 1;
} finally {
  await task.destroy();
}
