import type { APIRoute } from 'astro';
import { createClient } from '@supabase/supabase-js';
import { isPreviewDeployment } from '../../../lib/deployEnv';
import { handleFormationIntake } from '../../../lib/formationIntake.server.mjs';
import { sendFormationNotifications } from '../../../lib/formationNotify.server.mjs';
import { FORMATION_NOTICE_VERSION } from '../../../lib/formationNotice.mjs';

export const prerender = false;
export const POST: APIRoute = async ({ request, clientAddress }) => {
  // Preview writes are intercepted by the existing global middleware.
  // Never connect a preview to the live intake. Explicit release flag required.
  const enabled = !isPreviewDeployment() &&
    import.meta.env.VERCEL_ENV === 'production' &&
    import.meta.env.FORMATION_INTAKE_ENABLED === 'true';
  const unavailable = () => new Response(JSON.stringify({ok:false,error:'NOT_AVAILABLE'}), {
    status:503,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
  });
  if (!enabled) return unavailable();
  const url = import.meta.env.FORMATION_SUPABASE_URL;
  const key = import.meta.env.FORMATION_SUPABASE_SERVER_KEY;
  if (!url || !key) return unavailable();
  try {
    const db = createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    return await handleFormationIntake(request, {
      enabled, clientIp: clientAddress,
      secret: import.meta.env.FORMATION_RATE_SECRET,
      noticeVersion: FORMATION_NOTICE_VERSION,
      store: async (params: Record<string, string>) => {
        const {data,error} = await db.rpc('formation_intake_submit',params);
        if (error) throw new Error('intake store unavailable');
        return data;
      },
      // Real email only with a second explicit flag, on top of the intake flag.
      notify: (req: Record<string, string>) => sendFormationNotifications(req, {
        enabled: import.meta.env.FORMATION_NOTIFICATIONS_ENABLED === 'true',
        apiKey: import.meta.env.RESEND_API_KEY,
        from: import.meta.env.MAIL_FROM,
        internalTo: import.meta.env.FORMATION_NOTIFY_TO || import.meta.env.MAIL_TO,
        replyTo: import.meta.env.FORMATION_REPLY_TO,
        crmUrl: import.meta.env.FORMATION_CRM_URL,
        record: async (internal: string, confirmation: string, error: string) => {
          await db.rpc('formation_intake_record_notification', {
            p_course: req.course, p_email: req.email, p_internal: internal, p_confirmation: confirmation, p_error: error,
          });
        },
      }),
    });
  } catch { return unavailable(); }
};
