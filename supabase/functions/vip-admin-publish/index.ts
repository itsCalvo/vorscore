import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const VIP_CHANNEL_ID = "-1005905821613";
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
const TZ = "Africa/Nairobi";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" }
  });
}
function esc(v: unknown) {
  return String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function eatDate() {
  return new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
function formatKickoff(v: string) {
  if (!v) return "Kickoff TBC";
  return new Intl.DateTimeFormat("en-GB",{timeZone:TZ,weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(v))+" EAT";
}
function validate(product: string, legs: any[]) {
  if (!Array.isArray(legs)) throw new Error("Selections must be an array.");
  if (product === "vip_doubles") {
    if (legs.length !== 3) throw new Error("VIP Double requires exactly three selections.");
    const homes = legs.filter(x => x.selection === "HOME" && x.market_key === "straight-wins");
    const overs = legs.filter(x => x.selection === "OVER_1_5" && x.market_key === "over-1.5");
    if (homes.length !== 2 || overs.length !== 1) throw new Error("VIP Double must contain two HOME wins and one Over 1.5 selection.");
  } else if (product === "vip_rollover") {
    if (legs.length < 1 || legs.length > 3) throw new Error("VIP Rollover requires one to three selections.");
    if (legs.some(x => x.selection !== "OVER_1_5" || x.market_key !== "over-1.5")) throw new Error("Rollover selections must all be Over 1.5 Goals.");
  } else throw new Error("Unknown VIP product.");
  for (const leg of legs) {
    if (!leg.home_team || !leg.away_team || !leg.kickoff_at || !Number.isFinite(Date.parse(leg.kickoff_at))) throw new Error("Every selection needs teams and a valid kickoff.");
    if (Date.parse(leg.kickoff_at) <= Date.now()) throw new Error("A selected fixture has already kicked off. Refresh the model feed and remove it.");
    const confidence = Number(leg.confidence);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 100) throw new Error("A selection has an invalid confidence value.");
  }
}
function message(product: string, date: string, legs: any[]) {
  const title = product === "vip_doubles" ? "⚡ <b>VORSCORE</b>  <i>VIP DOUBLE</i>" : "🔁 <b>VORSCORE</b>  <i>VIP ROLLOVER</i>";
  const picks = legs.map((p:any,i:number) =>
    "<b>"+String(i+1).padStart(2,"0")+"  "+esc(p.home_team)+" vs "+esc(p.away_team)+"</b>\n"+
    "🏆 "+esc(p.league || "Football")+"\n"+
    "🕒 "+esc(formatKickoff(p.kickoff_at))+"\n"+
    "🎯 "+esc(p.label || p.market_label || p.selection)+"  <b>"+Number(p.confidence)+"%</b>"
  ).join("\n\n━━━━━━━━━━━━━━\n\n");
  return title+"\n<code>"+esc(date)+"  •  EAT</code>\n\n━━━━━━━━━━━━━━\n\n"+picks+
    "\n\n━━━━━━━━━━━━━━\n🔞 18+  •  Bet responsibly.\n\n<code>AD</code>";
}

async function buildVipPerformanceProof(db:any) {
 const [accs,posts]=await Promise.all([
  db.from("daily_accumulators").select("prediction_date,product_key,result_status")
   .eq("audience","vip").eq("publication_status","published")
   .in("product_key",["vip_doubles","vip_rollover"])
   .order("prediction_date",{ascending:false}).limit(100),
  db.from("telegram_vip_tip_posts").select("prediction_date,product_key")
   .in("post_type",["tips","scheduled_tips"])
   .in("product_key",["vip_doubles","vip_rollover"]).limit(2000)
 ]);
 if(accs.error) throw accs.error;
 if(posts.error) throw posts.error;
 const posted=new Set((posts.data||[]).map((x:any)=>String(x.prediction_date)+"|"+x.product_key));
 const grouped=new Map<string,any>();
 for(const row of accs.data||[]) {
  const key=String(row.prediction_date)+"|"+row.product_key;
  if(!posted.has(key)) continue;
  const date=String(row.prediction_date);
  if(!grouped.has(date)) grouped.set(date,{});
  grouped.get(date)[row.product_key]=String(row.result_status||"pending").toLowerCase();
 }
 const dates=[...grouped.keys()].sort((a,b)=>b.localeCompare(a)).slice(0,4);
 if(!dates.length) return "📊 <b>VIP TRACK RECORD</b>\nNo published VIP results are available yet. Settled results will appear here after verification.";
 const lines=dates.map((date:string)=>{
  const day=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"2-digit",month:"short"}).format(new Date(date+"T12:00:00Z"));
  const row=grouped.get(date);
  const status=(value:string|undefined)=>value==="won"?"✅":value==="lost"?"❌":value==="void"?"➖":"⏳";
  const parts=[];
  if(row.vip_rollover) parts.push("Rollover "+status(row.vip_rollover));
  if(row.vip_doubles) parts.push("Double "+status(row.vip_doubles));
  return "🗓 <b>"+day+"</b>  "+parts.join("  ·  ");
 });
 return "📊 <b>VIP TRACK RECORD · RECENT DAYS</b>\n"+lines.join("\n")+
  "\n\n<code>✅ Won  ·  ❌ Lost  ·  ➖ Void  ·  ⏳ Pending</code>";
}
async function notifyMainGroup(db:any,token:string,date:string,eventKey:string) {
 const groupId="-1002219891934";
 const updateType="vip_odds_updated_"+eventKey;
 const claim=await db.from("group_updates").insert({update_date:date,update_type:updateType}).select("id").single();
 if(claim.error) {
  if(claim.error.code==="23505") return {status:"already_notified"};
  throw claim.error;
 }
 try {
  const proof=await buildVipPerformanceProof(db);
  const text="💎 <b>VORSCORE VIP · ODDS UPDATED</b>\n\n"+
   "Today's VIP selections are now available.\n"+
   "<b>So far, so good. Check the recent record below.</b>\n\n"+
   proof+"\n\n"+
   "Want to see the full VIP feed before subscribing? Claim your free 7-hour trial.\n\n"+
   "🔞 18+  •  Bet responsibly. Results are historical, not guarantees.";
  const reply_markup={inline_keyboard:[
   [{text:"🎁 TRY VIP FREE FOR 7 HOURS",url:"https://t.me/vorscorebot?start=trial"}],
   [{text:"🔥 SUBSCRIBE TO ROLLOVER",url:"https://t.me/vorscorebot?start=rollover"}],
   [{text:"⚡ SUBSCRIBE TO DOUBLE",url:"https://t.me/vorscorebot?start=double"}],
   [{text:"👤 CHAT DIRECTLY WITH ADMIN",url:"tg://user?id=470435987"}]
  ]};
  const sent=await sendTelegramLogged(db,token,groupId,"Public channel",text,{publisher:"vip-admin-publish",slot:"vip_promo",correlation_key:"vip-admin-promo:"+date+":"+eventKey},{reply_markup});
   return {status:"sent",message_id:sent.message_id??null,proof_days:4};
 } catch(error) {
  await db.from("group_updates").delete().eq("update_date",date).eq("update_type",updateType);
  throw error;
 }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return json({ok:true});
  if (req.method !== "POST") return json({ok:false,error:"POST required."},405);
  const url = Deno.env.get("SUPABASE_URL"), serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!url || !serviceKey || !token) return json({ok:false,error:"Server configuration incomplete."},503);
  const authorization = req.headers.get("authorization") || "";
  const accessToken = authorization.replace(/^Bearer\s+/i,"").trim();
  if (!accessToken) return json({ok:false,error:"Admin session required."},401);
  const db = createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:userData,error:userError} = await db.auth.getUser(accessToken);
  const user = userData?.user;
  if (userError || !user || user.app_metadata?.role !== "admin" || user.app_metadata?.admin !== true) {
    return json({ok:false,error:"This account is not authorised to publish VIP tips."},403);
  }
  let body:any;
  try { body = await req.json(); } catch { return json({ok:false,error:"Invalid JSON body."},400); }
  const date = String(body?.date || eatDate());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ok:false,error:"Invalid selection date."},400);
  const products = Array.isArray(body?.products) ? [...new Set(body.products.map((x:any)=>String(x)))] : [];
  if (!products.length || products.some((x:string)=>!["vip_doubles","vip_rollover"].includes(x))) return json({ok:false,error:"Choose VIP Double, VIP Rollover, or both."},400);
  const results:any[] = [];
  for (const product of products) {
    try {
      const q = await db.from("daily_accumulators")
        .select("id,prediction_date,product_key,audience,title,selections,publication_status,result_status,notes")
        .eq("prediction_date",date).eq("product_key",product).maybeSingle();
      if (q.error) throw q.error;
      const acc = q.data;
      if (!acc || acc.audience !== "vip") throw new Error("Save a VIP draft before posting.");
      if (!["draft","published"].includes(acc.publication_status)) throw new Error("This record is not in a publishable state.");
      if (acc.result_status !== "pending") throw new Error("Settled VIP records cannot be reposted.");
      const legs = Array.isArray(acc.selections) ? acc.selections : [];
      validate(product,legs);
      const text = message(product,date,legs);
      const sent = await sendTelegramLogged(db,token,VIP_CHANNEL_ID,"VIP channel",text,{publisher:"vip-admin-publish",slot:"manual_"+product,correlation_key:"vip-admin:"+date+":"+product});
       const now = new Date().toISOString();
      const update = await db.from("daily_accumulators").update({
        publication_status:"published",published_at:now,audience:"vip"
      }).eq("id",acc.id);
      if (update.error) throw update.error;
      const post = await db.from("telegram_vip_tip_posts").upsert({
        prediction_date:date,product_key:product,post_type:"tips",accumulator_id:acc.id,
        chat_id:VIP_CHANNEL_ID,message_id:sent.message_id,
        payload:{selections:legs,manual:true,posted_by:user.id},posted_at:now
      },{onConflict:"prediction_date,product_key,post_type"});
      if (post.error) throw post.error;
      results.push({product,status:"posted",message_id:sent.message_id,selections:legs.length});
    } catch (e) {
      results.push({product,status:"failed",error:String((e as Error)?.message || e)});
    }
  }
  if(results.some(x=>x.status==="posted")) {
    try { const eventKey=results.filter((x:any)=>x.status==="posted"&&x.message_id).map((x:any)=>x.product+":"+x.message_id).sort().join("_"); const promo=await notifyMainGroup(db,token,date,eventKey); results.push({product:"main_group_promo",status:promo.status}); }
    catch(error) { console.error("Main group VIP announcement failed:",String(error)); results.push({product:"main_group_promo",status:"failed"}); }
  }
  const failed = results.filter(x=>x.status==="failed");
  return json({ok:failed.length===0,date,results},failed.length===results.length?400:200);
});