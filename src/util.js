// Shared runtime helpers used across UI, theming, and 3D interaction modules.

const HTML_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPE[ch]);

export const clamp01 = value => (value <= 0 ? 0 : value >= 1 ? 1 : value);

export const smoothstep01 = t => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};

export const smootherstep01 = t => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export const damp = (current, target, lambda, dt) =>
  current + (target - current) * (1 - Math.exp(-lambda * Math.max(0, dt)));

export const prefersReducedMotion = (win = typeof window !== 'undefined' ? window : null) =>
  Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

export const scrollBehavior = (win = typeof window !== 'undefined' ? window : null) =>
  (prefersReducedMotion(win) ? 'instant' : 'smooth');

export function safeExternalUrl(value, allowedHosts, fallback) {
  if (typeof value !== 'string') return fallback;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return fallback;
    const host = parsed.hostname.toLowerCase();
    const ok = allowedHosts.some(allowed => host === allowed || host.endsWith(`.${allowed}`));
    return ok ? parsed.toString() : fallback;
  } catch {
    return fallback;
  }
}
