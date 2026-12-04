
const COOKIE = "lp_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
      ...headers
    }
  });
}

function secureAsset(response) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "DENY");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function b64url(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) {
    s += String.fromCharCode(b);
  }

  return btoa(s)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(s) {
  return Uint8Array.from(
    atob(
      s.replace(/-/g, "+").replace(/_/g, "/") +
      "===".slice((s.length + 3) % 4)
    ),
    c => c.charCodeAt(0)
  );
}

function constantTimeEqual(a, b) {
  if (
    typeof a !== "string" ||
    typeof b !== "string" ||
    a.length !== b.length
  ) {
    return false;
  }

  let diff = 0;

  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return diff === 0;
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );

  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(value))
  );
}

async function signSession(env, payload) {
  const body = b64url(encoder.encode(JSON.stringify(payload)));

  return `${body}.${b64url(
    await hmac(env.SESSION_SECRET, body)
  )}`;
}

async function readSession(request, env) {
  const cookie = request.headers.get("Cookie") || "";

  const part = cookie
    .split(";")
    .map(x => x.trim())
    .find(x => x.startsWith(COOKIE + "="));

  if (!part) return null;

  try {
    const token = decodeURIComponent(
      part.slice(COOKIE.length + 1)
    );

    const [body, sig] = token.split(".");

    if (!body || !sig) return null;

    const expected = b64url(
      await hmac(env.SESSION_SECRET, body)
    );

    if (!constantTimeEqual(sig, expected)) return null;

    const data = JSON.parse(
      new TextDecoder().decode(fromB64url(body))
    );

    return (
      data.sub === "leticia" &&
      Number(data.exp) > Date.now()
    ) ? data : null;

  } catch {
    return null;
  }
}

function cookieHeader(value, maxAge = SESSION_SECONDS) {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function originAllowed(request, env) {
  const origin = request.headers.get("Origin");

  const allowed = String(env.SITE_ORIGIN || "")
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);

  return !origin || allowed.includes(origin);
}

async function bodyJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

function validText(value, min, max) {
  return (
    typeof value === "string" &&
    value.trim().length >= min &&
    value.trim().length <= max
  );
}

async function hashPassword(
  password,
  salt = crypto.getRandomValues(new Uint8Array(16))
) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 310000,
      hash: "SHA-256"
    },
    material,
    256
  );

  return {
    salt: b64url(salt),
    hash: b64url(bits),
    iterations: 310000
  };
}

async function verifyPassword(password, record) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: fromB64url(record.salt),
        iterations: record.iterations,
        hash: "SHA-256"
      },
      material,
      256
    )
  );

  const a = b64url(bits);
  const b = record.hash;

  if (a.length !== b.length) return false;

  let diff = 0;

  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return diff === 0;
}

function supabaseHeaders(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra
  };
}

async function sb(env, path, options = {}, admin = false) {
  const key = admin
    ? env.SUPABASE_SERVICE_ROLE_KEY
    : env.SUPABASE_ANON_KEY;

  if (!key) {
    throw new Error(
      admin
        ? "Falta configurar a chave privada do servidor."
        : "Falta configurar a chave pública do Supabase."
    );
  }

  const response = await fetch(
    `${env.SUPABASE_URL}/rest/v1/${path}`,
    {
      ...options,
      headers: supabaseHeaders(
        key,
        options.headers || {}
      )
    }
  );

  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
      data?.hint ||
      `Erro no banco (${response.status}).`
    );
  }

  return { response, data };
}

