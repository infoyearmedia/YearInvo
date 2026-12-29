/**
 * POST /api/send-team-invite — sends a team invitation email via Resend.
 *
 * Auth: caller must send their Supabase session JWT as
 * `Authorization: Bearer <token>`; it is validated against Supabase Auth
 * before anything is sent, so this endpoint cannot be used as an open
 * mail relay.
 *
 * Requires RESEND_API_KEY in the Vercel project environment. Without it
 * the endpoint returns 501 { error: 'email_not_configured' } and the UI
 * falls back to the shareable invitation link.
 */

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://khntourzpzwyshnlpvak.supabase.co';

// Public publishable/anon key (same one shipped in the browser bundle);
// only used as the apikey header when validating the caller's JWT.
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_aDPenfJvqhRM_R3kFy3_0w_9CyLRJDC';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const clean = (value: unknown, max = 200): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Per-user rate limit (audit Medium 6): a logged-in user must not be
 * able to spray YearInvo-branded mail at arbitrary addresses.
 * Caps: 10 invites per user per hour, 30 per user per day, and no
 * more than 3 invites to the same recipient per user per day.
 *
 * Serverless caveat: this is in-memory state on a single function
 * instance. Vercel may run several instances and recycles them, so
 * the effective cap is per-instance and resets on cold start — a
 * basic abuse brake, not a hard guarantee. A durable limit needs a
 * shared store (e.g. a Supabase table / Upstash) checked here.
 */
const RATE_LIMITS = [
  { windowMs: 60 * 60 * 1000, max: 10 }, // per user per hour
  { windowMs: 24 * 60 * 60 * 1000, max: 30 }, // per user per day
];
const RECIPIENT_DAILY_MAX = 3;
const sendLog = new Map<string, number[]>(); // userId -> send timestamps
const recipientLog = new Map<string, number[]>(); // `${userId}:${to}` -> timestamps

function prune(map: Map<string, number[]>, key: string, cutoff: number): number[] {
  const kept = (map.get(key) || []).filter((t) => t > cutoff);
  if (kept.length) map.set(key, kept);
  else map.delete(key);
  return kept;
}

/** Returns seconds to wait, or 0 when the send is allowed. Records
 * nothing — call recordInviteSend only after a successful send, so
 * failed sends do not burn the quota. */
function inviteRateLimitRetryAfter(userId: string, to: string): number {
  const now = Date.now();
  const dayAgo = now - 24 * 60 * 60 * 1000;
  const userSends = prune(sendLog, userId, dayAgo);
  for (const { windowMs, max } of RATE_LIMITS) {
    const inWindow = userSends.filter((t) => t > now - windowMs);
    if (inWindow.length >= max) {
      return Math.max(1, Math.ceil((inWindow[0] + windowMs - now) / 1000));
    }
  }
  const recipientSends = prune(recipientLog, `${userId}:${to}`, dayAgo);
  if (recipientSends.length >= RECIPIENT_DAILY_MAX) {
    return Math.max(1, Math.ceil((recipientSends[0] + 24 * 60 * 60 * 1000 - now) / 1000));
  }
  // Opportunistic cleanup so the maps cannot grow without bound.
  if (sendLog.size > 1000) {
    for (const key of [...sendLog.keys()]) prune(sendLog, key, dayAgo);
    for (const key of [...recipientLog.keys()]) prune(recipientLog, key, dayAgo);
  }
  return 0;
}

