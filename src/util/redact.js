const SECRET_KEYS = /token|secret|password|authorization|cookie|key|certificate/i;

export function redact(value) {
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (!value || typeof value !== "object") return value;
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] = SECRET_KEYS.test(key) ? "[redacted]" : redact(item);
  }
  return output;
}

export function hostOnly(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
