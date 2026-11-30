(() => {
  const form = document.querySelector("#recovery-form"), message = document.querySelector("#recovery-message"), button = document.querySelector("#recovery-button");
  form.addEventListener("submit", async event => {
    event.preventDefault(); message.hidden = true; const data = Object.fromEntries(new FormData(form));
    if (data.password !== data.confirm) { message.textContent = "As senhas não coincidem."; message.hidden = false; return; }
    button.disabled = true; button.textContent = "Redefinindo...";
    try { const response = await fetch("/api/admin/reset-password", { method: "POST", headers: { "Content-Type": "application/json", "x-reset-token": data.token }, body: JSON.stringify({ password: data.password }) }); const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.message || "Falha ao redefinir."); form.reset(); message.textContent = result.message; message.className = "success"; message.hidden = false; }
    catch (e) { message.textContent = e.message; message.hidden = false; } finally { button.disabled = false; button.textContent = "Redefinir senha"; }
  });
})();
