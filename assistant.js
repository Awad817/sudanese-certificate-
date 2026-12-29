(function () {
  const form = document.getElementById("assistantForm");
  if (!form) return;
  const input = document.getElementById("assistantQuestion");
  const output = document.getElementById("assistantAnswer");
  const submit = document.getElementById("assistantSubmit");
  const rawStop = ["من","في","على","عن","الى","ما","ماذا","كيف","هو","هي","هل","ثم","او","و","يا","هذا","هذه","ذلك","التي","الذي","مع","ماهو","اشرح","اذكر","وضح","عرف","عدد","بين","استخرج","علل","لماذا","متى","اين","فيها","له","بها"];
  function normalize(value) {
    return String(value || "").toLowerCase()
      .replace(/[\u064B-\u065F\u0670ـ]/g, "")
      .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي")
      .replace(/[ؤ]/g, "و").replace(/[ئ]/g, "ي").replace(/ة/g, "ه")
      .replace(/[^\u0621-\u064Aa-z0-9\s]/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  const stop = new Set(rawStop.map(normalize));
  function terms(value) { return [...new Set(normalize(value).split(" ").filter(x => x.length > 1 && !stop.has(x)))]; }
  function openBooks() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("sudanese-certificate-books", 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("books", "readonly");
        const get = tx.objectStore("books").getAll();
        get.onsuccess = () => { const rows = get.result || []; db.close(); resolve(rows); };
        get.onerror = () => { db.close(); reject(get.error); };
      };
      req.onerror = () => reject(req.error);
    });
  }
  function excerpt(text, words, max = 1100) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length <= max) return clean;
    const n = normalize(clean);
    let at = -1;
    for (const word of words) { const p = n.indexOf(word); if (p >= 0 && (at < 0 || p < at)) at = p; }
    const start = Math.max(0, (at < 0 ? 0 : at) - Math.floor(max / 3));
    return (start ? "…" : "") + clean.slice(start, start + max) + (start + max < clean.length ? "…" : "");
  }
  function retrieve(pages, words, question) {
    const q = normalize(question), results = [];
    for (const page of pages) {
      const n = normalize(page.text);
      if (!n) continue;
      let score = q.length > 5 && n.includes(q) ? 20 : 0;
      let matched = 0;
      const freq = new Map();
      for (const token of n.split(" ")) freq.set(token, (freq.get(token) || 0) + 1);
      for (const word of words) {
        const count = freq.get(word) || 0;
        if (count) { matched++; score += Math.min(count, 4) * (word.length >= 5 ? 3 : 1.5); }
      }
      if (words.length) score += matched / words.length * 8;
      if (score > 0) results.push({ ...page, score, matchedTerms: matched });
    }
    return results.sort((a,b) => b.score - a.score || b.matchedTerms - a.matchedTerms).slice(0,5);
  }
  function renderSources(hits, words) {
    const section = document.createElement("section");
    const title = document.createElement("strong"); title.textContent = "المراجع من كتب المنهج";
    section.append(title);
    for (const hit of hits) {
      const card = document.createElement("article"); card.className = "assistant-hit";
      const h = document.createElement("strong");
      h.textContent = hit.book.name + " — صفحة PDF رقم " + hit.page + (hit.shared ? " · كتاب مشترك" : " · كتاب على جهازك");
      const p = document.createElement("p"); p.textContent = excerpt(hit.text, words, 700);
      card.append(h,p); section.append(card);
    }
    return section;
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (question.length < 3) { output.textContent = "اكتب سؤالاً أو عبارة أطول قليلاً."; return; }
    submit.disabled = true; submit.textContent = "جارٍ البحث والإجابة…";
    output.textContent = "أبحث في كتاب النحو المدمج دون إنترنت، والكتب المحلية والمشتركة عند توفرها…";
    try {
      const track = document.querySelector(".track.active")?.dataset.track || "علمي";
      const words = terms(question);
      let localHits = [];
      try {
        const books = (await openBooks()).filter(b => b.track === track && Array.isArray(b.pagesText));
        const pages = [];
        for (const book of books) book.pagesText.forEach((text,index) => { if (text && text.trim()) pages.push({ book:{name:book.name}, page:index+1, text, shared:false }); });
        localHits = retrieve(pages, words, question);
      } catch (_) {}
      let bundledHits = [];
      if (window.searchBundledGrammarPages) {
        try { bundledHits = await window.searchBundledGrammarPages(question); } catch (_) {}
      }
      let sharedHits = [];
      if (window.searchSharedBookPages) {
        try { sharedHits = await window.searchSharedBookPages(question, track); } catch (_) {}
      }
      const hits = [...bundledHits, ...sharedHits, ...localHits].sort((a,b)=>(b.score||0)-(a.score||0)).slice(0,6);
      if (!hits.length) {
        output.textContent = "لم أجد مقاطع مناسبة في كتاب النحو المدمج أو بقية الكتب المتاحة. جرّب كلمات أوضح.";
        return;
      }
      const sourceBox = renderSources(hits, words);
      if (window.askLocalAI && window.localAIEngineReady && window.localAIEngineReady()) {
        output.textContent = "وجدت صفحات من المنهج. المساعد المحلي يصوغ الإجابة الآن…";
        try {
          const answer = await window.askLocalAI(question, hits.map(hit => ({ book: hit.book.name, page: hit.page, text: excerpt(hit.text, words, 1300) })));
          const answerBox = document.createElement("article"); answerBox.className = "assistant-hit assistant-generated";
          const h = document.createElement("strong"); h.textContent = "الإجابة من المنهج";
          const p = document.createElement("p"); p.textContent = answer;
          answerBox.append(h,p); output.replaceChildren(answerBox, sourceBox);
        } catch (_) {
          const note = document.createElement("p"); note.className = "assistant-note";
          note.textContent = "تعذر توليد الإجابة بالنموذج المحلي؛ أعرض لك المقاطع الأصلية من الكتب بدلاً من التخمين.";
          output.replaceChildren(note, sourceBox);
        }
      } else {
        const note = document.createElement("p"); note.className = "assistant-note";
        note.textContent = "عُثر على هذه الصفحات من المنهج. نزّل النموذج المحلي من الأعلى لتوليد شرح؛ حالياً أعرض لك النصوص والمراجع الأصلية.";
        output.replaceChildren(note, sourceBox);
      }
    } catch (error) {
      output.textContent = "تعذر البحث في الكتب. تحقق من اتصال الإنترنت للكتب المشتركة ثم أعد المحاولة.";
    } finally { submit.disabled = false; submit.textContent = "اسأل المساعد"; }
  });
})();