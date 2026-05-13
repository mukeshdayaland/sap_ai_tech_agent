import test from "node:test";
import assert from "node:assert/strict";
import { findService, parseVcap } from "../src/config/vcap.js";

test("parseVcap returns empty object for missing VCAP", () => {
  assert.deepEqual(parseVcap(""), {});
});

test("findService locates service by label/name/tag", () => {
  const services = {
    xsuaa: [{ name: "agent-xsuaa", label: "xsuaa", credentials: { clientid: "id" } }],
    user_provided: [{ name: "agent-destination", tags: ["destination"], credentials: { uri: "https://dest" } }],
  };
  assert.equal(findService(services, ["xsuaa"]).name, "agent-xsuaa");
  assert.equal(findService(services, ["destination"]).name, "agent-destination");
});
