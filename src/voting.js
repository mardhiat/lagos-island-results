import { supabaseStore } from './supabase.js';

const encoder = new TextEncoder();

export function votingReady(env) {
  return env.VOTING_OPEN === 'true' && (env.VOTER_HMAC_SECRET?.length ?? 0) >= 32;
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizePhone(value) {
  if (typeof value !== 'string' || !/^[+0-9 ()-]+$/.test(value)) return null;
  const digits = value.replace(/[ ()-]/g, '');
  const match = /^(?:\+?2340?|0)([789][01][0-9]{8})$/.exec(digits);
  return match ? '+234' + match[1] : null;
}

async function digest(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function handleVoting(request, env, { wards, units, parties, json, clientIp }) {
  if (!votingReady(env)) return json({ error: 'Voting is closed.' }, 503);
  const url = new URL(request.url);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Invalid request origin.' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return json({ error: 'Send an application/json request.' }, 415);
  }
  let data;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let text = '', bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2048) {
        await reader.cancel();
        return json({ error: 'Request too large.' }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    data = JSON.parse(text + decoder.decode());
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const phone = normalizePhone(data?.phone);
  if (!phone) return json({ error: 'Enter a Nigerian mobile number, such as 0801 234 5678.' }, 400);

  if (!clientIp) return json({ error: 'Unable to check voting access. Try again.' }, 503);
  const secret = env.VOTER_HMAC_SECRET;
  const store = supabaseStore(env);
  const attemptKey = await digest(secret, 'ballot-ip:' + clientIp);
  if (!await store.allowAttempt(attemptKey, 5, 120)) {
    return json({ error: 'Too many requests. Try again in a few minutes.' }, 429);
  }

  const voterKey = await digest(secret, 'voter-phone:' + phone);
  const duplicate = () => json({ error: 'This phone number has already been used to vote.' }, 409);
  if (url.pathname === '/api/vote/access') {
    const used = await store.hasVoterClaim(voterKey);
    return used ? duplicate() : json({ available: true });
  }

  const { ward, unit, party } = data;
  if (!wards.includes(ward) || !units.includes(unit) || !parties.includes(party)) {
    return json({ error: 'Choose a ward, polling unit and one party.' }, 400);
  }

  if (!await store.cast(voterKey, ward, unit, party)) return duplicate();
  return json({ received: true }, 201);
}

export function groupBallots(rows, parties) {
  const byUnit = new Map();
  for (const { ward, unit, party, votes } of rows) {
    const key = ward + '/' + unit;
    if (!byUnit.has(key)) byUnit.set(key, { ward, unit, scores: parties.map(() => 0) });
    byUnit.get(key).scores[parties.indexOf(party)] = votes;
  }
  return [...byUnit.values()];
}
