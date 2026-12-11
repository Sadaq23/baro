const SAFE_SVG_RE = /^svg\/[a-z0-9_/-]+\.svg$/;
const SAFE_MP3_RE = /^[a-z0-9_]+\.mp3$/;

export function safeSvgPath(path: unknown, fallback = 'svg/opt_form.svg'): string {
  if (typeof path === 'string' && SAFE_SVG_RE.test(path) && !path.includes('..')) {
    return `/${path}`;
  }
  return `/${fallback}`;
}

export function safeAudioUrl(filename: unknown): string | null {
  if (typeof filename === 'string' && SAFE_MP3_RE.test(filename) && !filename.includes('..')) {
    return `/audio/${filename}`;
  }
  return null;
}

export function cleanSearchInput(raw: string): string {
  return raw.replace(/[^\p{L}\p{N}\s'-]/gu, '').trim().slice(0, 64);
}
