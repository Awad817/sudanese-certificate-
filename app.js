const trackButtons=document.querySelectorAll(".track");
let selectedTrack="علمي";
trackButtons.forEach(button=>button.addEventListener("click",()=>{trackButtons.forEach(x=>x.classList.remove("active"));button.classList.add("active");selectedTrack=button.dataset.track;renderBooks();clearSearch();}));
const status=document.getElementById("connectionStatus");
function updateConnection(){status.textContent=navigator.onLine?"متصل بالإنترنت":"وضع دون إنترنت";}
window.addEventListener("online",updateConnection);window.addEventListener("offline",updateConnection);updateConnection();
if(window.pdfjsLib){pdfjsLib.GlobalWorkerOptions.workerSrc="./vendor/pdfjs/pdf.worker.min.js";}
const DB_NAME="sudanese-certificate-books",STORE="books";
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id",autoIncrement:true});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function saveBook(book){const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).add(book);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
async function getBooks(){const db=await openDB();return new Promise((resolve,reject)=>{const req=db.transaction(STORE).objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function updateBook(book){const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(book);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
async function deleteBook(id){const db=await openDB();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
const list=document.getElementById("booksList"),upload=document.getElementById("bookUpload");
const viewer=document.getElementById("pdfViewer"),viewerTitle=document.getElementById("viewerTitle"),pdfCanvas=document.getElementById("pdfCanvas"),pdfPageLabel=document.getElementById("pdfPageLabel"),pdfViewerStatus=document.getElementById("pdfViewerStatus"),pdfPageInput=document.getElementById("pdfPageInput"),pdfPageWrap=document.getElementById("pdfPageWrap");
let activePdfDocument=null,currentPdfPage=1,pdfPreviousScrollY=0,activePdfBookId=null;
function closePdf(){const wasOpen=!viewer.hidden;viewer.hidden=true;if(activePdfDocument){activePdfDocument.destroy().catch(()=>{});activePdfDocument=null;}activePdfBookId=null;const context=pdfCanvas.getContext("2d");if(context)context.clearRect(0,0,pdfCanvas.width,pdfCanvas.height);pdfCanvas.width=1;pdfCanvas.height=1;if(wasOpen){document.body.style.overflow="";window.scrollTo({top:pdfPreviousScrollY,behavior:"auto"});}}
document.getElementById("closeViewer").addEventListener("click",closePdf);
async function renderPdfPage(){if(!activePdfDocument)return;const page=await activePdfDocument.getPage(currentPdfPage);const base=page.getViewport({scale:1});const availableWidth=Math.max(260,(pdfPageWrap.clientWidth||viewer.clientWidth||window.innerWidth)-16);const fitScale=availableWidth/base.width;const renderScale=Math.min(3.2,Math.max(.75,fitScale*2));const viewport=page.getViewport({scale:renderScale});const dpr=Math.min(2.5,Math.max(1,window.devicePixelRatio||1));pdfCanvas.width=Math.ceil(viewport.width*dpr);pdfCanvas.height=Math.ceil(viewport.height*dpr);pdfCanvas.style.width="100%";pdfCanvas.style.maxWidth="100%";pdfCanvas.style.height="auto";const context=pdfCanvas.getContext("2d",{alpha:false});if(!context)throw new Error("تعذر تجهيز صفحة الكتاب");context.imageSmoothingEnabled=true;await page.render({canvasContext:context,viewport,transform:dpr===1?null:[dpr,0,0,dpr,0,0],intent:"display"}).promise;pdfPageLabel.textContent="من "+activePdfDocument.numPages;pdfPageInput.max=String(activePdfDocument.numPages);pdfPageInput.value=String(currentPdfPage);pdfViewerStatus.textContent="";}
async function goToPdfPage(value){if(!activePdfDocument)return;const target=Math.max(1,Math.min(activePdfDocument.numPages,Math.floor(Number(value)||1)));currentPdfPage=target;try{await renderPdfPage();}catch(e){pdfViewerStatus.textContent="تعذر عرض الصفحة: "+(e.message||"خطأ");}}
pdfPageInput.addEventListener("change",()=>goToPdfPage(pdfPageInput.value));
pdfPageInput.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();goToPdfPage(pdfPageInput.value);pdfPageInput.blur();}});
let pdfSwipeStartX=0,pdfSwipeStartY=0,pdfSwipePointerId=null,pdfSwipeLocked=false;
pdfPageWrap.addEventListener("pointerdown",event=>{if(event.pointerType==="mouse"||!activePdfDocument)return;pdfSwipeStartX=event.clientX;pdfSwipeStartY=event.clientY;pdfSwipePointerId=event.pointerId;pdfSwipeLocked=true;});
pdfPageWrap.addEventListener("pointerup",event=>{if(!pdfSwipeLocked||event.pointerId!==pdfSwipePointerId)return;pdfSwipeLocked=false;const dx=event.clientX-pdfSwipeStartX,dy=event.clientY-pdfSwipeStartY;if(Math.abs(dx)<40||Math.abs(dx)<Math.abs(dy)*1.15)return;goToPdfPage(currentPdfPage+(dx<0?1:-1));});
pdfPageWrap.addEventListener("pointercancel",()=>{pdfSwipeLocked=false;});
pdfPageWrap.addEventListener("click",event=>{if(event.detail===2)event.preventDefault();});
async function openPdf(book,page=1){closePdf();pdfPreviousScrollY=window.scrollY;activePdfBookId=book?.id??null;viewer.hidden=false;document.body.style.overflow="hidden";viewerTitle.textContent=book?.name||"عرض الكتاب";pdfViewerStatus.textContent="جارٍ تحميل صفحات الكتاب...";try{if(!window.pdfjsLib)throw new Error("مكتبة PDF غير متاحة");if(!book?.blob)throw new Error("ملف الكتاب غير موجود");const data=await book.blob.arrayBuffer();activePdfDocument=await pdfjsLib.getDocument({data}).promise;currentPdfPage=Math.max(1,Math.min(Number(page)||1,activePdfDocument.numPages||1));await renderPdfPage();}catch(error){pdfViewerStatus.textContent="تعذر عرض الكتاب: "+(error.message||"خطأ غير معروف");throw error;}}
window.openPdf=openPdf;
async function extractPdfText(book,onProgress){if(!window.pdfjsLib)throw new Error("مكتبة قراءة PDF غير متاحة");const data=await book.blob.arrayBuffer();const pdf=await pdfjsLib.getDocument({data}).promise;const pages=[];let totalChars=0;for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n);const content=await page.getTextContent();const text=content.items.map(x=>x.str).join(" ").replace(/\s+/g," ").trim();pages.push(text);totalChars+=text.length;if(onProgress)onProgress(n,pdf.numPages);}return {pages,totalChars,pageCount:pdf.numPages};}
upload.addEventListener("change",async()=>{const files=[...upload.files];for(const file of files){if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf")){alert("الملف "+file.name+" ليس ملف PDF.");continue;}try{await saveBook({name:file.name,track:selectedTrack,type:"application/pdf",size:file.size,blob:file,addedAt:Date.now(),indexed:false});}catch(e){alert("تعذر حفظ الكتاب. قد تكون مساحة التخزين غير كافية.");break;}}upload.value="";renderBooks();});
async function indexBook(id,button){button.disabled=true;button.textContent="جارٍ استخراج النص...";try{const book=(await getBooks()).find(b=>b.id===id);const result=await extractPdfText(book,(n,total)=>{button.textContent="استخراج "+n+"/"+total;});if(Array.isArray(book.pagesText)){result.pages=result.pages.map((text,i)=>hasUsableArabicText(text)?text:(book.pagesText[i]||text));}book.pagesText=result.pages;book.pageCount=result.pageCount;book.indexed=true;book.indexedAt=Date.now();await updateBook(book);button.textContent=result.totalChars>0?"تم استخراج النص":"لا يوجد نص قابل للاستخراج";if(!result.totalChars)alert("لم يُستخرج نص من هذا الملف. جرّب فهرسة OCR العربية.");renderBooks();}catch(e){button.disabled=false;button.textContent="إعادة المحاولة";alert("تعذر استخراج النص: "+(e.message||"خطأ غير معروف"));}}
let tesseractPromise=null;
function hasUsableArabicText(value){const text=String(value||"").trim();if(text.length<30)return false;const letters=(text.match(/[\u0621-\u064A]/g)||[]).length;const other=(text.match(/[A-Za-z0-9]/g)||[]).length;return letters>=25&&letters/(letters+other+1)>=0.2;}
function loadTesseract(){if(window.Tesseract)return Promise.resolve(window.Tesseract);if(tesseractPromise)return tesseractPromise;tesseractPromise=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error("لم يتم تحميل محرك OCR"));script.onerror=()=>reject(new Error("تعذر تحميل محرك OCR. تحقق من اتصال الإنترنت."));document.head.append(script);});return tesseractPromise;}
async function ocrBook(id,button){
  button.disabled=true;
  const oldText=button.textContent;
  let worker=null,book=null,pdf=null;
  try{
    book=(await getBooks()).find(b=>b.id===id);
    if(!book)throw new Error("الكتاب غير موجود");
    if(!window.pdfjsLib)throw new Error("مكتبة PDF غير متاحة");
    button.textContent="تحميل محرك OCR العربي...";
    const Tesseract=await loadTesseract();
    worker=await Tesseract.createWorker("ara",1,{
      logger:info=>{
        if(info.status==="recognizing text")
          button.textContent="تحليل الصفحة... "+Math.round((info.progress||0)*100)+"%";
      },
      workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js",
      corePath:"https://cdn.jsdelivr.net/npm/tesseract.js-core@5/tesseract-core-simd-lstm.wasm.js",
      langPath:"https://tessdata.projectnaptha.com/4.0.0"
    });
    const data=await book.blob.arrayBuffer();
    pdf=await pdfjsLib.getDocument({data}).promise;
    const pages=Array.isArray(book.pagesText)?book.pagesText.slice():[];
    const processed=new Set(Array.isArray(book.ocrProcessedPages)?book.ocrProcessedPages:[]);
    book.pageCount=pdf.numPages;
    book.ocrInProgress=true;
    await updateBook(book);
    for(let n=1;n<=pdf.numPages;n++){
      if(processed.has(n)||hasUsableArabicText(pages[n-1])){
        button.textContent="تجاوز الصفحة "+n+" من "+pdf.numPages;
        continue;
      }
      button.textContent="OCR الصفحة "+n+" من "+pdf.numPages;
      let page=null,canvas=null;
      try{
        page=await pdf.getPage(n);
        // Lower render scale to reduce memory pressure on Android phones.
        const viewport=page.getViewport({scale:1.25});
        canvas=document.createElement("canvas");
        canvas.width=Math.ceil(viewport.width);
        canvas.height=Math.ceil(viewport.height);
        const context=canvas.getContext("2d");
        if(!context)throw new Error("تعذر تجهيز صورة الصفحة");
        await page.render({canvasContext:context,viewport}).promise;
        const result=await worker.recognize(canvas);
        pages[n-1]=String(result.data.text||"").replace(/\s+/g," ").trim();
        if(pages[n-1])processed.add(n);
        book.ocrProcessedPages=[...processed].sort((a,b)=>a-b);
        book.pagesText=pages;
        book.indexed=pages.some(x=>String(x||"").trim().length>0);
        await updateBook(book);
      }finally{
        if(canvas){canvas.width=1;canvas.height=1;canvas=null;}
        if(page&&page.cleanup)page.cleanup();
      }
    }
    book.pagesText=pages;
    book.ocrProcessedPages=[...processed].sort((a,b)=>a-b);
    book.indexed=pages.some(x=>String(x||"").trim().length>0);
    book.ocrIndexed=true;
    book.ocrInProgress=false;
    book.indexedAt=Date.now();
    await updateBook(book);
    alert("اكتملت فهرسة OCR العربية للكتاب. يمكنك الآن البحث وطرح الأسئلة.");
    renderBooks();
  }catch(e){
    if(book){
      book.pagesText=Array.isArray(book.pagesText)?book.pagesText:[];
      book.indexed=book.pagesText.some(x=>String(x||"").trim().length>0);
      book.ocrInProgress=false;
      try{await updateBook(book);}catch(_){}
    }
    const detail=e?.message||(typeof e==="string"?e:JSON.stringify(e))||String(e);
    alert("تعذرت فهرسة OCR: "+detail+". احتفظ التطبيق بالصفحات التي تمت معالجتها؛ اضغط فهرسة OCR مرة أخرى للمتابعة.");
    button.disabled=false;
    button.textContent=oldText;
    renderBooks();
  }finally{
    if(pdf)try{await pdf.destroy();}catch(_){}
    if(worker)try{await worker.terminate();}catch(_){}
    if(!button.disabled)button.textContent=oldText;
  }
}
async function renderBooks(){try{const books=(await getBooks()).filter(b=>b.track===selectedTrack);if(!books.length){list.innerHTML='<div class="empty-state"><div class="book-icon">▤</div><h3>لا توجد كتب في القسم '+selectedTrack+'</h3><p>اضغط على «إضافة كتاب PDF» لإضافة كتبك.</p></div>';return;}list.innerHTML="";books.forEach(book=>{const card=document.createElement("article");card.className="book-card";const title=document.createElement("h3");title.textContent=book.name;const meta=document.createElement("p");meta.textContent=(book.size/1024/1024).toFixed(1)+" ميغابايت · "+(book.ocrInProgress?"فهرسة OCR غير مكتملة — يمكن المتابعة":book.ocrIndexed?"تمت فهرسة OCR العربي":book.indexed?(book.pagesText?.join("").trim()?"تم فهرسة النص":"لا يوجد نص قابل للاستخراج"):"لم تتم فهرسة النص")+(book.pageCount?" · "+book.pageCount+" صفحة":"");const open=document.createElement("button");open.className="open-book";open.textContent="فتح الكتاب";open.addEventListener("click",()=>openPdf(book));const index=document.createElement("button");index.className="index-book";index.textContent=book.indexed?"إعادة فهرسة":"استخراج النص";index.addEventListener("click",()=>indexBook(book.id,index));const ocr=document.createElement("button");ocr.className="index-book";ocr.textContent=book.ocrIndexed?"إعادة OCR عربي":"فهرسة OCR عربي";ocr.addEventListener("click",()=>ocrBook(book.id,ocr));const remove=document.createElement("button");remove.className="delete-book";remove.textContent="حذف";remove.addEventListener("click",async()=>{if(confirm("هل تريد حذف هذا الكتاب من الجهاز؟")){if(activePdfBookId===book.id)closePdf();await deleteBook(book.id);renderBooks();}});card.append(title,meta,open,index,ocr,remove);list.append(card);});}catch(e){list.innerHTML='<p class="muted">تعذر تحميل المكتبة على هذا المتصفح.</p>';}}
const searchInput=document.getElementById("bookSearch"),searchResults=document.getElementById("searchResults");
function clearSearch(){searchResults.innerHTML="";}
function normalizeArabicSearch(value){return String(value||"").toLowerCase().replace(/[\u064B-\u065F\u0670ـ]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ى/g,"ي").replace(/[ؤ]/g,"و").replace(/[ئ]/g,"ي").replace(/ة/g,"ه").replace(/[^\u0621-\u064Aa-z0-9\s]/g," ").replace(/\s+/g," ").trim();}
function searchExcerpt(text,query){const clean=String(text||"").replace(/\s+/g," ").trim();if(clean.length<=220)return clean;const words=normalizeArabicSearch(query).split(" ").filter(Boolean);const normalized=normalizeArabicSearch(clean);let pos=-1;for(const word of words){const found=normalized.indexOf(word);if(found>=0&&(pos<0||found<pos))pos=found;}const start=Math.max(0,(pos<0?0:pos)-65);return (start?"…":"")+clean.slice(start,start+220)+(start+220<clean.length?"…":"");}
document.getElementById("searchButton").addEventListener("click",searchBooks);
searchInput.addEventListener("keydown",e=>{if(e.key==="Enter")searchBooks();});
async function searchBooks(){const query=searchInput.value.trim();clearSearch();if(query.length<2){searchResults.textContent="اكتب حرفين على الأقل للبحث.";return;}try{const normalizedQuery=normalizeArabicSearch(query);const queryTerms=normalizedQuery.split(" ").filter(Boolean);const books=(await getBooks()).filter(b=>b.track===selectedTrack&&Array.isArray(b.pagesText));const matches=[];for(const book of books){book.pagesText.forEach((text,index)=>{if(!text)return;const normalizedText=normalizeArabicSearch(text);const matched=queryTerms.filter(term=>normalizedText.includes(term));if(matched.length===queryTerms.length){matches.push({book,index,text,score:matched.length*10+(normalizedText.includes(normalizedQuery)?20:0)});}});}matches.sort((a,b)=>b.score-a.score);if(!matches.length){searchResults.textContent=books.length?"لم نجد العبارة أو جميع كلماتها في النصوص المفهرسة. جرّب كلمات أقل.":"لا توجد كتب مفهرسة في هذا القسم بعد.";return;}for(const match of matches.slice(0,50)){const item=document.createElement("button");item.className="search-result";const name=document.createElement("strong");name.textContent=match.book.name+" — الصفحة "+(match.index+1);const snippet=document.createElement("span");snippet.textContent=searchExcerpt(match.text,query);item.append(name,snippet);item.addEventListener("click",()=>openPdf(match.book,match.index+1));searchResults.append(item);}if(matches.length>50){const note=document.createElement("p");note.className="small-note";note.textContent="تم عرض أول 50 نتيجة من أصل "+matches.length+" نتيجة.";searchResults.append(note);}}catch(error){searchResults.textContent="تعذر البحث في الكتب المحفوظة. أعد المحاولة.";} }
renderBooks();
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{status.textContent="تعذر تفعيل التخزين المحلي";}));