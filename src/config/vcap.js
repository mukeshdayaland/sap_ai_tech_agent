export function loadBtpBindings(env = process.env) {
  const services = parseVcap(env.VCAP_SERVICES);
  return {
    xsuaa: findService(services, ["xsuaa"]),
    destination: findService(services, ["destination"]),
    connectivity: findService(services, ["connectivity"]),
  };
}

export function parseVcap(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid VCAP_SERVICES JSON: ${error.message}`);
  }
}

export function findService(services, names) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  for (const serviceList of Object.values(services || {})) {
    for (const service of Array.isArray(serviceList) ? serviceList : []) {
      const candidates = [
        service.label,
        service.name,
        service.plan,
        ...(Array.isArray(service.tags) ? service.tags : []),
      ]
        .filter(Boolean)
        .map((value) => String(value).toLowerCase());
      if (candidates.some((candidate) => wanted.has(candidate) || [...wanted].some((name) => candidate.includes(name)))) {
        return { name: service.name, label: service.label, credentials: service.credentials || {} };
      }
    }
  }
  return null;
}
