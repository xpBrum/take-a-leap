import { createAuthClient } from "@neon/auth";

const AUTH_URL = "https://ep-bitter-moon-b60yox7t.neonauth.c-2.sa-east-1.aws.neon.tech/neondb/auth";
const authClient = createAuthClient(AUTH_URL);

async function unwrap(operation) {
  const result = await operation;
  if (result?.error) {
    const message = result.error.message || result.error.statusText || "Authentication failed";
    throw new Error(message);
  }
  return result?.data ?? result;
}

const api = {
  async signIn(email, password) {
    return unwrap(authClient.signIn.email({ email, password }));
  },
  async signUp(name, email, password) {
    return unwrap(authClient.signUp.email({ name, email, password }));
  },
  async getSession() {
    return unwrap(authClient.getSession());
  },
  async getAccessToken() {
    const result = await unwrap(authClient.token());
    if (!result?.token) throw new Error("No access token was returned by Neon Auth");
    return result.token;
  },
  async signOut() {
    return unwrap(authClient.signOut());
  },
};

Object.defineProperty(window, "TakeALeapAuth", {
  value: Object.freeze(api),
  configurable: false,
  writable: false,
});
