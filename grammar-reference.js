/* Offline, bundled search for the Sudanese Arabic grammar reference. */
(function () {
  "use strict";
  let indexPromise = null;
  function normalize(value) {
    return String(value || "").toLowerCase()
      .replace(/[\u064B-\u065F\u0670ـ]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي")
      .replace(/[ؤ]/g, "و").replace(/[ئ]/g, "ي")
      .replace(/ة/g, "ه").replace(/ـ/g, "")
      .replace(/[^\u0621-\u064Aa-z0-9\s]/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  const STOP = new Set(["من","في","على","عن","الى","إلى","ما","ماذا","كيف","هو","هي","هل","ثم","او","أو","هذا","هذه","ذلك","التي","الذي","مع","اشرح","اذكر","وضح","عرف","عدد","بين","علل","لماذا","متى","اين","أين","ماهو","ماهي"].map(normalize));
  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch("./data/grammar-pages.json", { cache: "default" })
        .then(response => {
          if (!response.ok) throw new Error("تعذر تحميل فهرس كتاب النحو المدمج.");
          return response.json();
        })
        .then(data => {
          if (!data || !Array.isArray(data.pages) || data.pages.length !== 143) {
            throw new Error("فهرس كتاب النحو غير مكتمل أو غير صالح.");
          }
          return data;
        })
        .catch(error => { indexPromise = null; throw error; });
    }
    return indexPromise;
  }
  async function search(question) {
    const data = await loadIndex();
    const query = normalize(question);
    const terms = [...new Set(query.split(" ").filter(term => term.length > 1 && !STOP.has(term)))];
    if (!query || !terms.length) return [];
    const results = [];
    for (const page of data.pages) {
      const text = String(page.text || "");
      const normalized = normalize(text);
      if (!normalized) continue;
      let score = normalized.includes(query) ? 30 : 0;
      let matched = 0;
      for (const term of terms) {
        let count = 0, from = 0, at;
        while ((at = normalized.indexOf(term, from)) !== -1 && count < 8) {
          count++; from = at + term.length;
        }
        if (count) { matched++; score += Math.min(count, 4) * (term.length >= 5 ? 3 : 1.5); }
      }
      score += (matched / terms.length) * 10;
      if (score > 0) results.push({
        book: { name: data.title || "كتاب قواعد اللغة العربية" },
        page: Number(page.pdf_page), text, shared: false, bundled: true,
        score, matchedTerms: matched
      });
    }
    return results.sort((a,b) => b.score-a.score || b.matchedTerms-a.matchedTerms).slice(0,6);
  }
  window.searchBundledGrammarPages = search;
})();
