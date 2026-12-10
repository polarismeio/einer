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
