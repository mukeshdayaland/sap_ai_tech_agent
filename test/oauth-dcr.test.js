import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizationServerMetadata,
  protectedResourceMetadata,
  registerClient,
  sanitizeXsuaaScopes,
} from "../src/oauth/dcr.js";

test("OAuth protected resource metadata points to MCP endpoint", () => {
  const metadata = protectedResourceMetadata(mockRequest(), mockConfig());
  assert.equal(metadata.resource, "https://sap-agent.example/mcp");
  assert.deepEqual(metadata.authorization_servers, ["https://sap-agent.example/oauth"]);
});

test("OAuth authorization server metadata exposes DCR and PKCE fields", () => {
  const metadata = authorizationServerMetadata(mockRequest(), mockConfig());
  assert.equal(metadata.issuer, "https://xsuaa.example");
  assert.equal(metadata.registration_endpoint, "https://sap-agent.example/oauth/register");
  assert.deepEqual(metadata.code_challenge_methods_supported, ["S256", "plain"]);
  assert.deepEqual(metadata.token_endpoint_auth_methods_supported, ["none"]);
});

test("registerClient returns a dynamic public client", () => {
  const registration = registerClient({
    client_name: "Codex",
    redirect_uris: ["https://client.example/callback"],
  }, mockConfig());
  assert.match(registration.client_id, /^sap-agent-/);
  assert.equal(registration.token_endpoint_auth_method, "none");
  assert.equal(registration.scope, "openid");
  assert.equal(registration.client_name, "Codex");
  assert.deepEqual(registration.redirect_uris, ["https://client.example/callback"]);
});

test("sanitizeXsuaaScopes only forwards openid to XSUAA", () => {
  assert.equal(sanitizeXsuaaScopes("openid profile email sap-agent.admin"), "openid");
  assert.equal(sanitizeXsuaaScopes("profile email"), "openid");
});

function mockRequest() {
  return { headers: { host: "sap-agent.example" } };
}

function mockConfig() {
  return {
    publicBaseUrl: "https://sap-agent.example",
    mcpEndpoint: "/mcp",
    oauthIssuerPath: "/oauth",
    oauthDefaultScopes: ["openid"],
    oauthAllowDynamicClients: true,
    bindings: {
      xsuaa: {
        credentials: {
          url: "https://xsuaa.example",
          clientid: "xsuaa-client",
          clientsecret: "xsuaa-secret",
        },
      },
    },
  };
}
