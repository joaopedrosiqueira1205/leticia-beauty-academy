(() => {
  const form = document.querySelector("#setup-form"), message = document.querySelector("#setup-message"), button = document.querySelector("#setup-button");
  form.addEventListener("submit", async event => {
    event.preventDefault(); message.hidden = true;
    const data = Object.fromEntries(new FormData(form));
    if (data.password !== data.confirm) { message.textContent = "As senhas não coincidem."; message.hidden = false; return; }
    button.disabled = true; button.textContent = "Criando acesso...";
    try {
      const response = await fetch("/api/admin/setup", { method: "POST", headers: { "Content-Type": "application/json", "x-setup-token": data.token }, body: JSON.stringify({ username: "leticia", password: data.password }) });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.message || "Falha ao configurar.");
      form.reset(); message.textContent = result.message + " Agora remova o segredo de configuração no Cloudflare e entre pelo painel."; message.hidden = false; message.className = "success";
    } catch (e) { message.textContent = e.message; message.hidden = false; }
    finally { button.disabled = false; button.textContent = "Criar acesso"; }
  });
})();