async function api(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (!originAllowed(request, env)) {
    return json({
      success: false,
      message: "Origem não autorizada."
    }, 403);
  }

  if (
    !env.SUPABASE_URL ||
    !env.SESSION_SECRET ||
    !env.ADMIN_KV ||
    !env.SITE_ORIGIN
  ) {
    return json({
      success: false,
      message: "Configuração do servidor incompleta. Consulte o guia de instalação."
    }, 503);
  }

  // PROCEDIMENTOS
  if (
    path === "/api/procedimentos" &&
    request.method === "GET"
  ) {
    try {
      const { data } = await sb(
        env,
        "procedimentos?select=id,nome_procedimento&ativo=eq.true&order=id.asc"
      );

      return json(
        { success: true, data: data || [] },
        200,
        { "cache-control": "public, max-age=300" }
      );

    } catch (error) {
      console.error("[PROCEDIMENTOS]", error);

      return json({
        success: false,
        message: "Não foi possível carregar os procedimentos agora."
      }, 502);
    }
  }

  // NOVO AGENDAMENTO
  if (
    path === "/api/agendamentos" &&
    request.method === "POST"
  ) {
    const body = await bodyJson(request);

    if (!body) {
      return json({
        success: false,
        message: "Dados inválidos."
      }, 400);
    }

    const nome = String(body.nome_cliente || "").trim();
    const contato = digits(body.contato_cliente);
    const pid = Number(body.procedimento_escolhido);
    const date = String(body.data_marcada || "");
    const time = String(body.hora_marcada || "");

    const dateCheck = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00Z`)
      : new Date(NaN);

    const timeParts = /^(\d{2}):(\d{2})$/.exec(time);

    if (
      !validText(nome, 2, 100) ||
      contato.length < 8 ||
      contato.length > 15 ||
      !Number.isInteger(pid) ||
      !Number.isFinite(dateCheck.getTime()) ||
      dateCheck.toISOString().slice(0, 10) !== date ||
      !timeParts ||
      Number(timeParts[1]) > 23 ||
      Number(timeParts[2]) > 59
    ) {
      return json({
        success: false,
        message: "Confira nome, telefone, procedimento, data e horário."
      }, 400);
    }

    const local = new Date(`${date}T${time}:00-03:00`);

    if (
      !Number.isFinite(local.getTime()) ||
      local.getTime() <= Date.now()
    ) {
      return json({
        success: false,
        message: "Escolha uma data e um horário futuros."
      }, 400);
    }

    try {
      const { data: proc } = await sb(
        env,
        `procedimentos?select=id&id=eq.${pid}&ativo=eq.true`
      );

      if (!proc?.length) {
        return json({
          success: false,
          message: "Esse procedimento não está disponível. Atualize a página e tente novamente."
        }, 400);
      }

      await sb(env, "agendamentos", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          nome_cliente: nome,
          contato_cliente: String(body.contato_cliente)
            .trim()
            .slice(0, 20),
          procedimento_id: pid,
          horario_marcado: local.toISOString(),
          status_agendamento: "Pendente"
        })
      });

      return json({
        success: true,
        message: "Solicitação enviada! A equipe entrará em contato para confirmar."
      }, 201);

    } catch (error) {
      console.error("[AGENDAMENTO]", error);

      return json({
        success: false,
        message: "Não foi possível enviar agora. Tente novamente ou fale pelo WhatsApp."
      }, 502);
    }
  }

  // CONFIGURAÇÃO INICIAL DO ADMINISTRADOR
  if (
    path === "/api/admin/setup" &&
    request.method === "POST"
  ) {
    let etapa = "inicialização";

    try {
      etapa = "validação do token";

      const token = request.headers.get("x-setup-token");

      if (
        !env.ADMIN_SETUP_TOKEN ||
        !token ||
        !constantTimeEqual(token, env.ADMIN_SETUP_TOKEN)
      ) {
        return json({
          success: false,
          message: "Autorização de configuração inválida."
        }, 403);
      }

      etapa = "verificação do armazenamento";

      if (
        !env.ADMIN_KV ||
        typeof env.ADMIN_KV.get !== "function" ||
        typeof env.ADMIN_KV.put !== "function"
      ) {
        throw new Error("Binding ADMIN_KV indisponível.");
      }

      etapa = "verificação do administrador";

      const existingAdmin = await env.ADMIN_KV.get(
        "admin:leticia"
      );

      if (existingAdmin) {
        return json({
          success: false,
          message: "O administrador já foi configurado. Use a tela de login."
        }, 409);
      }

      etapa = "leitura dos dados";

      const body = await bodyJson(request);

      if (
        !body ||
        body.username !== "leticia" ||
        typeof body.password !== "string" ||
        body.password.length < 12 ||
        body.password.length > 128
      ) {
        return json({
          success: false,
          message: "Use o usuário leticia e uma senha entre 12 e 128 caracteres."
        }, 400);
      }

      etapa = "geração do hash";

      const record = await hashPassword(body.password);

      etapa = "gravação do administrador";

      await env.ADMIN_KV.put(
        "admin:leticia",
        JSON.stringify({
          ...record,
          username: "leticia",
          createdAt: new Date().toISOString()
        })
      );

      return json({
        success: true,
        message: "Acesso da Letícia configurado com sucesso."
      }, 201);

    } catch (error) {
      console.error(
        "[ADMIN SETUP ERROR]",
        etapa,
        error?.message || String(error)
      );

      return json({
        success: false,
        message: "Falha na etapa: " + etapa + ". Consulte os logs do Worker."
      }, 500);
    }
  }

  // RECUPERAÇÃO DE SENHA
  if (
    path === "/api/admin/reset-password" &&
    request.method === "POST"
  ) {
    const body = await bodyJson(request);
    const token = request.headers.get("x-reset-token");

    if (
      !env.ADMIN_RESET_TOKEN ||
      token !== env.ADMIN_RESET_TOKEN
    ) {
      return json({
        success: false,
        message: "Autorização de recuperação inválida."
      }, 403);
    }

    if (
      !body ||
      typeof body.password !== "string" ||
      body.password.length < 12 ||
      body.password.length > 128
    ) {
      return json({
        success: false,
        message: "A nova senha deve ter entre 12 e 128 caracteres."
      }, 400);
    }

    try {
      const record = await hashPassword(body.password);

      await env.ADMIN_KV.put(
        "admin:leticia",
        JSON.stringify({
          ...record,
          username: "leticia",
          updatedAt: new Date().toISOString()
        })
      );

      return json({
        success: true,
        message: "Senha administrativa redefinida. Remova o segredo ADMIN_RESET_TOKEN do Cloudflare."
      });

    } catch (error) {
      console.error("[ADMIN RESET ERROR]", error);

      return json({
        success: false,
        message: "Não foi possível redefinir a senha."
      }, 500);
    }
  }

  // LOGIN DO ADMINISTRADOR
  if (
    path === "/api/admin/login" &&
    request.method === "POST"
  ) {
    const body = await bodyJson(request);
    const username = String(body?.username || "")
      .trim()
      .toLowerCase();

    const password = body?.password;

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const rateKey = `login-attempt:${ip}`;

    try {
      const attempts = Number(
        await env.ADMIN_KV.get(rateKey) || 0
      );

      if (attempts >= 8) {
        return json({
          success: false,
          message: "Muitas tentativas. Aguarde 10 minutos antes de tentar novamente."
        }, 429);
      }

      const recordRaw = await env.ADMIN_KV.get(
        "admin:leticia"
      );

      if (
        !recordRaw ||
        username !== "leticia" ||
        typeof password !== "string" ||
        password.length > 128
      ) {
        await env.ADMIN_KV.put(
          rateKey,
          String(attempts + 1),
          { expirationTtl: 600 }
        );

        return json({
          success: false,
          message: "Usuário ou senha incorretos."
        }, 401);
      }

      const record = JSON.parse(recordRaw);

      if (!await verifyPassword(password, record)) {
        await env.ADMIN_KV.put(
          rateKey,
          String(attempts + 1),
          { expirationTtl: 600 }
        );

        return json({
          success: false,
          message: "Usuário ou senha incorretos."
        }, 401);
      }

      await env.ADMIN_KV.delete(rateKey);

      const token = await signSession(env, {
        sub: "leticia",
        exp: Date.now() + SESSION_SECONDS * 1000
      });

      return json({ success: true }, 200, {
        "set-cookie": cookieHeader(token)
      });

    } catch (error) {
      console.error("[ADMIN LOGIN ERROR]", error);

      return json({
        success: false,
        message: "Não foi possível realizar o login agora."
      }, 500);
    }
  }

  // SAIR DO PAINEL
  if (
    path === "/api/admin/logout" &&
    request.method === "POST"
  ) {
    return json({ success: true }, 200, {
      "set-cookie": cookieHeader("", 0)
    });
  }

  // ROTAS ADMINISTRATIVAS PROTEGIDAS
  if (path.startsWith("/api/admin/")) {
    const session = await readSession(request, env);

    if (!session) {
      return json({
        success: false,
        message: "Sessão expirada. Entre novamente."
      }, 401);
    }

    if (
      path === "/api/admin/me" &&
      request.method === "GET"
    ) {
      return json({
        success: true,
        username: "leticia"
      });
    }

    // LISTAR AGENDAMENTOS
    if (
      path === "/api/admin/agendamentos" &&
      request.method === "GET"
    ) {
      try {
        const day = url.searchParams.get("dia");

        let query =
          "agendamentos?select=id,nome_cliente,contato_cliente,horario_marcado,status_agendamento,procedimentos(nome_procedimento)&order=horario_marcado.desc";

        if (day) {
          const dayCheck = /^\d{4}-\d{2}-\d{2}$/.test(day)
            ? new Date(`${day}T00:00:00Z`)
            : new Date(NaN);

          if (
            !Number.isFinite(dayCheck.getTime()) ||
            dayCheck.toISOString().slice(0, 10) !== day
          ) {
            return json({
              success: false,
              message: "Data de filtro inválida."
            }, 400);
          }

          const next = new Date(
            `${day}T00:00:00-03:00`
          );

          next.setUTCDate(next.getUTCDate() + 1);

          const nextDay = new Intl.DateTimeFormat(
            "en-CA",
            {
              timeZone: "America/Sao_Paulo",
              year: "numeric",
              month: "2-digit",
              day: "2-digit"
            }
          ).format(next);

          query +=
            `&and=(horario_marcado.gte.${day}T00:00:00-03:00,horario_marcado.lt.${nextDay}T00:00:00-03:00)`;
        }

        const { data } = await sb(
          env,
          query,
          {},
          true
        );

        const rows = data || [];

        return json({
          success: true,
          data: rows,
          stats: {
            total: rows.length,
            pendentes: rows.filter(
              x => x.status_agendamento === "Pendente"
            ).length,
            confirmados: rows.filter(
              x => x.status_agendamento === "Confirmado"
            ).length
          }
        });

      } catch (error) {
        console.error("[ADMIN AGENDAMENTOS]", error);

        return json({
          success: false,
          message: "Não foi possível carregar os agendamentos."
        }, 502);
      }
    }

    // ATUALIZAR STATUS DO AGENDAMENTO
    const statusMatch = path.match(
      /^\/api\/admin\/agendamentos\/([0-9a-f-]+)$/i
    );

    if (
      statusMatch &&
      request.method === "PATCH"
    ) {
      const body = await bodyJson(request);

      if (
        !body ||
        !["Pendente", "Confirmado", "Cancelado"].includes(body.status)
      ) {
        return json({
          success: false,
          message: "Situação inválida."
        }, 400);
      }

      try {
        await sb(
          env,
          `agendamentos?id=eq.${statusMatch[1]}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              Prefer: "return=minimal"
            },
            body: JSON.stringify({
              status_agendamento: body.status
            })
          },
          true
        );

        return json({ success: true });

      } catch (error) {
        console.error("[ADMIN STATUS]", error);

        return json({
          success: false,
          message: "Não foi possível atualizar a situação."
        }, 502);
      }
    }
  }

  return json({
    success: false,
    message: "Rota não encontrada."
  }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      return api(request, env);
    }

    // Deixa o Cloudflare Pages resolver /admin/ e /admin/painel.
    if (url.pathname === "/admin") {
      return Response.redirect(
        new URL("/admin/", url),
        308
      );
    }

    return secureAsset(
      await env.ASSETS.fetch(request)
    );
  }
};
