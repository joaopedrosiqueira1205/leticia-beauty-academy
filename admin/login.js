(() => {
  const form = document.querySelector("#login-form");
  const error = document.querySelector("#login-error");
  const button = document.querySelector("#login-button");
  form.addEventListener("submit", async event => {
    event.preventDefault(); error.hidden = true; button.disabled = true; button.textContent = "Verificando...";
    const values = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(values) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Não foi possível entrar.");
      location.replace("/admin/painel");
    } catch (e) { error.textContent = e.message || "Falha de conexão. Tente novamente."; error.hidden = false; }
    finally { button.disabled = false; button.textContent = "Entrar no painel"; }
  });
})();
