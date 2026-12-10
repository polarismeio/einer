import test from "node:test";
import assert from "node:assert/strict";
import { bangkokDate, captureJob, writeJob } from "../backend/notion.mjs";

test("Sunday to Monday rolls over at Bangkok midnight", () => {
  assert.equal(bangkokDate(new Date("2026-12-13T16:59:59Z")), "2026-12-13");
  assert.equal(bangkokDate(new Date("2026-12-13T17:00:00Z")), "2026-12-14");
});

test("write only the Date and Job Link to the selected data source", async t => {
  const bodies = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return Response.json(url.endsWith("/query") ? { results: [] } : { id: "page" });
  });
  const url = "https://job.example/post?id=7#details";
  assert.equal(await writeJob({ id: "source", token: "fixture" }, url, "2026-12-14"), "Saved to Notion");
  assert.deepEqual(bodies[1], { parent: { type: "data_source_id", data_source_id: "source" },
    properties: { Date: { date: { start: "2026-12-14" } }, "Job Link": { url } } });
});

test("same-day duplicate and permission error do not cause a create", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ results: [{ id: "existing" }] }));
  const args = [{ id: "source", token: "fixture" }, "https://jobs.example/", "2026-12-10"];
  assert.equal(await writeJob(...args), "Already saved today");
  request.mock.mockImplementation(async () => new Response("", { status: 403 }));
  await assert.rejects(writeJob(...args), /access/);
  assert.equal(request.mock.callCount(), 2);
});

test("concurrent attaches share one Notion lookup and insert", async t => {
  t.mock.method(globalThis, "fetch", async url =>
    Response.json(url.endsWith("/query") ? { results: [] } : { id: "created" }));
  const oldToken = process.env.NOTION_TOKEN;
  const oldSource = process.env.NOTION_DATA_SOURCE_ID;
  process.env.NOTION_TOKEN = "test";
  process.env.NOTION_DATA_SOURCE_ID = "test-source";
  try {
    const url = "https://jobs.example/test";
    assert.deepEqual(await Promise.all([captureJob(url), captureJob(url)]), ["Saved to Notion", "Saved to Notion"]);
    assert.equal(fetch.mock.callCount(), 2);
  } finally {
    if (oldToken === undefined) delete process.env.NOTION_TOKEN;
    else process.env.NOTION_TOKEN = oldToken;
    if (oldSource === undefined) delete process.env.NOTION_DATA_SOURCE_ID;
    else process.env.NOTION_DATA_SOURCE_ID = oldSource;
  }
});
