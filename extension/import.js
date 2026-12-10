export const maxFileBytes = 5 * 1024 * 1024;

export function fileType(file) {
  const type = file.name.split(".").pop().toLowerCase();
  if (!["txt", "pdf", "docx"].includes(type)) throw new Error("Choose a PDF, DOCX or TXT file.");
  if (!file.size || file.size > maxFileBytes) throw new Error("Choose a nonempty file of 5 MB or less.");
  return type;
}

export async function pdfPages(file, maxPages) {
  const { getDocument, GlobalWorkerOptions } = await import("./vendor/pdf.mjs");
  GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.mjs", import.meta.url).href;
  const load = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: false });
  try {
    const doc = await load.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(maxPages, doc.numPages); n++) {
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent();
      pages.push(items);
    }
    return pages;
  } finally {
    await load.destroy();
  }
}

async function pdfText(file) {
  const pages = await pdfPages(file, 3);
  return pages.map(items => items.map(item => (item.str ?? "") + (item.hasEOL ? "\n" : " ")).join("")).join("\n");
}

async function docxText(file) {
  const { unzipSync, strFromU8 } = await import("./vendor/fflate.js");
  const key = "word/document.xml";
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: entry => entry.name === key && entry.originalSize <= maxFileBytes
  });
  if (!files[key]) throw new Error("Unreadable document.");
  const xml = new DOMParser().parseFromString(strFromU8(files[key]), "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("Unreadable document.");
  return Array.from(xml.getElementsByTagNameNS("*", "p"), p =>
    Array.from(p.getElementsByTagNameNS("*", "t"), el => el.textContent).join("")
  ).join("\n");
}

export async function profileSuggestions(file, type) {
  const text = type === "pdf" ? await pdfText(file) : type === "docx" ? await docxText(file) : await file.text();
  const title = text.match(/^\s*(?:headline|profile title|job title|title|role)[ \t]*:[ \t]*([^\r\n]+)/im)?.[1]?.trim();
  const location = text.match(/^\s*(?:location|city|based in)[ \t]*:[ \t]*([^\r\n]+)/im)?.[1]?.trim();
  return { title, location };
}
