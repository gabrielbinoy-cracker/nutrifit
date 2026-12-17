const C = window.NUTRIFIT_CONFIG, KEY = 'nutrifit.session';
let session = null;
try { session = JSON.parse(localStorage.getItem(KEY)); } catch {}
function store(s) {
  session = s && s.access_token ? { ...s, expires_at: s.expires_at || Math.floor(Date.now()/1000) + (s.expires_in || 3600) } : null;
  try { session ? localStorage.setItem(KEY, JSON.stringify(session)) : localStorage.removeItem(KEY); } catch {}
}
async function http(path, { method = 'GET', body, headers = {}, token } = {}) {
  const res = await fetch(C.SUPABASE_URL + path, { method,
    // New publishable keys go only in `apikey`; Authorization carries the signed-in user's token.
    headers: { apikey: C.SUPABASE_KEY, ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw Object.assign(new Error(data?.msg || data?.error_description || data?.message || data?.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}
let refreshing = null;
async function token() {
  if (!session) throw new Error('Please log in again.');
  if (session.expires_at - 60 > Date.now()/1000) return session.access_token;
  refreshing ||= http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
    .then(store).catch(e => { if (e.status >= 400 && e.status < 500) { store(null); location.reload(); } throw e; })
    .finally(() => refreshing = null);
  await refreshing; return session.access_token;
}
const authed = async (path, o = {}) => http(path, { ...o, token: await token() });
const here = () => location.origin + location.pathname;

export const auth = {
  get user() { return session?.user || null; },
  // Google only. Supabase sends the visitor to Google and back with the session in the URL.
  google() { location.assign(`${C.SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(here())}`); },
  async signOut() { try { await authed('/auth/v1/logout', { method: 'POST' }); } catch {} store(null); },
  // Completes the return from Google
  async fromUrl() {
    const p = new URLSearchParams(location.hash.slice(1));
    const failed = p.get('error_description') || new URLSearchParams(location.search).get('error_description');
    if (failed) { history.replaceState(null, '', here()); throw Object.assign(new Error(failed), { signIn: true }); }
    if (!p.get('access_token')) return;
    store(Object.fromEntries(p));
    history.replaceState(null, '', here());
    session.user = await authed('/auth/v1/user'); store(session);
  }
};
const R = t => '/rest/v1/' + t;
export const db = {
  select: (t, q = '') => authed(`${R(t)}?select=*${q && '&' + q}`),
  insert: (t, rows) => authed(R(t), { method: 'POST', body: rows, headers: { Prefer: 'return=representation' } }),
  upsert: (t, rows, on) => authed(`${R(t)}?on_conflict=${on}`, { method: 'POST', body: rows, headers: { Prefer: 'resolution=merge-duplicates,return=representation' } }),
  update: (t, q, body) => authed(`${R(t)}?${q}`, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }),
  remove: (t, q) => authed(`${R(t)}?${q}`, { method: 'DELETE' })
};
export const fn = (name, body) => authed('/functions/v1/' + name, { method: 'POST', body });
