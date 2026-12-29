const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const index = JSON.parse(fs.readFileSync("data/grammar-pages.json", "utf8"));
const source = fs.readFileSync("grammar-reference.js", "utf8");

test("bundled grammar index contains all 143 PDF pages", () => {
  assert.equal(index.pages.length, 143);
  assert.deepEqual(index.pages.map(page => page.pdf_page), Array.from({length:143}, (_,i)=>i+1));
  assert.ok(index.pages.every(page => typeof page.text === "string"));
});

test("offline search returns cited page results for a grammar topic", async () => {
  let fetchCalls = 0;
  const window = {};
  const context = {
    window,
    fetch: async path => {
      fetchCalls++;
      assert.equal(path, "./data/grammar-pages.json");
      return { ok: true, json: async () => index };
    }
  };
  vm.runInNewContext(source, context);
  const first = await window.searchBundledGrammarPages("اسم الفاعل");
  assert.ok(first.length > 0);
  assert.ok(first.every(hit => hit.bundled === true && hit.page >= 1 && hit.page <= 143));
  assert.ok(first[0].text.length > 0);
  await window.searchBundledGrammarPages("حروف المعاني");
  assert.equal(fetchCalls, 1, "index should be loaded once and reused in memory");
});

test("offline search returns no results for stop words only", async () => {
  const window = {};
  vm.runInNewContext(source, {
    window,
    fetch: async () => ({ok:true,json:async()=>index})
  });
  const results = await window.searchBundledGrammarPages("من في على");
  assert.equal(results.length, 0);
});
