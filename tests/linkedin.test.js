import test from "node:test";
import assert from "node:assert/strict";
import { fromExport, memberLink } from "../extension/linkedin.js";

test("extract identity, quoted location and newest ongoing position", () => {
  const profile = '\uFEFFFirst Name,Last Name,Geo Location\r\nJane,Doe,"Austin, TX"';
  const positions = 'Title,Started On,Finished On\nOld,Jan 2025,Jun 2025\nMentor,Jan 2020,\n"Lead, Design",Mar 2024,';
  assert.deepEqual(fromExport(profile,positions), {fullName:"Jane Doe",title:"Lead, Design",location:"Austin, TX"});
  assert.equal(fromExport(profile).title,"");
});
test("canonical member link and rejected non-profile URLs", () => {
  assert.equal(memberLink("https://www.linkedin.com/in/jane/?trk=test"),"https://www.linkedin.com/in/jane/");
  for (const url of ["https://linkedin.com.evil.test/in/jane","https://linkedin.com/jobs/1","http://linkedin.com/in/a"]) assert.throws(()=>memberLink(url));
});

test("prefer the member headline over a current position", () => {
  const profile = "First Name,Headline\nJane,Building accessible products";
  assert.equal(fromExport(profile, "Title,Finished On\nEngineer,").title, "Building accessible products");
});
