const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync("app.js", "utf8");
const declaration = app.split("\n").find(line => line.startsWith("function normalizeArabicSearch("));
assert.ok(declaration, "Arabic normalization function must exist");
const normalizeArabicSearch = vm.runInNewContext(declaration + "\nnormalizeArabicSearch");

test("normalizes Arabic diacritics and letter variants", () => {
  assert.equal(normalizeArabicSearch("إِنَّ أَحْمَدَ"), "ان احمد");
});

test("normalizes ta marbuta, alif maqsura and hamza variants", () => {
  assert.equal(normalizeArabicSearch("مدرسة فتى مسؤول"), "مدرسه فتي مسوول");
});

test("removes punctuation and collapses whitespace", () => {
  assert.equal(normalizeArabicSearch("  الثورة،   المهدية! "), "الثوره المهديه");
});

test("keeps Latin letters and digits searchable", () => {
  assert.equal(normalizeArabicSearch("PDF 2026"), "pdf 2026");
});
