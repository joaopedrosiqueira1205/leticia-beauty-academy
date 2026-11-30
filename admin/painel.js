(() => {
  const $ = selector => document.querySelector(selector);
  const tbody = $("#appointments"), error = $("#panel-error"), success = $("#panel-success");
  const safe = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const dateTime = value => { const d = new Date(value); if (Number.isNaN(d.getTime())) return { date: "—", time: "—" }; return { date: new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(d), time: new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(d) }; };
  async function request(url, options = {}) {
    const response = await fetch(url, { credentials: "same-origin", ...options });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) { location.replace("/admin/"); throw new Error("Sua sessão expirou. Entre novamente."); }
    if (!response.ok || result.success === false) throw new Error(result.message || "Não foi possível concluir a operação.");
    return result;
  }
  async function load() {
    error.hidden = true; success.hidden = true; $("#loading").hidden = false; $("#empty").hidden = true; $("#table-wrap").hidden = true;
    try {
      const day = $("#dia").value; const result = await request("/api/admin/agendamentos" + (day ? `?dia=${encodeURIComponent(day)}` : ""));
      const rows = result.data || []; $("#stat-total").textContent = result.stats.total; $("#stat-pending").textContent = result.stats.pendentes; $("#stat-confirmed").textContent = result.stats.confirmados;
      tbody.replaceChildren();
      for (const row of rows) {
        const dt = dateTime(row.horario_marcado); const phone = String(row.contato_cliente || ""); const wa = phone.replace(/\D/g, "");
        const tr = document.createElement("tr");
        tr.innerHTML = `<td><b>${safe(dt.date)}</b><small>${safe(dt.time)}</small></td><td>${safe(row.nome_cliente)}</td><td>${wa ? `<a href="https://wa.me/55${safe(wa)}" target="_blank" rel="noopener noreferrer">${safe(phone)}</a>` : safe(phone)}</td><td>${safe(row.procedimentos?.nome_procedimento || "Procedimento indisponível")}</td><td><span class="status ${safe(String(row.status_agendamento).toLowerCase())}">${safe(row.status_agendamento)}</span></td><td><form class="status-form" data-id="${safe(row.id)}"><select name="status" aria-label="Situação do agendamento">${["Pendente", "Confirmado", "Cancelado"].map(s => `<option value="${s}" ${row.status_agendamento === s ? "selected" : ""}>${s}</option>`).join("")}</select><button type="submit">Salvar</button></form></td>`;
        tbody.append(tr);
      }
      $("#loading").hidden = true; if (!rows.length) $("#empty").hidden = false; else $("#table-wrap").hidden = false;
    } catch (e) { $("#loading").hidden = true; error.textContent = e.message; error.hidden = false; }
  }
  tbody.addEventListener("submit", async event => {
    const form = event.target.closest("form[data-id]"); if (!form) return; event.preventDefault();
    const button = form.querySelector("button"); button.disabled = true;
    try { await request(`/api/admin/agendamentos/${encodeURIComponent(form.dataset.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: form.elements.status.value }) }); success.textContent = "Situação atualizada."; success.hidden = false; await load(); success.hidden = false; success.textContent = "Situação atualizada."; }
    catch (e) { error.textContent = e.message; error.hidden = false; } finally { button.disabled = false; }
  });
  $("#filter-form").addEventListener("submit", e => { e.preventDefault(); load(); });
  $("#clear-filter").addEventListener("click", () => { $("#dia").value = ""; load(); });
  $("#logout").addEventListener("click", async () => { try { await request("/api/admin/logout", { method: "POST" }); } finally { location.replace("/admin/"); } });
  request("/api/admin/me").then(load).catch(() => location.replace("/admin/"));
})();
