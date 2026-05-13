import { redact } from "./redact.js";

export function createLogger() {
  return {
    info(event, data = {}) {
      console.log(JSON.stringify({ level: "info", event, ...redact(data) }));
    },
    warn(event, data = {}) {
      console.warn(JSON.stringify({ level: "warn", event, ...redact(data) }));
    },
    error(event, data = {}) {
      console.error(JSON.stringify({ level: "error", event, ...redact(data) }));
    },
  };
}
