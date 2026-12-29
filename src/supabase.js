import { excelType } from './excel.js';

export function supabaseStore(env) {
  const secret = env.SUPABASE_BACKEND_KEY;
  if (!secret) return null;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL ?? '')) {
    throw new Error('The Supabase project URL is invalid.');
  }

  async function rpc(name, payload = {}) {
    const headers = {
      apikey: secret,
      'Content-Type': 'application/json',
      'User-Agent': 'LagosIslandResultsBackend/1.0',
    };
    if (!secret.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + secret;
    const response = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/' + name, {
      method: 'POST', redirect: 'manual', headers, body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      const error = new Error('Supabase operation failed: ' + name + ' (' + response.status + ')');
      error.status = response.status;
      error.providerCode = typeof detail?.code === 'string' && /^[A-Z0-9_]{1,30}$/.test(detail.code) ? detail.code : undefined;
      throw error;
    }
    return response.json();
  }

  async function workbookFile(version, build) {
    const path = 'private-polling-workbook/' + version + '/Polling_Results.xlsx';
    const url = env.SUPABASE_URL + '/storage/v1/object/';
    const headers = { apikey: secret, 'User-Agent': 'LagosIslandResultsBackend/1.0' };
    if (!secret.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + secret;
    const existing = await fetch(url + 'authenticated/' + path, { headers, redirect: 'error' });
    if (existing.ok) return existing.arrayBuffer();
    if (![400, 404].includes(existing.status)) throw new Error('Workbook storage unavailable.');
    const bytes = build();
    const saved = await fetch(url + path, {
      method: 'POST', redirect: 'error', body: bytes,
      headers: { ...headers, 'Content-Type': excelType },
    });
    if (!saved.ok && saved.status !== 409) throw new Error('Workbook storage failed.');
    return bytes;
  }

  return {
    workbookFile,
    saveReport: (identity, { ward, unit, scores }) => rpc('record_submission', {
      p_first: identity.first, p_surname: identity.surname, p_phone: identity.phone,
      p_ward: ward, p_unit: unit, p_scores: scores,
    }),
    history: () => rpc('submission_history'),
    remove: (id, actor) => rpc('remove_submission', { p_id: id, p_actor: actor }),
    viewers: () => rpc('results_staff'),
    staffAccess: (email, digest) => rpc('staff_access', { p_email: email, p_link_hash: digest }),
    issueLink: (email, digest, role) => rpc('issue_staff_link', { p_email: email, p_link_hash: digest, p_role: role }),
    setViewer: (email, allow) => rpc('set_results_viewer', { p_email: email, p_allow: allow }),
  };
}
