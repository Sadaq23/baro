export interface Env {
  DB: D1Database;
  ADMIN_SECRET: string;
  JWT_SECRET: string;
  ALLOWED_ORIGIN: string;
}

const enc = new TextEncoder();

function corsHeaders(origin: string | null, allowed: string): Record<string, string> {
  const allowOrigin = !allowed || allowed === '*' ? '*' : origin === allowed ? origin : 'null';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key'
  };
}

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...extra }
  });
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPin(pin: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(saltHex), iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return toHex(bits);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signToken(payload: object, secret: string): Promise<string> {
  const body = btoa(JSON.stringify(payload)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${body}.${sigB64}`;
}

async function verifyToken(token: string, secret: string): Promise<any | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expectedSig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const expectedB64 = btoa(String.fromCharCode(...new Uint8Array(expectedSig))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (!timingSafeEqualStr(sig, expectedB64)) return null;
  const padded = body.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (body.length % 4)) % 4);
  return JSON.parse(atob(padded));
}

function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.replace(/[^\d+]/g, '').slice(0, 16);
  return clean.length >= 8 ? clean : null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const headers = corsHeaders(req.headers.get('Origin'), env.ALLOWED_ORIGIN || '*');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const url = new URL(req.url);
    const path = url.pathname;

    try {
      // 1. Register / Login
      if (path === '/api/auth/login' && req.method === 'POST') {
        const body = (await req.json()) as Record<string, unknown>;
        const phone = normalizePhone(body.phone);
        const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
        const deviceId = typeof body.deviceId === 'string' ? body.deviceId.slice(0, 48) : 'unknown';
        const platform = ['android', 'ios', 'web'].includes(String(body.platform)) ? String(body.platform) : 'web';

        if (!phone || !/^\d{4,6}$/.test(pin)) {
          return json({ error: 'Geli lambar sax ah iyo PIN (4-6 lambar).' }, 400, headers);
        }

        const now = Date.now();
        let user = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone).first<any>();

        if (!user) {
          const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
          const hash = await hashPin(pin, salt);
          const devices = JSON.stringify([deviceId]);
          await env.DB.prepare(
            'INSERT INTO users (phone, pin_salt, pin_hash, plan, expires_at, device_ids, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(phone, salt, hash, 'free', 0, devices, now, now).run();
          user = { phone, plan: 'free', expires_at: 0, device_ids: devices };
        } else {
          const checkHash = await hashPin(pin, user.pin_salt);
          if (!timingSafeEqualStr(checkHash, user.pin_hash)) {
            return json({ error: 'PIN-ka waa khaldan yahay.' }, 401, headers);
          }
          const devices: string[] = JSON.parse(user.device_ids || '[]');
          if (!devices.includes(deviceId)) {
            if (devices.length >= 2) {
              return json({ error: 'Akoonkan wuxuu ku xiran yahay 2 taleefan. La xiriir maamulka.' }, 403, headers);
            }
            devices.push(deviceId);
          }
          await env.DB.prepare('UPDATE users SET device_ids = ?, last_login_at = ? WHERE phone = ?')
            .bind(JSON.stringify(devices), now, phone).run();
        }

        await env.DB.prepare('INSERT INTO login_logs (phone, platform, device_id, logged_at) VALUES (?, ?, ?, ?)')
          .bind(phone, platform, deviceId, now).run();

        const isPro = user.plan === 'pro' && user.expires_at > now;
        const token = await signToken(
          { sub: phone, plan: isPro ? 'pro' : 'free', exp: user.expires_at, graceUntil: now + 7 * 86400000 },
          env.JWT_SECRET
        );
        return json({ token, plan: isPro ? 'pro' : 'free', expiresAt: user.expires_at }, 200, headers);
      }

      // 2. Lightweight Subscription Heartbeat
      if (path === '/api/auth/me' && req.method === 'GET') {
        const auth = req.headers.get('Authorization')?.replace('Bearer ', '') || '';
        const payload = await verifyToken(auth, env.JWT_SECRET);
        if (!payload?.sub) return json({ error: 'Unauthorized' }, 401, headers);

        const user = await env.DB.prepare('SELECT phone, plan, expires_at FROM users WHERE phone = ?')
          .bind(payload.sub).first<any>();
        if (!user) return json({ error: 'Not found' }, 404, headers);

        const now = Date.now();
        const isPro = user.plan === 'pro' && user.expires_at > now;
        return json({ phone: user.phone, plan: isPro ? 'pro' : 'free', expiresAt: user.expires_at }, 200, headers);
      }

      // 3. Protected Admin Routes
      if (path.startsWith('/api/admin/')) {
        const adminKey = req.headers.get('X-Admin-Key') || '';
        if (!env.ADMIN_SECRET || !timingSafeEqualStr(adminKey, env.ADMIN_SECRET)) {
          return json({ error: 'Forbidden' }, 403, headers);
        }

        if (path === '/api/admin/overview' && req.method === 'GET') {
          const users = await env.DB.prepare(
            'SELECT phone, plan, expires_at, device_ids, last_login_at FROM users ORDER BY last_login_at DESC LIMIT 100'
          ).all();
          const logs = await env.DB.prepare(
            'SELECT phone, platform, device_id, logged_at FROM login_logs ORDER BY logged_at DESC LIMIT 50'
          ).all();
          return json({ users: users.results, logs: logs.results }, 200, headers);
        }

        if (path === '/api/admin/activate' && req.method === 'POST') {
          const body = (await req.json()) as { phone?: string; days?: number };
          const phone = normalizePhone(body.phone);
          const days = Math.min(365, Math.max(1, Number(body.days || 30)));
          if (!phone) return json({ error: 'Invalid phone' }, 400, headers);

          const now = Date.now();
          const existing = await env.DB.prepare('SELECT expires_at FROM users WHERE phone = ?').bind(phone).first<any>();
          if (!existing) return json({ error: 'User not found' }, 404, headers);

          const base = existing.expires_at > now ? existing.expires_at : now;
          const nextExp = base + days * 86400000;
          await env.DB.prepare('UPDATE users SET plan = ?, expires_at = ? WHERE phone = ?')
            .bind('pro', nextExp, phone).run();
          return json({ ok: true, phone, expiresAt: nextExp }, 200, headers);
        }

        if (path === '/api/admin/reset-devices' && req.method === 'POST') {
          const body = (await req.json()) as { phone?: string };
          const phone = normalizePhone(body.phone);
          if (!phone) return json({ error: 'Invalid phone' }, 400, headers);
          await env.DB.prepare("UPDATE users SET device_ids = '[]' WHERE phone = ?").bind(phone).run();
          return json({ ok: true }, 200, headers);
        }
      }

      return json({ error: 'Not found' }, 404, headers);
    } catch {
      return json({ error: 'Server error' }, 500, headers);
    }
  }
};
