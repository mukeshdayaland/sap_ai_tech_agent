import { getClientCredentialsToken } from "./oauth.js";
import { requestJson } from "../util/http.js";

export async function resolveDestination({ name, bindings, timeoutMs = 30000 }) {
  if (!name) throw new Error("Destination name is required");
  const destination = bindings.destination;
  if (!destination?.credentials) throw new Error("Destination service binding is missing");

  const token = await getClientCredentialsToken(destination.credentials, timeoutMs);
  const uri = destination.credentials.uri || destination.credentials.url;
  if (!uri) throw new Error("Destination service credentials are missing uri/url");

  const url = `${uri.replace(/\/$/, "")}/destination-configuration/v1/destinations/${encodeURIComponent(name)}`;
  const response = await requestJson(url, {
    headers: { authorization: `Bearer ${token}` },
  });
  const config = response.destinationConfiguration || response;
  return normalizeDestination(name, config);
}

export function normalizeDestination(name, config) {
  const properties = {};
  for (const [key, value] of Object.entries(config || {})) {
    properties[key.toLowerCase()] = value;
  }
  return {
    name,
    url: config.URL || config.url,
    authentication: config.Authentication || config.authentication || "NoAuthentication",
    proxyType: config.ProxyType || config.proxyType || "Internet",
    sapClient: config["sap-client"] || config.sapClient || config.SAP_CLIENT || "",
    cloudConnectorLocationId: config["CloudConnectorLocationId"] || config["cloudConnectorLocationId"] || "",
    user: config.User || config.user || "",
    password: config.Password || config.password || "",
    tokenServiceURL: config.tokenServiceURL || config.TokenServiceURL || "",
    clientId: config.clientId || config.ClientId || "",
    clientSecret: config.clientSecret || config.ClientSecret || "",
    properties,
  };
}
