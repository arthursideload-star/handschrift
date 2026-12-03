// Supabase Edge Function "delete-account" (Deno). Deletes the calling user:
// their public.fonts row and the auth user. Called from the account dialog via
// supabase.functions.invoke('delete-account') with the user's JWT.
// Deploy: supabase functions deploy delete-account   (keep "Verify JWT" on)
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED = ['https://deinehandschrift.com', 'https://www.deinehandschrift.com'];
const isDev = (o: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const ok = ALLOWED.includes(origin) || isDev(origin);
  return {
    'access-control-allow-origin': ok ? origin : ALLOWED[0],
    'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'Origin',
  };
}

const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'Method not allowed' });

  const origin = req.headers.get('origin');
  if (origin && !ALLOWED.includes(origin) && !isDev(origin)) return json(req, 403, { error: 'Origin not allowed' });

  const authorization = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+/i.test(authorization)) return json(req, 401, { error: 'Not signed in' });

  const url = Deno.env.get('SUPABASE_URL')!;
  // 1. Who is calling? Verify the JWT with the user's own client.
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
  const { data, error } = await asUser.auth.getUser();
  if (error || !data?.user) return json(req, 401, { error: 'Not signed in' });
  const id = data.user.id;

  // 2. Delete with the service role: data row first, then the account.
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const del = await admin.from('fonts').delete().eq('user_id', id);
  if (del.error) {
    console.error('delete fonts failed', del.error.message);
    return json(req, 500, { error: 'Could not delete data' });
  }
  const { error: userErr } = await admin.auth.admin.deleteUser(id);
  if (userErr) {
    console.error('deleteUser failed', userErr.message);
    return json(req, 500, { error: 'Could not delete account' });
  }
  return json(req, 200, { ok: true });
});
