import { readFileSync } from 'node:fs';
import { createApplication } from '../src/application.js';
import { getIdentity, handleAccess, html } from '../src/vercel-access.js';

const source = new URL('../assets/static/', import.meta.url);
const routes = {
  '/': ['submit.html', 'text/html'],
  '/favicon.png': ['favicon.png', 'image/png'],
  '/styles.css': ['styles.css', 'text/css'],
  '/submit.js': ['submit.js', 'text/javascript'],
  '/owner': ['workbook.html', 'text/html'],
  '/results': ['workbook.html', 'text/html'],
  '/workbook.js': ['workbook.js', 'text/javascript'],
  '/viewers.js': ['viewers.js', 'text/javascript'],
  '/counter.js': ['counter.js', 'text/javascript'],
  '/access.js': ['access.js', 'text/javascript'],
};
const assets = Object.fromEntries(Object.entries(routes).map(([route, [file, type]]) => [
  route, {
    body: readFileSync(new URL(file, source), type.startsWith('image/') ? undefined : 'utf8'),
    type: type.startsWith('image/') ? type : type + '; charset=utf-8',
  },
]));
const app = createApplication(assets);
const counterPage = readFileSync(new URL('counter.html', source), 'utf8');
const accessPage = readFileSync(new URL('access.html', source), 'utf8');
const publicApi = new Set(['/api/options', '/api/submit']);
const privatePaths = new Set(['/', ...publicApi, '/owner', '/results', '/api/workbook', '/api/submissions', '/api/viewers', '/api/viewer-links']);
const accessPaths = new Set(['/api/counter-access', '/api/owner-access', '/api/viewer-access', '/api/viewer-links', '/api/results-sign-out']);
const configKeys = ['SUPABASE_URL', 'SUPABASE_BACKEND_KEY', 'OWNER_KEY_HASH',
  'RESULTS_SESSION_SECRET'];

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/site' && url.searchParams.has('__path')) {
      url.pathname = url.searchParams.get('__path');
      url.searchParams.delete('__path');
    }
    if (!Object.hasOwn(routes, url.pathname) && !publicApi.has(url.pathname) && !privatePaths.has(url.pathname) && !accessPaths.has(url.pathname)) {
      return Response.json({ error: 'Page not found.' }, { status: 404 });
    }
    if (!process.env.SUPABASE_BACKEND_KEY || !process.env.SUPABASE_URL) {
      return Response.json({ error: 'The backend is not configured.' }, { status: 503 });
    }
    const env = {};
    for (const key of configKeys) env[key] = process.env[key]?.trim();
    try {
      const identity = privatePaths.has(url.pathname) ? await getIdentity(request, env) : null;
      if (accessPaths.has(url.pathname)) return await handleAccess(url, request, env, identity);
      if (request.method === 'GET' && ['/', '/owner', '/results'].includes(url.pathname) &&
          (!identity || (url.pathname === '/' && identity.role !== 'counter') || (url.pathname === '/results' && identity.role === 'counter') || (url.pathname === '/owner' && identity.role !== 'owner'))) {
        return html(url.pathname === '/' ? counterPage : accessPage);
      }
      const body = ['GET', 'HEAD'].includes(request.method) ? null : request.body;
      const upstream = new Request(url, { method: request.method, headers: request.headers, body, duplex: 'half' });
      return await app.fetch(upstream, env, identity);
    } catch (error) {
      console.error(error);
      return Response.json({ error: 'The results service is temporarily unavailable.' }, { status: 503 });
    }
  },
};
