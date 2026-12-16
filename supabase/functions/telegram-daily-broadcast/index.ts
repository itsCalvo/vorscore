import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const TZ = "Africa/Nairobi";
const CHAT_ID = "-1002219891934";
const WEBSITE = "https://itscalvo.github.io/vorscore/";
const ARCHIVE = "https://itscalvo.github.io/vorscore/archive.html";
const MAX_MODEL_AGE_HOURS = 72;
const MAX_DATA_AGE_DAYS = 4;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function esc(v: unknown) {
  return String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function dateNairobi(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function previousDate(date: string) {
  const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10);
}
function timeEAT(v: string | null) {
  if (!v) return "Time TBC";
  const d = new Date(v); if (Number.isNaN(d.getTime())) return "Time TBC";
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d) + " EAT";
}
async function currentFeedFresh(admin: any) {
  const q = await admin.from("football_charts_matches").select("fetched_at")
    .not("fetched_at", "is", null).order("fetched_at", { ascending: false }).limit(1).maybeSingle();
  if (q.error) throw q.error;
  const fetchedAt = Date.parse(q.data?.fetched_at || "");
  const ageHours = Number.isFinite(fetchedAt) ? Math.max(0, (Date.now() - fetchedAt) / 3600000) : null;
  return { fresh: ageHours !== null && ageHours <= 36, age_hours: ageHours === null ? null : Number(ageHours.toFixed(1)) };
}
function isFreshPick(p: any, now = new Date()) {
  const computed = Date.parse(p.model_computed_at || "");
  const through = Date.parse(String(p.model_data_through || "") + "T00:00:00Z");
  if (!Number.isFinite(computed) || !Number.isFinite(through)) return false;
  const modelAge = Math.max(0, (now.getTime() - computed) / 3600000);
  const today = dateNairobi(now);
  const dataAge = Math.floor((Date.parse(today + "T00:00:00Z") - through) / 86400000);
  return modelAge <= MAX_MODEL_AGE_HOURS && dataAge >= 0 && dataAge <= MAX_DATA_AGE_DAYS;
}
function confidence10(v: unknown) {
  const n = Number(v); return Number.isFinite(n) ? (n / 10).toFixed(1) + "/10" : "N/A";
}
async function recordTelegramAttempt(db: any, input: any) {
  try {
    let attempt = 1;
    if (input.correlation_key) {
      const prior = await db.from("telegram_delivery_attempts").select("attempt_number").eq("correlation_key", input.correlation_key).order("attempt_number", { ascending: false }).limit(1).maybeSingle();
      if (!prior.error && prior.data?.attempt_number) attempt = Number(prior.data.attempt_number) + 1;
    }
    const { error } = await db.from("telegram_delivery_attempts").insert({
      publisher: input.publisher, slot: input.slot, destination_chat_id: String(input.chat_id), destination_label: input.destination_label,
      status: input.status, message_id: input.message_id ?? null, error_code: input.error_code ?? null,
      error_description: input.error_description ? String(input.error_description).slice(0, 500) : null,
      response_summary: input.response_summary || {}, message_preview: String(input.message || "").replace(/<[^>]*>/g, "").slice(0, 240),
      correlation_key: input.correlation_key || null, attempt_number: attempt, duration_ms: input.duration_ms ?? null,
      sent_at: input.status === "sent" ? new Date().toISOString() : null
    });
    if (error) console.error("Telegram delivery log insert failed", error.message);
  } catch (error) { console.error("Telegram delivery logger failed", String(error)); }
}
async function sendTelegramLogged(db: any, token: string, chatId: string, destinationLabel: string, message: string, meta: any, extra: Record<string, unknown> = {}) {
  const started = Date.now(); let logged = false;
  const record = async (status: string, response: any, errorDescription?: string) => recordTelegramAttempt(db, {
    publisher: meta.publisher, slot: meta.slot, chat_id: chatId, destination_label: destinationLabel, status,
    message_id: response?.result?.message_id ?? null, error_code: response?.error_code ?? null,
    error_description: errorDescription || response?.description || null,
    response_summary: response ? { ok: response.ok === true, error_code: response.error_code ?? null, description: response.description ?? null, message_id: response.result?.message_id ?? null, telegram_date: response.result?.date ?? null } : {},
    message, correlation_key: meta.correlation_key, duration_ms: Date.now() - started
  });
  try {
    const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: "HTML", disable_web_page_preview: true, ...extra })
    });
    let data: any = null; try { data = await response.json(); } catch { data = null; }
    if (!response.ok || !data?.ok) {
      await record("failed", data, String(data?.description || ("HTTP " + response.status))); logged = true;
      throw new Error("Telegram sendMessage failed: " + String(data?.description || response.status));
    }
    await record("sent", data); logged = true; return data.result || {};
  } catch (error) {
    if (!logged) await record("failed", null, String(error));
    throw error;
  }
}
async function sendTelegram(admin: any, token: string, message: string, slot: string, date: string, botLink?: string) {
  const extra: Record<string, unknown> = {};
  if (botLink) extra.reply_markup = { inline_keyboard: [[{ text: "💎 OPEN VORSCORE BOT · VIP OPTIONS", url: botLink }]] };
  const result = await sendTelegramLogged(admin, token, CHAT_ID, "Public channel", message,
    { publisher: "telegram-daily-broadcast", slot, correlation_key: "public:" + date + ":" + slot }, extra);
  return result.message_id ?? null;
}
async function botDeepLink(token: string) {
  const r = await fetch("https://api.telegram.org/bot" + token + "/getMe");
  const data = await r.json();
  if (!r.ok || !data.ok || !data.result?.username) throw new Error("Could not resolve VorScore bot username.");
  return "https://t.me/" + data.result.username + "?start=channel";
}
async function claimSlot(admin: any, date: string, slot: string) {
  const { error } = await admin.from("group_updates").insert({ update_date: date, update_type: "telegram_" + slot });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw error;
}
async function releaseSlot(admin: any, date: string, slot: string) {
  await admin.from("group_updates").delete().eq("update_date", date).eq("update_type", "telegram_" + slot);
}
function line(p: any, i: number) {
  return "<b>" + (i + 1) + ". " + esc(p.home_team) + " vs " + esc(p.away_team) + "</b>\n   🎯 " +
    esc(p.label || p.selection || p.market) + " · <b>" + confidence10(p.confidence) + "</b> · " + timeEAT(p.kickoff_at);
}
async function resultsMessage(admin: any, token: string, date: string) {
  const send = (message: string) => sendTelegram(admin, token, message, "results", date);
  const yesterday = previousDate(date);
  const q = await admin.from("daily_prediction_picks")
    .select("id,prediction_date,market_key,home_team,away_team,label,selection,result_status,final_home_score,final_away_score,match_date")
    .eq("prediction_date", yesterday).order("market_key", { ascending: true });
  if (q.error) throw q.error;
  const rows = q.data || [];
  if (!rows.length) {
    await send( "📊 <b>VORSCORE · YESTERDAY'S RESULTS</b>\n\nNo published predictions were recorded for " + esc(yesterday) + ".");
    return { yesterday, picks: 0, settled: 0 };
  }
  const settled = rows.filter((p: any) => ["won", "win", "lost", "loss", "void"].includes(String(p.result_status).toLowerCase()));
  const pending = rows.length - settled.length;
  const wins = settled.filter((p: any) => ["won", "win"].includes(String(p.result_status).toLowerCase())).length;
  const losses = settled.filter((p: any) => ["lost", "loss"].includes(String(p.result_status).toLowerCase())).length;
  const voids = settled.filter((p: any) => String(p.result_status).toLowerCase() === "void").length;

  const fh = await admin.from("telegram_daily_featured_picks").select("pick_id,selection_snapshot").eq("prediction_date", yesterday).maybeSingle();
  if (fh.error) throw fh.error;
  let bod = "⚡ <b>BET OF THE DAY:</b> No saved featured-pick record for this date. Daily tracking starts with today's broadcast.";
  if (fh.data?.pick_id) {
    const p = rows.find((x: any) => x.id === fh.data.pick_id);
    if (p) {
      const st = String(p.result_status).toLowerCase();
      const verdict = ["won", "win"].includes(st) ? "✅ WON" : ["lost", "loss"].includes(st) ? "❌ LOST" : st === "void" ? "➖ VOID" : "⏳ PENDING";
      bod = "⚡ <b>BET OF THE DAY:</b> " + verdict + "\n" + esc(p.home_team) + " vs " + esc(p.away_team) + " · " + esc(p.label || p.selection) +
        (p.final_home_score !== null ? " · " + p.final_home_score + "-" + p.final_away_score : "");
    }
  }
  function marketStat(key: string, title: string) {
    const group = rows.filter((p: any) => p.market_key === key);
    const w = group.filter((p: any) => ["won", "win"].includes(String(p.result_status).toLowerCase())).length;
    const l = group.filter((p: any) => ["lost", "loss"].includes(String(p.result_status).toLowerCase())).length;
    const n = w + l;
    const rate = n ? (w / n * 100).toFixed(1) + "%" : "Not available";
    const pend = group.filter((p: any) => String(p.result_status).toLowerCase() === "pending").length;
    return title + ": <b>" + w + "/" + n + "</b> · " + rate + (pend ? " · " + pend + " pending" : "");
  }
  const acc = await admin.from("daily_accumulators").select("title,result_status")
    .eq("prediction_date", yesterday).eq("product_key", "high_five").eq("publication_status", "published").maybeSingle();
  if (acc.error) throw acc.error;
  const hf = acc.data ? "🔥 <b>HIGH FIVE:</b> " + esc(String(acc.data.result_status || "pending").toUpperCase()) : "🔥 <b>HIGH FIVE:</b> No approved High Five publication recorded.";
  const fullySettled = pending === 0;
  const headline = fullySettled
    ? "📈 <b>Settled picks:</b> " + wins + " won · " + losses + " lost · " + voids + " void"
    : "⏳ <b>Results still being verified:</b> " + settled.length + "/" + rows.length + " settled · " + pending + " pending";
  const rate = fullySettled
    ? "Overall settled win rate: <b>" + (wins + losses ? (wins / (wins + losses) * 100).toFixed(1) + "%" : "N/A") + "</b> (voids excluded)"
    : "Win rates are withheld until all published picks are settled. Pending matches are not counted as losses.";
  const message = [
    "📊 <b>VORSCORE | RESULTS · " + esc(yesterday) + "</b>", "", bod, "",
    "🏆 <b>STRAIGHT WINS</b>", marketStat("straight-wins", "Correct"), "",
    "⚽ <b>GG · BOTH TEAMS TO SCORE</b>", marketStat("btts", "Correct"), "",
    hf, "", headline, rate, "",
    "Wins and losses are both included. Pending and void selections are never counted as wins.",
    "18+ only · Bet responsibly.",
  ].join("\n");
  await send( message);
  return { yesterday, picks: rows.length, settled: settled.length, pending, wins, losses, voids };
}
async function betOfDay(admin: any, token: string, date: string) {
  const send = (message: string) => sendTelegram(admin, token, message, "bet_of_day", date);
  const feed = await currentFeedFresh(admin);
  if (!feed.fresh) {
    await send( "🌅 <b>VORSCORE | BET OF THE DAY</b>\n\nThe fixture feed is stale. No outdated selection will be promoted.");
    return { sent: true, reason: "Stale fixture feed.", feed_age_hours: feed.age_hours };
  }
  const q = await admin.from("daily_prediction_picks")
    .select("id,prediction_date,kickoff_at,league,home_team,away_team,market,selection,label,probability,confidence,model_computed_at,model_data_through")
    .eq("prediction_date", date).order("confidence", { ascending: false }).order("probability", { ascending: false });
  if (q.error) throw q.error;
  const freshRows = (q.data || []).filter((p: any) => isFreshPick(p));
  if (!freshRows.length) {
    await send( "🌅 <b>VORSCORE | BET OF THE DAY</b>\n\nNo fresh model-backed selection is available today. We will not promote an outdated prediction.");
    return { sent: true, reason: "No fresh model-backed picks." };
  }
  const cfg = await admin.from("homepage_featured_pick").select("pick_id,prediction_date").eq("id", 1).maybeSingle();
  if (cfg.error) throw cfg.error;
  let featured = cfg.data?.prediction_date === date && cfg.data?.pick_id ? freshRows.find((p: any) => p.id === cfg.data.pick_id) : null;
  const mode = featured ? "ADMIN SELECTED" : "MODEL RANKED";
  if (!featured) featured = freshRows[0];
  const message = [
    "🌅 <b>GOOD MORNING, VORSCORE FAMILY!</b>",
    "A new day, a fresh fixture list. Here is today's featured selection.", "",
    "⚡ <b>VORSCORE | BET OF THE DAY</b>",
    "📅 " + esc(date) + " · " + mode, "",
    "<b>" + esc(featured.home_team) + " vs " + esc(featured.away_team) + "</b>",
    "🏆 " + esc(featured.league || "Football"),
    "🎯 " + esc(featured.label || featured.selection || featured.market),
    "📊 Confidence: <b>" + confidence10(featured.confidence) + "</b>",
    "🕒 Kick-off: " + timeEAT(featured.kickoff_at), "",
    "Predictions are estimates, not guarantees. 18+ only. Bet responsibly.",
  ].join("\n");
  await send( message);
  const snap = await admin.from("telegram_daily_featured_picks").insert({
    prediction_date: date, pick_id: featured.id,
    selection_snapshot: { home_team: featured.home_team, away_team: featured.away_team, label: featured.label || featured.selection || featured.market, confidence: featured.confidence, kickoff_at: featured.kickoff_at, mode },
  });
  if (snap.error && snap.error.code !== "23505") throw snap.error;
  return { sent: true, pick_id: featured.id, mode, fresh_candidates: freshRows.length };
}
async function freePicks(admin: any, token: string, date: string) {
  const send = (message: string) => sendTelegram(admin, token, message, "free_picks", date);
  const feed = await currentFeedFresh(admin);
  const q = await admin.from("daily_prediction_picks").select("id,kickoff_at,league,home_team,away_team,market_key,market,selection,label,confidence,probability,model_computed_at,model_data_through")
    .eq("prediction_date", date).in("market_key", ["straight-wins", "btts"])
    .order("confidence", { ascending: false }).order("probability", { ascending: false });
  if (q.error) throw q.error;
  const rows = feed.fresh ? (q.data || []).filter((p: any) => isFreshPick(p)) : [];
  const straight = rows.filter((p: any) => p.market_key === "straight-wins").slice(0, 5);
  const btts = rows.filter((p: any) => p.market_key === "btts").slice(0, 5);
  const section = (title: string, group: any[]) => group.length
    ? "<b>" + title + "</b>\n" + group.map(line).join("\n\n")
    : "<b>" + title + "</b>\nNo eligible published selections today.";
  await send( [
    "⚽ <b>VORSCORE | TODAY'S FREE PICKS</b>",
    feed.fresh
      ? "📅 " + esc(date) + " · Top selections ranked by confidence"
      : "⚠️ Fixture feed stale (" + esc(feed.age_hours ?? "unknown") + "h). No outdated picks are published.", "",
    section("🏆 STRAIGHT WINS", straight), "",
    section("⚽ GG · BOTH TEAMS TO SCORE", btts), "",
    "Confidence is displayed out of 10. Estimates, not guarantees. 18+ only.",
  ].join("\n"));
  return { straight: straight.length, btts: btts.length };
}
async function highFive(admin: any, token: string, date: string) {
  const send = (message: string) => sendTelegram(admin, token, message, "high_five", date);
  const q = await admin.from("daily_accumulators").select("title,selections,combined_odds,target_odds,result_status")
    .eq("prediction_date", date).eq("product_key", "high_five").eq("publication_status", "published").maybeSingle();
  if (q.error) throw q.error;
  const a = q.data;
  if (!a) {
    await send( "🔥 <b>VORSCORE | HIGH FIVE</b>\n\nNo approved High Five accumulator has been published for " + esc(date) + ". We will not manufacture a slip or substitute unapproved selections.");
    return { sent: false, reason: "No approved High Five record." };
  }
  const legs = Array.isArray(a.selections) ? a.selections : [];
  const formatted = legs.map((s: any, i: number) => "<b>" + (i + 1) + ".</b> " +
    esc([s.home_team, s.away_team].filter(Boolean).join(" vs ") || s.fixture || s.match || "Fixture") +
    "\n   🎯 " + esc(s.label || s.selection || s.market || s.pick || "Selection"));
  const odds = a.combined_odds != null ? "\n📈 Combined odds: <b>" + esc(a.combined_odds) + "</b>" :
    a.target_odds != null ? "\n🎯 Target odds: <b>" + esc(a.target_odds) + "</b>" : "";
  await send( ["🔥 <b>VORSCORE | HIGH FIVE</b>", "📅 " + esc(date), "", esc(a.title || "Today's approved High Five"), "", ...formatted, odds, "", "All selections must win. No guaranteed outcomes. 18+ only."].join("\n"));
  return { sent: true, legs: legs.length };
}
async function cta(admin: any, token: string, botLink: string, date: string) {
  const send = (message: string, link?: string) => sendTelegram(admin, token, message, "cta", date, link);
  const message = [
    "📊 <b>MORE FREE PREDICTIONS</b>",
    "Explore the full VorScore board for today's other markets:",
    WEBSITE, ARCHIVE, "",
    "💎 <b>READY TO EXPLORE VIP?</b>",
    "Open our private Telegram bot, tap VIP and review the available packages. Subscription requests are handled by the VorScore team; access follows confirmation.",
    "",
    "No guaranteed wins. Past performance does not guarantee future results. 18+ only.",
  ].join("\n");
  await send( message, botLink);
  return { sent: true, bot_link: botLink };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: true, service: "VorScore Telegram Scheduled Publisher", destination: CHAT_ID });
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("VOR_SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!url || !key || !token) return json({ ok: false, error: "Missing server configuration." }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const auth = await admin.rpc("verify_vorscore_cron_secret", { candidate: req.headers.get("x-cron-secret") });
  if (auth.error || auth.data !== true) return json({ ok: false, error: "Unauthorized." }, 401);
  let body: any = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: "A JSON slot is required." }, 400); }
  const slot = String(body?.slot || "");
  const allowed = ["results", "bet_of_day", "free_picks", "high_five", "cta", "test"];
  if (!allowed.includes(slot)) return json({ ok: false, error: "Invalid slot.", allowed_slots: allowed }, 400);
  const date = dateNairobi();
  if (slot === "test") {
    const message_id = await sendTelegram(admin, token, "🧪 <b>VORSCORE TEST</b>\n\nPublic channel delivery is working. This is a test message; no action is needed.", "test", date);
    return json({ ok: true, sent: true, date, slot, destination: CHAT_ID, message_id });
  }
  const claimed = await claimSlot(admin, date, slot);
  if (!claimed) return json({ ok: true, sent: false, reason: "This slot was already claimed today.", date, slot });
  try {
    let result: any;
    if (slot === "results") result = await resultsMessage(admin, token, date);
    else if (slot === "bet_of_day") result = await betOfDay(admin, token, date);
    else if (slot === "free_picks") result = await freePicks(admin, token, date);
    else if (slot === "high_five") result = await highFive(admin, token, date);
    else result = await cta(admin, token, await botDeepLink(token), date);
    return json({ ok: true, sent: true, date, slot, result });
  } catch (error) {
    await releaseSlot(admin, date, slot);
    console.error("VorScore scheduled publisher failed", slot, String(error));
    return json({ ok: false, date, slot, error: String(error) }, 502);
  }
});