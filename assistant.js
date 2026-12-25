(() => {
  const form=document.getElementById("assistantForm");
  if(!form)return;
  const input=document.getElementById("assistantQuestion");
  const output=document.getElementById("assistantAnswer");
  const stop=new Set(["من","في","على","عن","الى","إلى","ما","ماذا","كيف","هو","هي","هل","ثم","او","أو","و","يا","هذا","هذه","ذلك","التي","الذي","مع","ماهو","اشرح","اذكر"]);
  function normalize(value){
    return String(value||"").toLowerCase().replace(/[\u064B-\u065F\u0670ـ]/g,"").replace(/[أإآ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[^\u0621-\u064Aa-z0-9\s]/g," ").replace(/\s+/g," ").trim();
  }
  function terms(value){return normalize(value).split(" ").filter(x=>x.length>1&&!stop.has(x));}
  function openBooks(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open("sudanese-certificate-books",1);
      req.onsuccess=()=>{const db=req.result;const tx=db.transaction("books","readonly");const get=tx.objectStore("books").getAll();get.onsuccess=()=>resolve(get.result||[]);get.onerror=()=>reject(get.error);};
      req.onerror=()=>reject(req.error);
    });
  }
  function makeExcerpt(text,words){
    const clean=String(text||"").replace(/\s+/g," ").trim();
    if(clean.length<=520)return clean;
    const n=normalize(clean);let at=-1;
    for(const word of words){const p=n.indexOf(word);if(p>=0&&(at<0||p<at))at=p;}
    const start=Math.max(0,(at<0?0:at)-150);
    return (start?"…":"")+clean.slice(start,start+520)+"…";
  }
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const question=input.value.trim();
    if(question.length<3){output.textContent="اكتب سؤالاً أو عبارة أطول قليلاً.";return;}
    output.textContent="أبحث في الكتب المفهرسة على هذا الجهاز…";
    try{
      const track=document.querySelector(".track.active")?.dataset.track||"علمي";
      const books=(await openBooks()).filter(b=>b.track===track&&Array.isArray(b.pagesText));
      const words=terms(question);
      if(!books.length){output.textContent="لا توجد كتب مفهرسة في القسم "+track+". أضف كتب PDF ثم اضغط «استخراج النص» لكل كتاب. يعمل هذا البحث دون إنترنت.";return;}
      const hits=[];
      for(const book of books){
        book.pagesText.forEach((pageText,index)=>{
          const normalized=normalize(pageText);
          if(!normalized)return;
          let score=0;
          for(const word of words){const re=new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"g");const matches=normalized.match(re);if(matches)score+=Math.min(matches.length,5)*(word.length>4?2:1);}
          if(score>0)hits.push({book,page:index+1,text:pageText,score});
        });
      }
      hits.sort((a,b)=>b.score-a.score);
      if(!hits.length){output.textContent="لم أجد تطابقاً واضحاً في نصوص الكتب المفهرسة. جرّب كلمات أبسط، أو تأكد من فهرسة الكتاب. لن أخمّن إجابة من خارج المنهج.";return;}
      const heading=document.createElement("p");heading.className="assistant-note";heading.textContent="وجدت مقاطع قريبة من سؤالك في المنهج. هذه مرحلة البحث والاسترجاع؛ ليست صياغة جواب مولّد بالذكاء الاصطناعي بعد.";
      output.replaceChildren(heading);
      hits.slice(0,5).forEach(hit=>{
        const card=document.createElement("article");card.className="assistant-hit";
        const title=document.createElement("strong");title.textContent=hit.book.name+" — الصفحة "+hit.page;
        const excerpt=document.createElement("p");excerpt.textContent=makeExcerpt(hit.text,words);
        card.append(title,excerpt);output.append(card);
      });
      const note=document.createElement("p");note.className="assistant-note";note.textContent="للحصول على إجابة أدق، تأكد أن الكتاب هو كتاب المنهج الصحيح وأن النص مستخرج بوضوح. الكتب المصوّرة تحتاج OCR عربي غير مفعّل حالياً.";
      output.append(note);
    }catch(error){output.textContent="تعذر البحث في المكتبة المحلية. أغلق الصفحة وافتحها مجدداً، ثم حاول مرة أخرى.";}
  });
})();