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
      modelVramMb = supportsF16 ? 944.62 : 1060.2;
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
        "، ويحتاج نحو " + Math.round(modelVramMb) + " ميغابايت من ذاكرة GPU. " +
        freeText + " نجاح الفحص لا يضمن أن ذاكرة الهاتف تكفي فعلياً.");
      loadButton.disabled = false;
    } catch (error) {
      show(error && error.message ? error.message : "تعذر فحص توافق الجهاز.");
    } finally {
      checkButton.disabled = false;
    }
  });

  async function importWebLLM() {
    const attempts = [
      "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm",
      "https://esm.run/@mlc-ai/web-llm@0.2.89"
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
      const available = webllm.prebuiltAppConfig &&
        Array.isArray(webllm.prebuiltAppConfig.model_list)
        ? webllm.prebuiltAppConfig.model_list.some(item => item.model_id === modelId)
        : true;
      if (!available) {
        throw new Error("إصدار محرك WebLLM لا يحتوي على النموذج المطلوب: " + modelId);
      }

      engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: updateProgress,
        logLevel: "WARN"
      });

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
      const offlineHint = !navigator.onLine
        ? " لا يوجد إنترنت، ولن يمكن تنزيل الملفات غير المحفوظة."
        : " تأكد من ثبات الإنترنت واترك الصفحة مفتوحة أثناء تنزيل النموذج.";
      show("لم يكتمل تشغيل الذكاء الاصطناعي: " + detail + offlineHint);
    } finally {
      loading = false;
      loadButton.disabled = !!engine;
      checkButton.disabled = false;
    }
  });

  window.localAIEngineReady = () => !!engine;
  window.askLocalAI = async (question, sources) => {
    if (!engine) throw new Error("النموذج المحلي غير جاهز.");
    const context = (sources || []).map((source, i) =>
      "[" + (i + 1) + "] الكتاب: " + source.book + "، الصفحة: " + source.page + "\n" + source.text
    ).join("\n\n");
    const response = await engine.chat.completions.create({
      messages: [
        {
          role: "system",
          content: "أنت مساعد تعليمي لطلاب الشهادة السودانية. أجب باللغة العربية الواضحة وبأسلوب معلم يشرح خطوة بخطوة. التزم حصراً بالمقاطع التي أرسلها المستخدم من كتب المنهج. لا تستخدم معلوماتك العامة لإكمال النقص ولا تخترع تواريخ أو أسماء أو أسباباً. إذا لم تكف المقاطع للإجابة فقل بوضوح: المعلومات الموجودة في الصفحات المسترجعة لا تكفي للإجابة بدقة. نظّم الشرح عند الحاجة إلى: الفكرة الأساسية، الشرح، نقاط للحفظ. اذكر أرقام المراجع بين أقواس مثل [1] بجانب المعلومات، ولا تدّع أن المصدر يقول شيئاً غير موجود فيه."
        },
        {
          role: "user",
          content: "سؤال الطالب: " + question + "\n\nمقاطع المنهج المتاحة:\n" + context + "\n\nأجب من المقاطع فقط، واذكر أرقام المراجع."
        }
      ],
      temperature: 0.2,
      top_p: 0.8,
      max_tokens: 480
    });
    const answer = response && response.choices && response.choices[0] &&
      response.choices[0].message && response.choices[0].message.content;
    if (!answer) throw new Error("لم يرجع النموذج إجابة.");
    return String(answer).trim();
  };
})();