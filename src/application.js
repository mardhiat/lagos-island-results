import { createHash } from 'node:crypto';
import { makeExcel, readSheets } from './excel.js';
import { normalizeEmail } from './email.js';
import { supabaseStore } from './supabase.js';

const wards = 'D1 D2 D3 E1 E2 E3 F1 F2 G1 G2'.split(' ');
const parties = 'AAC ADC APC APM NRM NDC PDP SDP YP'.split(' ');
const units = Array.from({ length: 36 }, (_, i) => String(i + 1).padStart(3, '0'));
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'",
};
const json = (body, status = 200) => Response.json(body, { headers, status });

function workbookVersion(history) {
  return createHash('sha256').update(JSON.stringify(history.map(entry => [entry.id, entry.removed_at]))).digest('hex');
}

async function currentExcel(store, history) {
  const reports = history.filter(entry => !entry.removed_at);
  return store.workbookFile(workbookVersion(history), () => makeExcel(wards, reports));
}

async function savedResponse(store, status) {
  try {
    await currentExcel(store, await store.history());
  } catch {
    // The report is already committed. The next workbook request retries the export.
    return json({ received: true, excelPending: true }, status);
  }
  return json({ received: true }, status);
}

async function report(request, store, identity) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ error: 'Invalid request origin.' }, 403);
  }
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
    return json({ error: 'Send an application/json request.' }, 415);
  }
  let data;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let text = '', byteLength = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      byteLength += value.length;
      if (byteLength > 4096) {
        await reader.cancel();
        return json({ error: 'The report is too large.' }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    data = JSON.parse(text + decoder.decode());
  } catch {
    return json({ error: 'The report is invalid.' }, 400);
  }
  const { ward, unit, scores } = data ?? {};
  if (!wards.includes(ward) || !units.includes(unit) || !Array.isArray(scores)
      || scores.length !== parties.length
      || scores.some(n => !Number.isInteger(n) || n < 0 || n > 999999999)) {
    return json({ error: 'Select a valid ward and unit and enter nine whole scores from 0 to 999,999,999.' }, 400);
  }

  const saved = await store.saveReport(identity, { ward, unit, scores });
  if (!saved) return json({ error: 'A report already exists for this unit.' }, 409);
  return savedResponse(store, 201);
}

export function createApplication(assets) {
  return { fetch };

  async function fetch(request, env, identity) {
    const { pathname } = new URL(request.url);
    const isOwner = identity?.role === 'owner';
    try {
      if (request.method === 'PUT' && pathname === '/api/submit') {
        if (identity?.role !== 'counter') return json({ error: 'Counter access required.' }, 403);
        return await report(request, supabaseStore(env), identity);
      }
      if (pathname === '/api/submissions') {
        if (!isOwner && identity?.role !== 'viewer') return json({ error: 'Results access required.' }, 403);
        if (request.method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
        if (request.headers.get('Origin') !== new URL(request.url).origin ||
            request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
          return json({ error: 'Invalid request.' }, 403);
        }
        const input = await request.json().catch(() => null);
        if (typeof input?.id !== 'string' || !/^[a-f0-9-]{36}$/.test(input.id)) {
          return json({ error: 'Invalid submission.' }, 400);
        }
        const store = supabaseStore(env);
        if (!await store.remove(input.id, isOwner ? 'Owner' : identity.email)) {
          return json({ error: 'This entry is no longer active.' }, 409);
        }
        return savedResponse(store, 200);
      }
      if (pathname === '/api/viewers') {
        if (!isOwner) return json({ error: 'Owner access required.' }, 403);
        const store = supabaseStore(env);
        if (request.method === 'GET') return json({ viewers: await store.viewers() });
        if (request.method !== 'DELETE') return json({ error: 'Method not allowed.' }, 405);
        if (request.headers.get('Origin') !== new URL(request.url).origin) return json({ error: 'Invalid request origin.' }, 403);
        if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
          return json({ error: 'Send an application/json request.' }, 415);
        }
        let input;
        try { input = await request.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
        const address = normalizeEmail(input?.email);
        if (!address) return json({ error: 'Enter a valid email address.' }, 400);
        await store.setViewer(address, false);
        return json({ viewers: await store.viewers() });
      }
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      if (['/', '/api/options'].includes(pathname) && identity?.role !== 'counter') {
        return json({ error: 'Counter access required.' }, 403);
      }
      if (pathname === '/api/options') return json({ wards, units, parties });
      if ((pathname === '/api/workbook' || pathname === '/results') && !isOwner && identity?.role !== 'viewer') {
        return json({ error: 'Open your private results link.' }, 401);
      }
      if (pathname === '/owner' && !isOwner) return json({ error: 'Owner access required.' }, 403);
      const assetPath = pathname;
      const asset = Object.hasOwn(assets, assetPath) ? assets[assetPath] : null;
      if (asset) return new Response(asset.body, { headers: { ...headers, 'Content-Type': asset.type } });
      if (pathname === '/api/workbook') {
        const store = supabaseStore(env);
        const history = await store.history();
        const version = workbookVersion(history);
        const canManageViewers = isOwner;
        if (new URL(request.url).searchParams.get('version') === version) {
          return json({ version, canManageViewers });
        }
        const bytes = await currentExcel(store, history);
        return json({ version, canManageViewers, history, parties, sheets: readSheets(bytes, wards) });
      }
      return json({ error: 'Page not found.' }, 404);
    } catch (error) {
      console.error(error);
      return json({ error: 'The results service is temporarily unavailable. Try again.' }, 503);
    }
  }
}
