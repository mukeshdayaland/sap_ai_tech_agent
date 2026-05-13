import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { decodeJwt, validateBearerToken } from "../src/btp/xsuaa-auth.js";

test("decodeJwt decodes header and payload", () => {
  const token = [
    b64({ alg: "none" }),
    b64({ sub: "user", exp: Math.floor(Date.now() / 1000) + 60 }),
    "signature",
  ].join(".");
  const decoded = decodeJwt(token);
  assert.equal(decoded.payload.sub, "user");
});

test("validateBearerToken verifies RS256 JWT with XSUAA verification key", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const xsuaaUrl = "https://example.authentication.sap.hana.ondemand.com";
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: `${xsuaaUrl}/oauth/token`,
    aud: ["codex-app"],
    client_id: "codex-app",
    sub: "user-1",
    scope: ["codex.sap.read"],
    exp: Math.floor(Date.now() / 1000) + 300,
  };
  const signingInput = `${b64(header)}.${b64(payload)}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(signingInput), privateKey);
  const token = `${signingInput}.${b64raw(signature)}`;
  const auth = await validateBearerToken({
    authorization: `Bearer ${token}`,
    requiredScopes: ["codex.sap.read"],
    xsuaa: {
      credentials: {
        url: xsuaaUrl,
        clientid: "codex-app",
        verificationkey: publicKey.export({ type: "spki", format: "pem" }),
      },
    },
  });
  assert.equal(auth.subject, "user-1");
  assert.deepEqual(auth.scopes, ["codex.sap.read"]);
});

function b64(value) {
  return b64raw(Buffer.from(JSON.stringify(value)));
}

function b64raw(buffer) {
  return buffer.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
