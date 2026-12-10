import test from "node:test";
import assert from "node:assert/strict";
import { readLinkedInPdf } from "../extension/linkedin.js";

test("reject unsupported, empty and oversized files before any upload", async () => {
  for (const name of ["Profile.csv", "Profile.zip", "Resume.docx"]) {
    await assert.rejects(readLinkedInPdf({name, size: 10}), /LinkedIn profile PDF/);
  }
  for (const size of [0, 5 * 1024 * 1024 + 1]) {
    await assert.rejects(readLinkedInPdf({name: "Profile.PDF", size}), /5 MB/);
  }
});
