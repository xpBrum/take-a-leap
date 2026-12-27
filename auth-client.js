import { createAuthClient } from "https://esm.sh/@neon/auth@latest";

const NEON_AUTH_URL = "https://ep-divine-voice-b6gclj10.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth";
const authClient = createAuthClient(NEON_AUTH_URL);
window.takeALeapAuthClient = authClient;
window.takeALeapNeonUser = null;\nwindow.neonPendingEmail = "";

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
    const role = session.data.user.role || "user";
    const isAdmin = role === "admin" || (Array.isArray(session.data.user.roles) && session.data.user.roles.includes("admin"));
    showAuthMessage(
      isAdmin
        ? "Autenticação Neon concluída. O acesso administrativo ficará disponível assim que a camada de dados da plataforma for conectada."
        : "Autenticação Neon concluída. Sua conta precisa ser vinculada ao cadastro de aluno pela administradora antes de acessar os materiais.",
      false
    );
    const old = document.querySelector("#neon-session-actions");
    if (old) old.remove();
    const actions = document.createElement("div");
    actions.id = "neon-session-actions";
    actions.className = "auth-actions";
    actions.innerHTML = '<button type="button" class="btn light">Sair da conta</button>';
    actions.querySelector("button").addEventListener("click", async () => {
      await authClient.signOut();
      window.takeALeapNeonUser = null;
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
    window.authView = "verify";
    window.authError = "";
    window.render();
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
    window.authView = "login";
    window.authError = "E-mail confirmado. Faça login com sua nova conta. A administradora deverá vincular seu perfil e permissões antes do acesso aos dados.";
    window.render();
  } catch (error) {
    window.authError = error?.message || "Não foi possível confirmar o e-mail.";
    window.render();
  }
};

window.sendNeonPasswordOtp = async function (event) {
  event.preventDefault();
  const email = String(new FormData(event.target).get("email") || "").trim().toLowerCase();
  try {
    const result = await authClient.forgetPassword.emailOtp({ email });
    if (result.error) throw new Error(result.error.message || "Não foi possível enviar o código.");
    window.neonPendingEmail = email;
    window.authView = "reset";
    window.authError = "Se o endereço estiver cadastrado, o código será enviado.";
    window.render();
  } catch (error) {
    window.authError = error?.message || "Não foi possível solicitar o código.";
    window.render();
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
    window.authView = "login";
    window.authError = "Senha redefinida. Entre com sua nova senha.";
    window.render();
  } catch (error) {
    window.authError = error?.message || "Não foi possível redefinir a senha.";
    window.render();
  }
};
\n// Check whether an existing Neon session is still valid. This does not grant
// access to the platform data until the API and per-user authorization are live.
authClient.getSession().then(({ data, error }) => {
  if (!error && data?.user) window.takeALeapNeonUser = data.user;
}).catch(() => {});
