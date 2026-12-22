import {test} from "node:test";
import assert from "node:assert/strict";
import {readTemplate, templatePayload, templateKey} from "../extension/profile-template.js";

test("profile template keys separate users and profiles", () => {
  assert.notDeepEqual(templateKey("me","a"),templateKey("me","b"));
  assert.notDeepEqual(templateKey("me","a"),templateKey("someone","a"));
  assert.deepEqual(templateKey("ME","a"),templateKey("me","a"));
});

test("only DOCX or PDF templates within the upload limit can replace a file", async () => {
  for (const [name, data] of [["test.pdf","x"],["test.doc","PK\x03\x04"],["test.docx","%PDF-"]]) {
    await assert.rejects(readTemplate(new File([data],name)));
  }
  await assert.rejects(readTemplate({name:"test.pdf",size:3145729}),/3 MB/);
  const pdf = await readTemplate(new File(["%PDF-fixture",new Uint8Array(3145728-12)],"Resume.PDF"));
  const word = await readTemplate(new File(["PK\x03\x04word"],"Resume.docx"));
  assert.equal(pdf.pdf,true);
  assert.equal(word.pdf,false);
  assert.notEqual(pdf.id,word.id);
  assert.equal(atob(templatePayload(pdf)).length,3145728);
  assert.equal(atob(templatePayload(word)),"PK\x03\x04word");
});
