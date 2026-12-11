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

  return {
    saveReport: ({ ward, unit, scores }) => rpc('save_unit_report', {
      p_ward: ward, p_unit: unit, p_scores: scores, p_revision: 0, p_owner: null,
    }),
    viewers: () => rpc('results_viewers'),
    canUseViewerLink: (email, digest) => rpc('can_use_results_link', { p_email: email, p_link_hash: digest }),
    issueViewerLink: (email, digest) => rpc('issue_results_link', { p_email: email, p_link_hash: digest }),
    setViewer: (email, allow) => rpc('set_results_viewer', { p_email: email, p_allow: allow }),
    latestReports: () => rpc('latest_unit_reports'),
    ballotTotals: () => rpc('ballot_totals'),
    hasVoterClaim: key => rpc('voter_email_used', { p_voter_key: key }),
    allowAttempt: (key, minutes, maximum) => rpc('allow_voting_attempt', {
      p_key: key, p_window: Math.floor(Date.now() / (minutes * 60000)), p_maximum: maximum,
    }),
    cast: (key, ward, unit, party) => rpc('cast_verified_ballot', {
      p_phone_key: key, p_ward: ward, p_unit: unit, p_party: party,
    }),
  };
}
