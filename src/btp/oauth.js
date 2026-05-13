import { requestJson } from "../util/http.js";

export async function getClientCredentialsToken(credentials, timeoutMs = 30000) {
  const url = tokenUrl(credentials);
  const clientId = credentials.clientid || credentials.client_id;
  const clientSecret = credentials.clientsecret || credentials.client_secret;
  if (!url || !clientId || !clientSecret) {
    throw new Error("XSUAA credentials are missing url, clientid, or clientsecret");
  }

  const body = new URLSearchParams({ grant_type: "client_credentials" });
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await requestJson(url, {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
      signal: controller.signal,
    });
    if (!response.access_token) throw new Error("XSUAA token response did not contain access_token");
    return response.access_token;
  } finally {
    clearTimeout(timer);
  }
}

export function tokenUrl(credentials) {
  const base = credentials.url || credentials.uaa?.url;
  if (!base) return "";
  return `${base.replace(/\/$/, "")}/oauth/token`;
}
