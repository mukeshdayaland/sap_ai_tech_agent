import test from "node:test";
import assert from "node:assert/strict";
import { loadBtpBindings, parseVcap } from "../src/config/vcap.js";

test("parseVcap returns empty object when VCAP is missing", () => {
  assert.deepEqual(parseVcap(""), {});
});

test("loadBtpBindings finds xsuaa, destination, and connectivity services", () => {
  const env = {
    VCAP_SERVICES: JSON.stringify({
      xsuaa: [{ name: "uaa", label: "xsuaa", credentials: { url: "https://uaa.example", clientid: "app" } }],
      destination: [{ name: "dest", label: "destination", credentials: { uri: "https://dest.example" } }],
      connectivity: [{ name: "conn", label: "connectivity", credentials: { onpremise_proxy_host: "proxy", onpremise_proxy_port: "20003" } }],
    }),
  };
  const bindings = loadBtpBindings(env);
  assert.equal(bindings.xsuaa.name, "uaa");
  assert.equal(bindings.destination.name, "dest");
  assert.equal(bindings.connectivity.name, "conn");
});
