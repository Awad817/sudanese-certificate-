(function () {
  const SUPABASE_URL = "https://qyeouzrdeyhzlzyklblg.supabase.co";
  const SUPABASE_KEY = "sb_publishable_KL2pzzzq7V_6BqRcix02mA_q6FNFCmy";
  const client = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY);
  window.sharedBooksClient = client || null;
  const $ = id => document.getElementById(id);
  const list = $("sharedBooksList"), loginPanel = $("adminLoginPanel"), uploadPanel = $("adminUploadPanel");
  const status = $("adminStatus");
  let currentAdmin = false;
  function say(message, error=false) { if (status) { status.textContent=message; status.classList.toggle("error",error); } }
  function safeName(value) { const name=String(value||"").toLowerCase(); return name.endsWith(".pdf") ? "book.pdf" : "book.pdf"; }
  async function extractPages(file) {
    if (!window.pdfjsLib) throw new Error("مكتبة PDF غير جاهزة.");
    const pdf = await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
    const pages=[];
    for(let n=1;n<=pdf.numPages;n++){
      const page=await pdf.getPage(n);
      const content=await page.getTextContent();
      const text=content.items.map(x=>x.str).join(" ").replace(/\s+/g," ").trim();
      if(text) pages.push({page_number:n,page_text:text});
      if(page.cleanup) page.cleanup();
    }
    if(!pages.length) throw new Error("لم أجد نصاً قابلاً للاستخراج في الملف. يبدو أنه PDF مصوّر ويحتاج OCR قبل نشره.");
    return {pages,pageCount:pdf.numPages};
  }
  let sharedOcrLoader=null;
  function loadSharedOcr(){
    if(window.Tesseract)return Promise.resolve(window.Tesseract);
    if(sharedOcrLoader)return sharedOcrLoader;
    sharedOcrLoader=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error("لم يتم تحميل محرك OCR"));
      script.onerror=()=>reject(new Error("تعذر تحميل محرك OCR. تحقق من الإنترنت."));
      document.head.append(script);
    });
    return sharedOcrLoader;
  }
  function isArabicOcrUsable(value){
    const s=String(value||"").trim();
    const ar=(s.match(/[\u0621-\u064A]/g)||[]).length;
    const latin=(s.match(/[A-Za-z0-9]/g)||[]).length;
    return s.length>=25&&ar>=15&&ar/(ar+latin+1)>=0.18;
  }
  async function repairSharedBookWithOcr(book,button){
    let worker=null,pdf=null,canvas=null;
    const original=button.textContent;
    button.disabled=true;
    try{
      say("جارٍ تحميل محرك OCR العربي. اترك الصفحة مفتوحة...");
      const Tesseract=await loadSharedOcr();
      worker=await Tesseract.createWorker("ara",1,{
        logger:info=>{
          if(info.status==="recognizing text")
            button.textContent="OCR الصفحة الحالية "+Math.round((info.progress||0)*100)+"%";
        },
        workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js",
        corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core-simd-lstm.wasm.js",
        langPath:"https://tessdata.projectnaptha.com/4.0.0"
      });
      const downloaded=await client.storage.from("shared-books").download(book.storage_path);
      if(downloaded.error)throw downloaded.error;
      if(!downloaded.data)throw new Error("ملف PDF غير متاح");
      pdf=await pdfjsLib.getDocument({data:await downloaded.data.arrayBuffer()}).promise;
      const existing=await client.from("book_pages").select("page_number,page_text").eq("book_id",book.id);
      if(existing.error)throw existing.error;
      const completed=new Set((existing.data||[]).filter(row=>isArabicOcrUsable(row.page_text)).map(row=>row.page_number));
      let saved=0,skipped=0;
      for(let n=1;n<=pdf.numPages;n++){
        if(completed.has(n)){skipped++;button.textContent="تجاوز صفحة معالجة "+n+" من "+pdf.numPages;continue;}
        button.textContent="معالجة "+n+" من "+pdf.numPages;
        let page=null;
        try{
          page=await pdf.getPage(n);
          const viewport=page.getViewport({scale:1.8});
          canvas=document.createElement("canvas");
          canvas.width=Math.ceil(viewport.width);
          canvas.height=Math.ceil(viewport.height);
          const ctx=canvas.getContext("2d");
          if(!ctx)throw new Error("تعذر تجهيز صورة الصفحة "+n);
          await page.render({canvasContext:ctx,viewport}).promise;
          const recognized=await worker.recognize(canvas);
          const text=String(recognized.data.text||"").replace(/\s+/g," ").trim();
          const confidence=Number(recognized.data.confidence);
          if(!isArabicOcrUsable(text)||(Number.isFinite(confidence)&&confidence<30)){skipped++;say("تم تجاوز الصفحة "+n+" لأن نتيجة التعرف أو دقتها غير كافية.");continue;}
          const result=await client.from("book_pages").upsert(
            {book_id:book.id,page_number:n,page_text:text},
            {onConflict:"book_id,page_number"}
          );
          if(result.error)throw result.error;
          saved++;
          say("تمت معالجة وحفظ "+saved+" من "+pdf.numPages+" صفحة في "+book.title);
        }finally{
          if(canvas){canvas.width=1;canvas.height=1;canvas=null;}
          if(page&&page.cleanup)page.cleanup();
        }
      }
      say("انتهت معالجة "+book.title+". حُفظت "+saved+" صفحة جديدة، وتُركت "+skipped+" صفحة دون تغيير.");
      button.textContent="اكتمل OCR";
    }catch(error){
      say("توقفت المعالجة بعد حفظ الصفحات المكتملة: "+(error?.message||"خطأ غير معروف"),true);
      button.textContent="استكمال OCR";
    }finally{
      if(pdf)try{await pdf.destroy();}catch(_){}
      if(worker)try{await worker.terminate();}catch(_){}
      button.disabled=false;
      if(button.textContent===original)button.textContent="فهرسة OCR عربي";
    }
  }
  async function loadSharedBooks() {
    if(!client||!list){ if(list)list.textContent="تعذر الاتصال بخدمة الكتب المشتركة."; return; }
    const {data,error}=await client.from("book_catalog").select("id,title,subject,grade,track,storage_path,page_count,created_at").eq("is_published",true).order("created_at",{ascending:false});
    if(error){list.textContent="تعذر تحميل الكتب المشتركة: "+error.message;return;}
    list.replaceChildren();
    if(!data?.length){const p=document.createElement("p");p.className="muted";p.textContent="لا توجد كتب مشتركة منشورة حالياً.";list.append(p);return;}
    for(const book of data){
      const card=document.createElement("article");card.className="book-card";
      const title=document.createElement("h3");title.textContent=book.title;
      const meta=document.createElement("p");meta.textContent=book.subject+" · "+book.track+" · "+(book.page_count||"؟")+" صفحة";
      const open=document.createElement("button");open.className="open-book";open.textContent="فتح الكتاب";
      open.addEventListener("click",async()=>{
        open.disabled=true;open.textContent="جارٍ تحميل الكتاب...";
        try{
          const {data:blob,error}=await client.storage.from("shared-books").download(book.storage_path);
          if(error)throw error;
          if(!blob)throw new Error("لم يصل ملف الكتاب من التخزين");
          if(typeof window.openPdf!=="function")throw new Error("عارض الكتب غير جاهز. حدّث الصفحة وأعد المحاولة.");
          await window.openPdf({name:book.title,blob},1);
        }catch(e){say("تعذر فتح الكتاب: "+e.message,true);}
        finally{open.disabled=false;open.textContent="فتح الكتاب";}
      });
      card.append(title,meta,open);
      if(currentAdmin){
        const ocr=document.createElement("button");ocr.className="index-book";ocr.textContent="فهرسة OCR عربي";ocr.addEventListener("click",()=>repairSharedBookWithOcr(book,ocr));card.append(ocr);
        const remove=document.createElement("button");remove.className="delete-book";remove.textContent="حذف من المكتبة";
        remove.addEventListener("click",async()=>{
          if(!confirm("هل تريد حذف الكتاب وصفحاته من المكتبة المشتركة؟"))return;
          remove.disabled=true;
          const storage=await client.storage.from("shared-books").remove([book.storage_path]);
          if(storage.error){say("تعذر حذف ملف PDF: "+storage.error.message,true);remove.disabled=false;return;}
          const deleted=await client.from("book_catalog").delete().eq("id",book.id);
          if(deleted.error){say("حُذف الملف لكن تعذر حذف سجل الكتاب: "+deleted.error.message,true);remove.disabled=false;return;}
          say("تم حذف الكتاب.");loadSharedBooks();
        });
        card.append(remove);
      }
      list.append(card);
    }
  }
  async function refreshAdmin(session) {
    currentAdmin=false;
    if(!session){loginPanel.hidden=false;uploadPanel.hidden=true;await loadSharedBooks();return;}
    const {data,error}=await client.from("app_admins").select("user_id").eq("user_id",session.user.id).maybeSingle();
    if(error||!data){loginPanel.hidden=false;uploadPanel.hidden=true;say(error?"تعذر التحقق من صلاحية المدير.":"هذا الحساب ليس ضمن المديرين.",true);await loadSharedBooks();return;}
    currentAdmin=true;loginPanel.hidden=true;uploadPanel.hidden=false;
    $("adminWelcome").textContent="تم تسجيل الدخول كمدير: "+session.user.email;
    await loadSharedBooks();
  }
  if(!client){say("تعذر تحميل مكتبة Supabase. تحقق من اتصال الإنترنت.",true);return;}
  $("adminLoginForm")?.addEventListener("submit",async e=>{
    e.preventDefault();const button=e.submitter||$("adminLoginForm")?.querySelector('button[type="submit"]');if(button)button.disabled=true;say("جارٍ تسجيل الدخول...");
    try{
      const {data,error}=await client.auth.signInWithPassword({email:$("adminEmail").value.trim(),password:$("adminPassword").value});
      if(error)throw error;
      await refreshAdmin(data.session);
      if(currentAdmin)say("تم تسجيل دخول المدير بنجاح.");
    }catch(error){say("فشل تسجيل الدخول: "+(error?.message||"تحقق من الاتصال وحاول مجدداً."),true);}
    finally{$("adminPassword").value="";if(button)button.disabled=false;}
  });
  $("adminSignOut")?.addEventListener("click",async()=>{await client.auth.signOut();say("تم تسجيل الخروج.");});
  $("sharedBookUploadForm")?.addEventListener("submit",async e=>{
    e.preventDefault();if(!currentAdmin){say("يجب تسجيل الدخول بحساب المدير أولاً.",true);return;}
    const button=$("sharedBookUploadButton"),file=$("sharedBookFile").files[0];
    if(!file)return;
    if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf")){say("اختر ملف PDF فقط.",true);return;}
    if(file.size>50*1024*1024){say("حجم الملف أكبر من 50 ميغابايت.",true);return;}
    button.disabled=true;
    let storagePath=null,bookId=null;
    try{
      say("جارٍ قراءة صفحات الكتاب لاستخراج النص...");
      const extracted=await extractPages(file);
      const {data:{user}}=await client.auth.getUser();
      storagePath=user.id+"/"+crypto.randomUUID()+"-"+safeName(file.name);
      say("جارٍ رفع ملف PDF...");
      const uploaded=await client.storage.from("shared-books").upload(storagePath,file,{contentType:"application/pdf",upsert:false});
      if(uploaded.error)throw uploaded.error;
      const inserted=await client.from("book_catalog").insert({
        title:$("sharedBookTitle").value.trim(),subject:$("sharedBookSubject").value.trim(),
        grade:"الثالث الثانوي",track:$("sharedBookTrack").value,storage_path:storagePath,
        page_count:extracted.pageCount,is_published:false
      }).select("id").single();
      if(inserted.error)throw inserted.error;
      bookId=inserted.data.id;
      const batchSize=20;
      for(let i=0;i<extracted.pages.length;i+=batchSize){
        const batch=extracted.pages.slice(i,i+batchSize).map(p=>({...p,book_id:bookId}));
        const saved=await client.from("book_pages").insert(batch);
        if(saved.error)throw saved.error;
        say("تمت فهرسة "+Math.min(i+batch.length,extracted.pages.length)+" من "+extracted.pages.length+" صفحة نصية...");
      }
      const published=await client.from("book_catalog").update({is_published:true}).eq("id",bookId);
      if(published.error)throw published.error;
      say("تم رفع الكتاب وفهرسته ونشره للطلاب بنجاح.");
      $("sharedBookUploadForm").reset();await loadSharedBooks();
    }catch(error){
      if(bookId)await client.from("book_catalog").delete().eq("id",bookId);
      if(storagePath)await client.storage.from("shared-books").remove([storagePath]);
      say("لم يكتمل نشر الكتاب: "+(error.message||"خطأ غير معروف"),true);
    }finally{button.disabled=false;}
  });
  window.searchSharedBookPages=async function(question,track){
    if(!client)return [];
    const stop=new Set(["من","في","على","عن","الى","ما","ماذا","كيف","هو","هي","هل","ثم","او","هذا","هذه","ذلك","التي","الذي","مع","اشرح","اذكر","وضح","عرف","عدد","بين","علل","لماذا","متى","اين"]);
    const words=[...new Set(String(question||"").replace(/[\u064B-\u065F\u0670ـ]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[^\u0621-\u064Aa-z0-9\s]/g," ").split(/\s+/).filter(w=>w.length>2&&!stop.has(w)))].sort((a,b)=>b.length-a.length).slice(0,5);
    const collected=new Map();
    for(const word of words){
      const {data,error}=await client.rpc("search_published_book_pages",{search_query:word,result_limit:8,selected_track:track});
      if(error)continue;
      for(const row of data||[]){
        const key=row.book_id+":"+row.page_number;
        const existing=collected.get(key);
        if(!existing||String(row.page_text||"").length>existing.text.length)
          collected.set(key,{book:{name:row.book_title},page:row.page_number,text:row.page_text,shared:true,score:words.filter(w=>String(row.page_text||"").includes(w)).length*10});
      }
    }
    return [...collected.values()].sort((a,b)=>b.score-a.score).slice(0,6);
  };
  client.auth.getSession().then(({data})=>refreshAdmin(data.session));
  client.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>refreshAdmin(session),0);});
  loadSharedBooks();
})();