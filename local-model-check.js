(function () {
  const checkButton = document.getElementById("checkLocalAI");
  const loadButton = document.getElementById("loadLocalAI");
  const status = document.getElementById("localAIStatus");
  const progress = document.getElementById("modelProgress");
  if (!checkButton || !loadButton || !status || !progress) return;

  const MODEL_F16 = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
  const MODEL_F32 = "Qwen2.5-1.5B-Instruct-q4f32_1-MLC";
  let modelId = MODEL_F16;
  let modelVramMb = 1629.75;
  let engine = null;
  let adapterReady = false;
  let loading = false;
  let adapter = null;

  loadButton.disabled = true;
  function show(message) { status.textContent = message; }

  function updateProgress(info) {
    const value = Number(info && info.progress);
    if (Number.isFinite(value) && value >= 0) {
      progress.value = Math.max(0, Math.min(1, value));
    }
    const label = info && info.text ? String(info.text) : "جارٍ تنزيل وتجهيز ملفات النموذج…";
    const percent = Number.isFinite(value) && value >= 0 ? " (" + Math.round(value * 100) + "%)" : "";
    show(label + percent + " — لا تغلق الصفحة أثناء التحميل.");
  }

  checkButton.addEventListener("click", async () => {
    checkButton.disabled = true;
    loadButton.disabled = true;
    adapterReady = false;
    show("جارٍ فحص HTTPS وWebGPU وإمكانية الوصول إلى المعالج الرسومي…");
    try {
      if (!window.isSecureContext) {
        throw new Error("يجب فتح التطبيق من رابط HTTPS.");
      }
      if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== "function") {
        throw new Error("هذا المتصفح لا يوفّر WebGPU. افتح رابط التطبيق في Google Chrome المحدّث، وليس داخل متصفح ChatGPT.");
      }
      adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) {
        throw new Error("المتصفح لم يجد معالجاً رسومياً متوافقاً مع WebGPU. قد لا يدعم الجهاز أو إعدادات المتصفح تشغيل النموذج المحلي.");
      }
      const features = adapter.features;
      const supportsF16 = !!(features && features.has("shader-f16"));
      modelId = supportsF16 ? MODEL_F16 : MODEL_F32;
      modelVramMb = supportsF16 ? 1629.75 : 1888.97;
      const storage = navigator.storage && navigator.storage.estimate
        ? await navigator.storage.estimate().catch(() => null)
        : null;
      const free = storage && Number.isFinite(storage.quota) && Number.isFinite(storage.usage)
        ? Math.max(0, storage.quota - storage.usage)
        : null;
      const freeText = free == null
        ? "تعذر تقدير مساحة التخزين."
        : "المساحة المتاحة تقريباً " + Math.round(free / 1048576) + " ميغابايت.";
      adapterReady = true;
      show("الفحص الأساسي ناجح. النموذج المناسب: " + modelId +
        "، ويحتاج نحو " + Math.round(modelVramMb) + " ميغابايت من ذاكرة GPU. النموذج أقوى من النسخة السابقة لكنه أكبر حجماً. " +
        freeText + " نجاح الفحص لا يضمن أن ذاكرة الهاتف تكفي فعلياً.");
      loadButton.disabled = false;
    } catch (error) {
      show(error && error.message ? error.message : "تعذر فحص توافق الجهاز.");
    } finally {
      checkButton.disabled = false;
    }
  });

  async function importWebLLM() {
    // استخدم esm.run أولاً لأنه مسار CDN الموثق في أمثلة WebLLM،
    // مع إبقاء jsDelivr كخيار احتياطي.
    const attempts = [
      "https://esm.run/@mlc-ai/web-llm@0.2.89",
      "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm"
    ];
    const errors = [];
    for (const url of attempts) {
      try {
        const module = await import(url);
        if (!module || typeof module.CreateMLCEngine !== "function") {
          throw new Error("ملف المحرك لا يحتوي على CreateMLCEngine.");
        }
        return module;
      } catch (error) {
        errors.push(url + ": " + (error && error.message ? error.message : String(error)));
      }
    }
    throw new Error("تعذر تحميل مكتبة الذكاء الاصطناعي من المصدرين. " + errors.join(" | "));
  }

  loadButton.addEventListener("click", async () => {
    if (engine || loading) return;
    if (!adapterReady || !adapter) {
      show("اضغط «فحص توافق الهاتف» أولاً.");
      return;
    }
    loading = true;
    loadButton.disabled = true;
    checkButton.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    show(navigator.onLine
      ? "جارٍ تحميل محرك الذكاء الاصطناعي. بعد ذلك يبدأ تنزيل النموذج، وقد يستغرق وقتاً في أول مرة."
      : "لا يوجد اتصال بالإنترنت. ستنجح المحاولة فقط إذا كانت ملفات المحرك والنموذج محفوظة مسبقاً على هذا المتصفح.");

    try {
      const webllm = await importWebLLM();
      const modelList = webllm.prebuiltAppConfig && webllm.prebuiltAppConfig.model_list;
      if (!Array.isArray(modelList)) {
        throw new Error("ملف WebLLM الذي تم تحميله لا يحتوي على قائمة النماذج (prebuiltAppConfig.model_list).");
      }
      const modelRecord = modelList.find(item => item && item.model_id === modelId);
      if (!modelRecord) {
        throw new Error("النموذج غير موجود في قائمة WebLLM المحمّلة: " + modelId);
      }

      const engineOptions = {
        initProgressCallback: updateProgress,
        logLevel: "WARN",
        // مرّر قائمة النماذج صراحةً حتى لا يعتمد المحرك على إعداد داخلي غير مهيأ.
        appConfig: { ...webllm.prebuiltAppConfig, cacheBackend: "cache" }
      };

      // ابدأ بـ Cache API الافتراضي والأكثر اختباراً في WebLLM،
      // ثم جرّب IndexedDB فقط إذا تعذر التحميل بالطريقة الأولى.
      let firstError = null;
      try {
        engine = await webllm.CreateMLCEngine(modelId, engineOptions);
      } catch (error) {
        firstError = error;
        engine = null;
        show("تعذّر التحميل عبر التخزين الافتراضي؛ أجرب IndexedDB كبديل…");
        try {
          const indexedDbConfig = { ...webllm.prebuiltAppConfig, cacheBackend: "indexeddb" };
          engine = await webllm.CreateMLCEngine(modelId, {
            ...engineOptions,
            appConfig: indexedDbConfig
          });
        } catch (fallbackError) {
          const firstMessage = firstError && firstError.message ? firstError.message : String(firstError);
          const fallbackMessage = fallbackError && fallbackError.message ? fallbackError.message : String(fallbackError);
          throw new Error("فشل التحميل بطريقتي التخزين. Cache API: " + firstMessage + " | IndexedDB: " + fallbackMessage);
        }
      }

      if (!engine || !engine.chat || !engine.chat.completions) {
        engine = null;
        throw new Error("تم تحميل المكتبة لكن واجهة المحادثة لم تجهز بصورة صحيحة.");
      }

      progress.value = 1;
      if (navigator.storage && navigator.storage.persist) {
        try { await navigator.storage.persist(); } catch (_) {}
      }
      show("تم تشغيل الذكاء الاصطناعي المحلي بنجاح. يمكنك الآن طرح الأسئلة من صفحات الكتب المفهرسة.");
      window.dispatchEvent(new CustomEvent("local-ai-ready"));
    } catch (error) {
      engine = null;
      progress.value = 0;
      const detail = error && error.message ? error.message : String(error || "سبب غير معروف");
      const stack = error && error.stack ? String(error.stack).split("\\n").slice(0, 5).join(" ← ") : "";
      const offlineHint = !navigator.onLine
        ? " لا يوجد إنترنت، ولن يمكن تنزيل الملفات غير المحفوظة."
        : " تأكد من ثبات الإنترنت واترك الصفحة مفتوحة أثناء تنزيل النموذج.";
      show("لم يكتمل تشغيل الذكاء الاصطناعي: " + detail +
        (stack ? " | تفاصيل التشخيص: " + stack : "") + offlineHint);
    } finally {
      loading = false;
      loadButton.disabled = !!engine;
      checkButton.disabled = false;
    }
  });

  window.localAIEngineReady = () => !!engine;
  window.askLocalAI = async (question, sources, history) => {
    if (!engine) throw new Error("النموذج المحلي غير جاهز.");
    const context = (sources || []).map((source, i) =>
      "[" + (i + 1) + "] الكتاب: " + source.book + "، الصفحة: " + source.page + "\n" + source.text
    ).join("\n\n");
    const systemPrompt = "أنت مساعد ذكي عربي يعمل محلياً دون اتصال. تحدث بصورة طبيعية ومباشرة، وافهم اللهجة السودانية والعربية الفصحى، واسأل للتوضيح إذا كان السؤال غامضاً. اشرح المفاهيم خطوة بخطوة عند الطلب، وحل المسائل مع إظهار الخطوات، وقدّم أمثلة عملية. استخدم سياق المحادثة السابقة للحفاظ على ترابط الحوار. إذا أُرفقت مقاطع من كتب المنهج، فاجعلها المرجع الأول في الأسئلة الدراسية، ولا تنسب إليها معلومة غير موجودة فيها؛ اذكر اسم الكتاب ورقم الصفحة عندما تتوفر. إذا لم توجد مقاطع مناسبة وكان السؤال عاماً، أجب من معرفتك العامة بقدر استطاعتك، وصرّح بعدم التأكد عند الحاجة ولا تخترع حقائق أو مراجع. لا تقل إنك متصل بالإنترنت ولا تدّع الوصول إلى معلومات حديثة. أجب بالعربية ما لم يطلب المستخدم لغة أخرى.";
    const messages = [{ role: "system", content: systemPrompt }];
    (Array.isArray(history) ? history.slice(-8) : []).forEach(item => {
      if (item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string") messages.push({ role: item.role, content: item.content.slice(0, 1800) });
    });
    messages.push({
        {
          role: "user",
          content: "سؤال المستخدم: " + question + (context ? "\n\nمقاطع من كتب المنهج للاستفادة منها عند صلتها بالسؤال:\n" + context : "\n\nلا توجد مقاطع كتب مرفقة لهذا السؤال.")
        });
    const response = await engine.chat.completions.create({
      messages,
      temperature: 0.2,
      top_p: 0.8,
      max_tokens: 512
    });
    const answer = response && response.choices && response.choices[0] &&
      response.choices[0].message && response.choices[0].message.content;
    if (!answer) throw new Error("لم يرجع النموذج إجابة.");
    return String(answer).trim();
  };
})();