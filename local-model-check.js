(function () {
  const checkButton = document.getElementById("checkLocalAI");
  const loadButton = document.getElementById("loadLocalAI");
  const status = document.getElementById("localAIStatus");
  const progress = document.getElementById("modelProgress");
  if (!checkButton || !loadButton || !status || !progress) return;
  const MODEL_F16 = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
  const MODEL_F32 = "Qwen2.5-0.5B-Instruct-q4f32_1-MLC";
  let modelId = MODEL_F16;
  let modelVramMb = 944.62;
  let engine = null;
  let adapterReady = false;
  let adapter = null;
  let loading = false;
  loadButton.disabled = true;
  function show(message) { status.textContent = message; }
  function updateProgress(info) {
    if (typeof info.progress === "number") progress.value = Math.max(0, Math.min(1, info.progress));
    show(info.text || ("جارٍ تجهيز النموذج: " + Math.round((info.progress || 0) * 100) + "%"));
  }
  checkButton.addEventListener("click", async () => {
    checkButton.disabled = true;
    loadButton.disabled = true;
    show("جارٍ فحص WebGPU ومساحة التخزين…");
    try {
      if (!window.isSecureContext) throw new Error("افتح التطبيق من رابط HTTPS حتى تعمل ميزات التخزين والذكاء الاصطناعي.");
      if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== "function") throw new Error("متصفحك لا يدعم WebGPU حالياً. حدّث Chrome على الهاتف أو جرّب متصفحاً يدعم WebGPU.");
      adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error("لم يتمكن المتصفح من الوصول إلى معالج رسومي متوافق مع WebGPU.");
      const supportsF16 = adapter.features && adapter.features.has("shader-f16");
      modelId = supportsF16 ? MODEL_F16 : MODEL_F32;
      modelVramMb = supportsF16 ? 944.62 : 1060.2;
      adapterReady = true;
      const storage = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
      const free = storage && storage.quota && storage.usage != null ? Math.max(0, storage.quota - storage.usage) : null;
      const freeText = free == null ? "لم يستطع المتصفح تقدير المساحة المتاحة." : "المساحة المتاحة المقدّرة: " + (free / 1024 / 1024).toFixed(0) + " MB.";
      show("الفحص ناجح مبدئياً. دعم shader-f16: " + (supportsF16 ? "متاح" : "غير متاح") + ". النموذج المختار: " + modelId + " ويحتاج قرابة " + Math.round(modelVramMb) + " MB من ذاكرة GPU. " + freeText + " هذا لا يضمن الأداء؛ الرام الكلية ليست هي ذاكرة GPU.");
      loadButton.disabled = false;
    } catch (error) {
      adapterReady = false;
      show(error.message || "تعذر فحص الجهاز.");
    } finally {
      checkButton.disabled = false;
    }
  });
  loadButton.addEventListener("click", async () => {
    if (engine || loading) return;
    if (!adapterReady) { show("نفّذ فحص التوافق أولاً."); return; }
    loading = true;
    loadButton.disabled = true;
    checkButton.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    show(navigator.onLine ? "جارٍ تحميل محرك WebLLM والنموذج. أبقِ التطبيق مفتوحاً واتصل بإنترنت مستقر." : "نجرب فتح النسخة المخزنة محلياً. إذا لم تكن قد نزّلت النموذج سابقاً فستحتاج إلى الإنترنت.");
    try {
      const webllm = await import("https://esm.run/@mlc-ai/web-llm@0.2.89");
      engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: updateProgress,
        appConfig: { ...webllm.prebuiltAppConfig, cacheBackend: "cache" }
      });
      progress.value = 1;
      if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (_) {} }
      show("تم تجهيز النموذج المحلي. يمكنك الآن فصل الإنترنت وطرح الأسئلة من كتبك المفهرسة.");
      window.dispatchEvent(new CustomEvent("local-ai-ready"));
    } catch (error) {
      engine = null;
      const detail = error && (error.message || error.toString) ? String(error.message || error) : "سبب غير معروف";
      const message = !navigator.onLine
        ? "لم نجد نسخة جاهزة ومخزنة من المحرك أو النموذج. اتصل بالإنترنت مرة واحدة لتنزيلهما ثم أعد المحاولة. التفاصيل: " + detail
        : "فشل تشغيل النموذج المحلي. السبب الذي أرجعه المتصفح: " + detail + ". البحث داخل الكتب يظل متاحاً.";
      show(message);
    } finally {
      loading = false;
      loadButton.disabled = !!engine;
      checkButton.disabled = false;
    }
  });
  window.localAIEngineReady = () => !!engine;
  window.askLocalAI = async (question, sources) => {
    if (!engine) throw new Error("النموذج المحلي غير جاهز");
    const context = sources.map((source, i) =>
      "[" + (i + 1) + "] الكتاب: " + source.book + "، الصفحة: " + source.page + "\n" + source.text
    ).join("\n\n");
    const response = await engine.chat.completions.create({
      messages: [
        { role: "system", content: "أنت مساعد تعليمي لطلاب الشهادة السودانية. أجب باللغة العربية الواضحة وبأسلوب معلم يشرح خطوة بخطوة. التزم حصراً بالمقاطع التي أرسلها المستخدم من كتب المنهج. لا تستخدم معلوماتك العامة لإكمال النقص ولا تخترع تواريخ أو أسماء أو أسباباً. إذا لم تكف المقاطع للإجابة فقل بوضوح: المعلومات الموجودة في الصفحات المسترجعة لا تكفي للإجابة بدقة. نظّم الشرح عند الحاجة إلى: الفكرة الأساسية، الشرح، نقاط للحفظ. اذكر أرقام المراجع بين أقواس مثل [1] بجانب المعلومات، ولا تدّع أن المصدر يقول شيئاً غير موجود فيه." },
        { role: "user", content: "سؤال الطالب: " + question + "\n\nمقاطع المنهج المتاحة:\n" + context + "\n\nأجب من المقاطع فقط، واذكر أرقام المراجع." }
      ],
      temperature: 0.2,
      top_p: 0.8,
      max_tokens: 480
    });
    const answer = response.choices && response.choices[0] && response.choices[0].message && response.choices[0].message.content;
    if (!answer) throw new Error("لم يرجع النموذج إجابة");
    return answer.trim();
  };
})();