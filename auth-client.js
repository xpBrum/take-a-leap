import { createAuthClient } from "https://esm.sh/@neon/auth@latest";

const NEON_AUTH_URL = "https://ep-divine-voice-b6gclj10.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth";
const authClient = createAuthClient(NEON_AUTH_URL);
window.takeALeapAuthClient = authClient;
window.TAKE_A_LEAP_API_URL = "https://take-a-leap-murbpedro1993-1255.vercel.app";
window.takeALeapNeonUser = null;
window.takeALeapNeonToken = null;
window.takeALeapApiRequest = async function (path, options = {}) {
  const base = String(window.TAKE_A_LEAP_API_URL || "").replace(/\/$/, "");
  if (!base) throw new Error("API da plataforma ainda não configurada.");
  const sessionResult = await authClient.getSession();
  const token = sessionResult.data?.session?.token;
  if (!token) throw new Error("Sessão expirada. Entre novamente.");
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${token}`, ...(options.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Falha ao consultar a plataforma.");
  return data;
};
window.neonPendingEmail = "";

function showAuthMessage(message, isError = false) {
  window.authError = message;
  const target = document.querySelector(".auth-content");
  if (target) {
    let notice = target.querySelector(".auth-error, .auth-success");
    if (!notice) {
      notice = document.createElement("div");
      target.querySelector("form")?.appendChild(notice);
    }
    notice.className = isError ? "auth-error" : "auth-success";
    notice.textContent = message;
  }
}

window.authenticate = async function (event) {
  event.preventDefault();
  const form = new FormData(event.target);
  const email = String(form.get("email") || "").trim().toLowerCase();
  const password = String(form.get("password") || "");
  const button = event.submitter;
  if (button) { button.disabled = true; button.textContent = "Entrando..."; }
  try {
    const result = await authClient.signIn.email({ email, password });
    if (result.error) throw new Error(result.error.message || "Não foi possível entrar.");
    const session = await authClient.getSession();
    if (session.error || !session.data?.user) throw new Error("A sessão não foi confirmada pelo Neon.");
    window.takeALeapNeonUser = session.data.user;
    window.takeALeapNeonToken = session.data.session?.token || null;
    if (window.TAKE_A_LEAP_API_URL) {
      const me = await window.takeALeapApiRequest("/api/me");
      showAuthMessage(`Bem-vindo(a), ${me.user.name || me.user.email}. Perfil: ${me.user.role === "admin" ? "administrador" : "aluno"}.`, false);
    } else {
      showAuthMessage("Autenticação concluída. A API segura ainda está sendo configurada; os dados da plataforma permanecem bloqueados.", false);
    }
    const old = document.querySelector("#neon-session-actions");
    if (old) old.remove();
    const actions = document.createElement("div");
    actions.id = "neon-session-actions";
    actions.className = "auth-actions";
    actions.innerHTML = '<button type="button" class="btn light">Sair da conta</button>';
    actions.querySelector("button").addEventListener("click", async () => {
      await authClient.signOut();
      window.takeALeapNeonUser = null;
      window.takeALeapNeonToken = null;
      window.location.reload();
    });
    document.querySelector(".auth-content")?.appendChild(actions);
  } catch (error) {
    showAuthMessage(error?.message || "Falha ao autenticar com o Neon.", true);
  } finally {
    if (button) { button.disabled = false; button.textContent = "Sign in"; }
  }
};

window.resetPassword = async function (event) {
  event.preventDefault();
  const email = String(new FormData(event.target).get("email") || "").trim().toLowerCase();
  const button = event.submitter;
  if (button) { button.disabled = true; button.textContent = "Enviando..."; }
  try {
    const result = await authClient.requestPasswordReset({
      email,
      redirectTo: window.location.origin
    });
    if (result.error) throw new Error(result.error.message || "Não foi possível solicitar a recuperação.");
    showAuthMessage("Se o e-mail estiver cadastrado, o Neon enviará as instruções para redefinir a senha.");
  } catch (error) {
    showAuthMessage(error?.message || "Não foi possível solicitar a recuperação de senha.", true);
  } finally {
    if (button) { button.disabled = false; button.textContent = "Enviar link de recuperação"; }
  }
};


window.registerNeonAccount = async function (event) {
  event.preventDefault();
  const values = new FormData(event.target);
  const name = String(values.get("name") || "").trim();
  const email = String(values.get("email") || "").trim().toLowerCase();
  const password = String(values.get("password") || "");
  const button = event.submitter;
  if (button) { button.disabled = true; button.textContent = "Criando conta..."; }
  try {
    const result = await authClient.signUp.email({ name, email, password });
    if (result.error) throw new Error(result.error.message || "Não foi possível criar a conta.");
    window.neonPendingEmail = email;
    window.setTakeALeapAuthView("verify", "");
  } catch (error) {
    showAuthMessage(error?.message || "Falha ao criar conta.", true);
  } finally {
    if (button) { button.disabled = false; button.textContent = "Criar conta"; }
  }
};

window.verifyNeonAccount = async function (event) {
  event.preventDefault();
  const otp = String(new FormData(event.target).get("otp") || "").trim();
  try {
    const result = await authClient.emailOtp.verifyEmail({ email: window.neonPendingEmail, otp });
    if (result.error) throw new Error(result.error.message || "Código inválido.");
    const session = await authClient.getSession();
    window.takeALeapNeonUser = session.data?.user || result.data?.user || null;
    window.setTakeALeapAuthView("login", "E-mail confirmado. Faça login com sua nova conta. A administradora deverá vincular seu perfil e permissões antes do acesso aos dados.");
  } catch (error) {
    window.setTakeALeapAuthView("verify", error?.message || "Não foi possível confirmar o e-mail.");
  }
};

window.sendNeonPasswordOtp = async function (event) {
  event.preventDefault();
  const email = String(new FormData(event.target).get("email") || "").trim().toLowerCase();
  try {
    const result = await authClient.forgetPassword.emailOtp({ email });
    if (result.error) throw new Error(result.error.message || "Não foi possível enviar o código.");
    window.neonPendingEmail = email;
    window.setTakeALeapAuthView("reset", "Se o endereço estiver cadastrado, o código será enviado.");
  } catch (error) {
    window.setTakeALeapAuthView("forgot", error?.message || "Não foi possível solicitar o código.");
  }
};

window.completeNeonPasswordReset = async function (event) {
  event.preventDefault();
  const values = new FormData(event.target);
  const email = String(values.get("email") || "").trim().toLowerCase();
  const otp = String(values.get("otp") || "").trim();
  const password = String(values.get("password") || "");
  try {
    const result = await authClient.emailOtp.resetPassword({ email, otp, password });
    if (result.error) throw new Error(result.error.message || "Não foi possível redefinir a senha.");
    window.setTakeALeapAuthView("login", "Senha redefinida. Entre com sua nova senha.");
  } catch (error) {
    window.setTakeALeapAuthView("reset", error?.message || "Não foi possível redefinir a senha.");
  }
};

// Check whether an existing Neon session is still valid. This does not grant
// access to the platform data until the API and per-user authorization are live.
authClient.getSession().then(({ data, error }) => {
  if (!error && data?.user) { window.takeALeapNeonUser = data.user; window.takeALeapNeonToken = data.session?.token || null; }
}).catch(() => {});
