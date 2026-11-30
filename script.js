document.addEventListener("DOMContentLoaded", () => {
  // Detecta automaticamente o espaço disponível e atualiza o modo da interface.
  const deviceQuery = window.matchMedia("(max-width: 680px)");
  const updateDeviceMode = () => {
    const mode = deviceQuery.matches ? "mobile" : "desktop";
    document.documentElement.dataset.device = mode;
    document.body.dataset.device = mode;
  };
  updateDeviceMode();
  if (deviceQuery.addEventListener) deviceQuery.addEventListener("change", updateDeviceMode);
  else deviceQuery.addListener(updateDeviceMode);

  document.getElementById("year").textContent = new Date().getFullYear();

  // Menu mobile
  const menuButton = document.querySelector(".menu-toggle");
  const nav = document.querySelector(".main-nav");
  menuButton.addEventListener("click", () => {
    const opened = nav.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(opened));
    menuButton.setAttribute("aria-label", opened ? "Fechar menu" : "Abrir menu");
  });
  nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
    nav.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
  }));

  // Fallback elegante para imagens ausentes
  document.querySelectorAll("img").forEach(img => {
    const applyFallback = () => {
      img.classList.add("image-missing");
      const holder = img.parentElement;
      if (holder) holder.dataset.placeholder = img.dataset.fallback || "Adicione sua imagem em assets/";
      img.alt = img.dataset.fallback || "Imagem ainda não adicionada";
    };
    img.addEventListener("error", applyFallback);
    if (img.complete && img.naturalWidth === 0) applyFallback();
  });

  // Cada especialidade troca sua foto a cada 2 segundos.
  document.querySelectorAll(".showcase-card").forEach(card => {
    const image = card.querySelector("img");
    const photos = (image.dataset.images || "").split(",").filter(Boolean);
    if (photos.length < 2) return;
    let current = 0;
    window.setInterval(() => {
      current = (current + 1) % photos.length;
      const nextSrc = `assets/${photos[current]}`;
      const preload = new Image();
      preload.onload = () => {
        image.classList.add("is-changing");
        window.setTimeout(() => {
          image.src = nextSrc;
          image.classList.remove("is-changing");
        }, 220);
      };
      preload.onerror = () => {};
      preload.src = nextSrc;
    }, 2000);
  });
});


// Envio do formulário de agendamento para a API segura na Cloudflare
(() => {
  const form = document.querySelector("#booking-form");
  if (!form) return;
  const feedback = document.querySelector("#booking-feedback");
  const dateInput = document.querySelector("#booking-date");
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  dateInput.min = localToday;
  const procedureSelect = document.querySelector("#booking-procedure");
  fetch("/api/procedimentos", { credentials: "same-origin" })
    .then(response => response.ok ? response.json() : Promise.reject())
    .then(result => {
      if (!result.success || !Array.isArray(result.data) || !result.data.length) return;
      const selected = procedureSelect.value;
      procedureSelect.replaceChildren(new Option("Selecione um procedimento", ""));
      result.data.forEach(item => procedureSelect.add(new Option(item.nome_procedimento, String(item.id))));
      if (result.data.some(item => String(item.id) === selected)) procedureSelect.value = selected;
    })
    .catch(() => { /* mantém as opções estáticas como contingência */ });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    feedback.className = "booking-feedback";

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "Enviando solicitação...";
    try {
      const payload = Object.fromEntries(new FormData(form).entries());
      const response = await fetch("/api/agendamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.message || "Não foi possível enviar. Tente novamente.");
      feedback.textContent = result.message || "Solicitação enviada! A equipe entrará em contato para confirmar.";
      feedback.classList.add("success");
      form.reset();
      dateInput.min = localToday;
    } catch (error) {
      feedback.textContent = error.message || "Erro ao enviar. Tente novamente ou fale pelo WhatsApp.";
      feedback.classList.add("error");
    } finally {
      button.disabled = false;
      button.innerHTML = 'Solicitar agendamento <span>↗</span>';
    }
  });
})();
