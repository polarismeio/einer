import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const stage = await mkdtemp(path.join(root, ".einer-build-"));
try {
  await cp(path.join(root, "extension"), stage, { recursive: true });
  const vendor = path.join(stage, "vendor");
  await mkdir(vendor);
  const assets = {
    "pdfjs-dist/build/pdf.min.mjs": "pdf.mjs",
    "pdfjs-dist/build/pdf.worker.min.mjs": "pdf.worker.mjs",
    "pdfjs-dist/LICENSE": "PDFJS-LICENSE",
    "libphonenumber-js/bundle/libphonenumber-min.js": "phone.js",
    "libphonenumber-js/LICENSE": "PHONE-LICENSE",
  };
  for (const [source, name] of Object.entries(assets)) {
    await cp(path.join(root, "node_modules", source), path.join(vendor, name));
  }
  const dist = path.join(root, "dist");
  await rm(dist, { recursive: true, force: true });
  await rename(stage, dist);
} finally {
  await rm(stage, { recursive: true, force: true });
}