function recordInviteSend(userId: string, to: string): void {
  const now = Date.now();
  sendLog.set(userId, [...(sendLog.get(userId) || []), now]);
  const key = `${userId}:${to}`;
  recipientLog.set(key, [...(recipientLog.get(key) || []), now]);
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method_not_allowed' });
  }

  const authHeader = String(req.headers?.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  // Validate the caller's Supabase JWT.
  let caller: any = null;
  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userRes.ok) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    caller = await userRes.json();
  } catch {
    return res.status(502).json({ error: 'auth_check_failed' });
  }
  if (!caller?.id) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};
  const to = clean(body.to, 254).toLowerCase();
  const storeName = clean(body.storeName) || 'YearInvo Store';
  const inviterName = clean(body.inviterName) || 'Store Owner';
  const role = clean(body.role, 60) || 'Team Member';
  const inviteLink = clean(body.inviteLink, 500);

  if (!EMAIL_RE.test(to)) {
    return res.status(400).json({ error: 'invalid_email' });
  }
  if (!inviteLink.startsWith('https://yearinvo.store/')) {
    return res.status(400).json({ error: 'invalid_invite_link' });
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return res.status(501).json({ error: 'email_not_configured' });
  }

  const retryAfter = inviteRateLimitRetryAfter(String(caller.id), to);
  if (retryAfter > 0) {
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'rate_limited', retryAfterSeconds: retryAfter });
  }

  const safeStore = escapeHtml(storeName);
  const safeInviter = escapeHtml(inviterName);
  const safeRole = escapeHtml(role);
  const safeLink = escapeHtml(inviteLink);

  const html = `<!doctype html>
<html lang="bn">
<body style="margin:0;padding:0;background:#0b0b0f;font-family:'Hind Siliguri',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b0f;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#14141c;border:1px solid #262633;border-radius:20px;padding:36px 32px;">
        <tr><td style="color:#ff5c01;font-size:22px;font-weight:800;">YearInvo</td></tr>
        <tr><td style="color:#ffffff;font-size:24px;font-weight:800;padding-top:18px;line-height:1.35;">
          ${safeStore}-এ টিমে যোগ দেওয়ার আমন্ত্রণ
        </td></tr>
        <tr><td style="color:#c9c9d4;font-size:15px;line-height:1.7;padding-top:12px;">
          ${safeInviter} আপনাকে <strong style="color:#ffffff;">${safeStore}</strong>-এর টিমে
          <strong style="color:#ff5c01;">${safeRole}</strong> হিসেবে যোগ দিতে আমন্ত্রণ জানিয়েছেন।
          নিচের বাটনে ক্লিক করে আমন্ত্রণ গ্রহণ করুন। লিংকটি ৭ দিন পর্যন্ত কার্যকর থাকবে।
        </td></tr>
        <tr><td style="color:#c9c9d4;font-size:15px;line-height:1.7;padding-top:10px;">
          ${safeInviter} has invited you to join <strong style="color:#ffffff;">${safeStore}</strong>
          as <strong style="color:#ff5c01;">${safeRole}</strong> on YearInvo.
          Click the button below to accept. The link stays valid for 7 days.
        </td></tr>
        <tr><td align="center" style="padding-top:26px;">
          <a href="${safeLink}" style="display:inline-block;background:#ff5c01;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;padding:14px 34px;border-radius:12px;">
            আমন্ত্রণ গ্রহণ করুন / Accept Invitation
          </a>
        </td></tr>
        <tr><td style="color:#8a8a99;font-size:12px;line-height:1.6;padding-top:24px;word-break:break-all;">
          বাটন কাজ না করলে এই লিংকটি ব্রাউজারে খুলুন / If the button does not work, open this link:<br/>
          <a href="${safeLink}" style="color:#ff8a4c;">${safeLink}</a>
        </td></tr>
        <tr><td style="color:#666674;font-size:12px;padding-top:20px;border-top:1px solid #262633;">
          আপনি এই আমন্ত্রণ আশা না করলে মেইলটি উপেক্ষা করুন। / If you were not expecting this invitation, you can ignore this email.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    `${storeName}-এ টিমে যোগ দেওয়ার আমন্ত্রণ`,
    `${inviterName} আপনাকে ${storeName}-এর টিমে ${role} হিসেবে যোগ দিতে আমন্ত্রণ জানিয়েছেন।`,
    '',
    `${inviterName} has invited you to join ${storeName} as ${role} on YearInvo.`,
    `Accept the invitation (valid for 7 days): ${inviteLink}`,
  ].join('\n');

  try {
    const sendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'YearInvo <support@yearinvo.store>',
        to: [to],
        subject: `${storeName} — টিমে যোগ দেওয়ার আমন্ত্রণ / Team Invitation`,
        html,
        text,
      }),
    });
    if (!sendRes.ok) {
      const detail = await sendRes.text().catch(() => '');
      console.error('[send-team-invite] Resend error', sendRes.status, detail.slice(0, 500));
      return res.status(502).json({ error: 'email_send_failed' });
    }
    const sent = await sendRes.json().catch(() => ({}));
    recordInviteSend(String(caller.id), to);
    return res.status(200).json({ ok: true, id: sent?.id || null });
  } catch (err) {
    console.error('[send-team-invite] send failed', err);
    return res.status(502).json({ error: 'email_send_failed' });
  }
}

function safeParse(value: string): Record<string, unknown> {
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}
