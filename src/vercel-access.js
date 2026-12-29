import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { supabaseStore } from './supabase.js';
import { normalizeEmail } from './email.js';

const cookieName = '__Host-results_access';
const lifetime = 8 * 60 * 60;
const privacyHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
};

const hash = value => createHash('sha256').update(value).digest('hex');
const signature = (value, secret) => createHmac('sha256', secret).update(value).digest('base64url');
const json = (body, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { ...privacyHeaders, ...headers } });

function equal(a, b) {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function html(body) {
  return new Response(body, { headers: { ...privacyHeaders, 'Content-Type': 'text/html; charset=utf-8' } });
}

function sessionCookie(claim, env) {
  const token = Buffer.from(JSON.stringify({
    ...claim, exp: Math.floor(Date.now() / 1000) + lifetime,
  })).toString('base64url');
  return cookie(token + '.' + signature(token, env.RESULTS_SESSION_SECRET), lifetime);
}

function cookie(value, maxAge) {
  return cookieName + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + maxAge;
}

function getClaim(request, secret) {
  if (!secret) return null;
  const raw = request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (!raw || raw.length > 1600) return null;
  const parts = raw.split('.');
  if (parts.length !== 2 || !equal(parts[1], signature(parts[0], secret))) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return data.exp > Date.now() / 1000 ? data : null;
  } catch {
    return null;
  }
}

export async function getIdentity(request, env) {
  const claim = getClaim(request, env.RESULTS_SESSION_SECRET);
  if (claim?.role === 'owner') return { role: 'owner' };
  if (claim?.role === 'counter' && claim.phone) return claim;
  if (claim?.role === 'viewer' && claim.role === await supabaseStore(env).staffAccess(claim.email, claim.linkHash)) {
    return claim;
  }
  return null;
}

async function readInput(request) {
  if (!request.body) throw new Error('Missing request');
  const chunks = [];
  let length = 0;
  for await (const chunk of request.body) {
    length += chunk.length;
    if (length > 2048) throw new Error('Request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function handleAccess(url, request, env, identity) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Invalid request origin.' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return json({ error: 'Send an application/json request.' }, 415);
  }
  if (url.pathname === '/api/results-sign-out') return json({ signedOut: true }, 200, { 'Set-Cookie': cookie('', 0) });
  if (!env.RESULTS_SESSION_SECRET || !env.OWNER_KEY_HASH) return json({ error: 'Results access is not configured.' }, 503);

  let input;
  try { input = await readInput(request); } catch { return json({ error: 'Invalid request.' }, 400); }
  const store = supabaseStore(env);
  if (url.pathname === '/api/owner-access') {
    const key = typeof input?.key === 'string' ? input.key.trim() : '';
    if (!equal(hash(key), env.OWNER_KEY_HASH)) return json({ error: 'That owner key is incorrect.' }, 403);
    return json({ destination: '/owner' }, 200, { 'Set-Cookie': sessionCookie({ role: 'owner' }, env) });
  }

  if (url.pathname === '/api/counter-access') {
    const first = typeof input?.first === 'string' ? input.first.trim() : '';
    const surname = typeof input?.surname === 'string' ? input.surname.trim() : '';
    const raw = typeof input?.phone === 'string' ? input.phone.replace(/[\s()-]/g, '') : '';
    const mobile = raw.match(/^(?:0|\+?234)([789]\d{9})$/);
    if (![first, surname].every(name => name.length <= 70 && /\p{L}/u.test(name) && !/[\p{C}]/u.test(name)) || !mobile) {
      return json({ error: 'Enter your first name, surname and a Nigerian mobile number.' }, 400);
    }
    const claim = { role: 'counter', first, surname, phone: '+234' + mobile[1] };
    return json({ destination: '/' }, 200, { 'Set-Cookie': sessionCookie(claim, env) });
  }

  const email = normalizeEmail(input?.email);
  if (!email) return json({ error: 'Enter a valid email address.' }, 400);
  if (url.pathname === '/api/viewer-links') {
    if (identity?.role !== 'owner') return json({ error: 'Owner access required.' }, 403);
    const role = input.role ?? 'viewer';
    if (role !== 'viewer') return json({ error: 'Select an access role.' }, 400);
    const token = randomBytes(32).toString('base64url');
    await store.issueLink(email, hash(token), role);
    const link = new URL('/results', url.origin);
    link.hash = 'access=' + token;
    return json({ link: link.href, viewers: await store.viewers() }, 201);
  }

  const token = typeof input?.token === 'string' ? input.token : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return json({ error: 'Open the private link the owner sent you.' }, 403);
  const linkHash = hash(token);
  const role = await store.staffAccess(email, linkHash);
  if (role !== 'viewer') {
    return json({ error: 'That email doesn’t match this link, or the link is no longer active.' }, 403);
  }
  return json({ destination: '/results' }, 200, {
    'Set-Cookie': sessionCookie({ role, email, linkHash }, env),
  });
}
