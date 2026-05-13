const SECRET_PATTERN = /(authorization|token|secret|password|passwd|cookie|key|clientsecret)/i;

export function redact(value) {
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_PATTERN.test(key) ? "[REDACTED]" : redact(item);
  }
  return out;
}

export function hostOnly(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}
