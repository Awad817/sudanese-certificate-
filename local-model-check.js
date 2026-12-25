(() => {
  const button = document.getElementById("checkLocalAI");
  const output = document.getElementById("localAIStatus");
  if (!button || !output) return;
  function show(title, detail) {
    const card = document.createElement("article");
    card.className = "assistant-hit";
    const heading = document.createElement("strong");
    heading.textContent = title;
    const paragraph = document.createElement("p");
    paragraph.textContent = detail;
    card.append(heading, paragraph);
    output.replaceChildren(card);
  }
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "جارٍ فحص دعم المتصفح…";
    show("الفحص جارٍ", "نتحقق من توفر WebGPU. لن يتم تنزيل نموذج أو إرسال بيانات.");
    try {
      if (!window.isSecureContext) {
        show("يلزم اتصال آمن", "افتح التطبيق من رابط HTTPS أو من بيئة محلية آمنة، ثم أعد الفحص.");
        return;
      }
      if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== "function") {
        show("WebGPU غير متاح حالياً", "المتصفح الحالي لا يوفّر واجهة WebGPU. جرّب تحديث Google Chrome على الهاتف، ثم أعد الفحص. سيظل البحث المحلي في كتب PDF متاحاً.");
        return;
      }
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) {
        show("لم يتم العثور على معالج رسومي متوافق", "المتصفح يدعم واجهة WebGPU لكنه لم يتمكن من الحصول على GPU adapter. جرّب تحديث المتصفح والنظام، أو استخدم البحث المحلي في الكتب.");
        return;
      }
      const limits = adapter.limits || {};
      const storage = limits.maxStorageBufferBindingSize
        ? Math.round(limits.maxStorageBufferBindingSize / (1024 * 1024)) + " MB"
        : "غير محدد";
      show("WebGPU متاح مبدئياً", "تم العثور على معالج رسومي عبر المتصفح. الحد الأقصى المعلن لحجم مخزن GPU: " + storage + ". هذا لا يضمن تشغيل نموذج لغوي؛ نحتاج اختبار المحرك والنموذج فعلياً قبل تفعيل التنزيل.");
    } catch (error) {
      show("تعذر إكمال الفحص", "قد يكون المتصفح أو تعريف الرسوميات منع الوصول إلى WebGPU. حدّث Chrome وأعد المحاولة.");
    } finally {
      button.disabled = false;
      button.textContent = "إعادة فحص جاهزية الهاتف";
    }
  });
})();