const LOCAL_WEB_ORIGINS = ['http://localhost:3000', 'http://127.0.0.1:3000'];

export function readWebOrigins(): string[] {
  const configured = (process.env.WEB_ORIGIN ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const origins = configured.length > 0 ? [...configured] : [...LOCAL_WEB_ORIGINS];

  // Local browsers and Cloud Agents open either loopback host. Production keeps
  // the explicit WEB_ORIGIN list only.
  if (process.env.NODE_ENV !== 'production') {
    for (const origin of LOCAL_WEB_ORIGINS) {
      if (!origins.includes(origin)) {
        origins.push(origin);
      }
    }
  }

  return origins;
}
