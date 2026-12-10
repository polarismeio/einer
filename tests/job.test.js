import test from "node:test";
import assert from "node:assert/strict";
import { jobFromTab } from "../extension/job.js";

test("capture keeps the exact URL and populates only Job Link and the local date", () => {
  const url = "https://jobs.example.test/roles?id=217#apply";
  assert.deepEqual(jobFromTab({ url, title: "Other data" }, new Date(2026, 0, 3, 23, 59)), {
    jobLink: url, date: "2026-01-03",
  });
});

test("unavailable and internal pages cannot become job links", () => {
  for (const url of [undefined, "chrome://settings", "about:blank"]) {
    assert.throws(() => jobFromTab({ url }), /job web page/);
  }
});
