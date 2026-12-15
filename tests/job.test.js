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

test('sign-in return parameters are removed while the job identifier stays intact', () => {
  const base = 'https://landoffer.ai/careers/software-engineer';
  const url = base + '?id=123&code=example&state=example&iss=example&scope=email&authuser=0&prompt=consent#apply';
  assert.equal(jobFromTab({url}).jobLink, base + '?id=123#apply');
  assert.equal(jobFromTab({url:base+'?code=role42'}).jobLink, base+'?code=role42');
});
