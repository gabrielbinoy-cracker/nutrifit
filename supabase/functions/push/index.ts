// Sends due reminders. Called every 5 minutes by cron.sql.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET. Deploy with --no-verify-jwt.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Works with Supabase's new key variables and the older ones.
const key = (set: string, legacy: string) => { const v = Deno.env.get(set); return v ? JSON.parse(v).default : Deno.env.get(legacy)!; };

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("forbidden", { status: 403 });
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT")!, Deno.env.get("VAPID_PUBLIC_KEY")!, Deno.env.get("VAPID_PRIVATE_KEY")!);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, key("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"));
  const { data: users, error } = await sb.from("user_preferences").select("*").not("push_subscription", "is", null);
  if (error) return new Response(error.message, { status: 500 });
  let sent = 0;
  for (const u of users ?? []) {
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: u.timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date()).map((x) => [x.type, x.value]));
      const day = `${p.year}-${p.month}-${p.day}`, now = +p.hour * 60 + +p.minute;
      const due = [...u.water_reminders.map((r: any) => ({ ...r, body: `${r.label} water reminder`, url: "./#hydration" })),
        ...u.skin_reminders.map((r: any) => ({ ...r, body: `${r.label} skin care routine`, url: "./#skin" }))]
        .filter((r) => { const [h, m] = r.time.split(":").map(Number), late = now - (h * 60 + m); return r.on && late >= 0 && late < 10; });
      for (const r of due) {
        const { error: dup } = await sb.from("push_sent").insert({ user_id: u.user_id, day, reminder_id: r.id });
        if (dup) continue;
        await webpush.sendNotification(u.push_subscription, JSON.stringify({ title: "NutriFit", body: r.body, url: r.url }));
        sent++;
      }
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("user_preferences").update({ push_subscription: null }).eq("user_id", u.user_id);
      else console.error(e);
    }
  }
  return new Response(JSON.stringify({ sent }));
});
