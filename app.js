const trackButtons = document.querySelectorAll(".track");
trackButtons.forEach((button) => {
  button.addEventListener("click", () => {
    trackButtons.forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const selected = button.dataset.track;
    document.querySelector("#booksState h3").textContent = "مكتبة القسم " + selected;
  });
});

const status = document.getElementById("connectionStatus");
function updateConnection(){
  status.textContent = navigator.onLine ? "متصل بالإنترنت" : "وضع دون إنترنت";
}
window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);
updateConnection();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      status.textContent = "تعذر تفعيل التخزين المحلي";
    });
  });
}