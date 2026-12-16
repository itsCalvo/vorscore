import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const TZ="Africa/Nairobi";
const VIP_CHANNEL_ID="-1005905821613";
const NO_PICKS="Today our experts couldn't find better rollover teams. We try again tomorrow.";

function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}
function eatDate(d=new Date()){return new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);}
function obj(v:any){if(v&&typeof v==="object"&&!Array.isArray(v))return v;if(typeof v==="string"){try{const x=JSON.parse(v);return x&&typeof x==="object"&&!Array.isArray(x)?x:{};}catch{}}return {};}
function ageHours(v:any){const n=Date.parse(v||"");return Number.isFinite(n)?Math.max(0,(Date.now()-n)/3600000):null;}
function ageDays(v:any,date:string){const n=Date.parse(String(v||"")+"T00:00:00Z"),d=Date.parse(date+"T00:00:00Z");return Number.isFinite(n)?Math.floor((d-n)/86400000):null;}
function probability(model:any,key:string){const n=Number(obj(model.calibrated)[key]??obj(model.raw)[key]);return Number.isFinite(n)&&n>=0&&n<=1?n:null;}
function esc(v:any){return String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function kickoff(v:string){return v?new Intl.DateTimeFormat("en-GB",{timeZone:TZ,weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(v))+" EAT":"Kickoff TBC";}
function eligible(row:any,date:string,now:Date){
 if(!["scheduled","upcoming"].includes(String(row.status||"").toLowerCase())||!row.kickoff_at||Date.parse(row.kickoff_at)<=now.getTime())return null;
 const name=String(row.selected_model||""),model=obj(obj(row.model_predictions)[name]);
 if(!name||!Object.keys(model).length||row.model_ready!==true||row.model_stale!==false)return null;
 if(obj(model.gates).probabilities!==true||obj(model.data_status).stale!==false)return null;
 const computed=row.model_computed_at||model.computed_at,computedAge=ageHours(computed);
 const through=row.model_data_through||model.data_through,dataAge=ageDays(through,date);
 if(computedAge===null||computedAge>168||dataAge===null||dataAge>7)return null;
 const home=probability(model,"home"),away=probability(model,"away"),draw=probability(model,"draw"),over=probability(model,"over_1.5");
 if(home===null||away===null||draw===null||over===null)return null;
 return {fixture_id:row.slug,fixture_slug:row.slug,match_date:row.match_date,kickoff_at:row.kickoff_at,league:row.league_name||row.league_code||"Football",country:row.country||"",home_team:row.home_team,away_team:row.away_team,model:name,model_version:model.model||name,model_computed_at:computed,model_data_through:through,home_probability:home,away_probability:away,draw_probability:draw,over15_probability:over,is_home_top:home>away&&home>draw,home_confidence:Math.round(home*100),over15_confidence:Math.round(over*100)};
}
function leg(m:any,kind:"HOME"|"OVER_1_5"){
 const isHome=kind==="HOME";
 return {fixture_id:m.fixture_id,fixture_slug:m.fixture_slug,match_date:m.match_date,kickoff_at:m.kickoff_at,league:m.league,country:m.country,home_team:m.home_team,away_team:m.away_team,market:isHome?"1X2":"GOALS",market_key:isHome?"straight-wins":"over-1.5",market_label:isHome?"1X2 · Home Win":"Over 1.5 Goals",selection:kind,label:isHome?"Home Win":"Over 1.5 Goals",confidence:isHome?m.home_confidence:m.over15_confidence,probability:isHome?m.home_probability:m.over15_probability,model:m.model,model_version:m.model_version,model_computed_at:m.model_computed_at,model_data_through:m.model_data_through,result_status:"pending",final_home_score:null,final_away_score:null};
}
function rank(a:any,b:any,key:string){return b[key]-a[key]||String(a.kickoff_at).localeCompare(String(b.kickoff_at));}
function buildDouble(matches:any[]){
 const homes=matches.filter(x=>x.is_home_top).sort((a,b)=>rank(a,b,"home_probability")).slice(0,2);
 const overs=matches.slice().sort((a,b)=>rank(a,b,"over15_probability"));
 return homes.length===2&&overs.length?{picks:[...homes.map(m=>leg(m,"HOME")),leg(overs[0],"OVER_1_5")],rule:"Top two HOME 1X2 probabilities plus the top Over 1.5 probability."}:{picks:[],rule:"Not enough eligible HOME winners to build the three-selection Double."};
}
function buildRollover(matches:any[]){
 const ranked=matches.slice().sort((a,b)=>rank(a,b,"over15_probability"));
 const high=ranked.filter(m=>m.over15_confidence>=80);
 const middle=ranked.filter(m=>m.over15_confidence>=70&&m.over15_confidence<80);
 const lower=ranked.filter(m=>m.over15_confidence>=60&&m.over15_confidence<70);
 let chosen:any[]=[],rule="";
 if(high.length>=3){chosen=high.slice(0,3);rule="80%+ tier · top 3";}
 else if(high.length>0){chosen=high.slice(0,3);chosen=chosen.concat(middle.filter(m=>m.over15_confidence>=75).slice(0,3-chosen.length));rule="80%+ tier topped up only with 75%+ selections";}
 else if(middle.length){chosen=middle.slice(0,2);rule="Fallback · top 2 from 70%–79%";}
 else if(lower.length){chosen=lower.slice(0,1);rule="Last resort · top 1 from 60%–69%";}
 else rule=NO_PICKS;
 return {picks:chosen.map(m=>leg(m,"OVER_1_5")),rule};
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
async function telegram(db:any,token:string,text:string,date:string,slot:string,correlationKey:string){
 return await sendTelegramLogged(db,token,VIP_CHANNEL_ID,"VIP channel",text,{publisher:"publish-vip-tips",slot,correlation_key:correlationKey});
}
function tipMessage(product:string,date:string,picks:any[],source:"MD"|"AD"){
 const title=product==="vip_doubles"?"⚡ <b>VORSCORE</b>  <i>VIP DOUBLE</i>":"🔁 <b>VORSCORE</b>  <i>VIP ROLLOVER</i>";
 const lines=picks.map((p,i)=>"<b>"+String(i+1).padStart(2,"0")+"  "+esc(p.home_team)+" vs "+esc(p.away_team)+"</b>\n🏆 "+esc(p.league||"Football")+"\n🕒 "+esc(kickoff(p.kickoff_at))+"\n🎯 "+esc(p.label)+"  <b>"+p.confidence+"%</b>").join("\n\n━━━━━━━━━━━━━━\n\n");
 return title+"\n<code>"+esc(date)+"  •  EAT</code>\n\n━━━━━━━━━━━━━━\n\n"+lines+"\n\n━━━━━━━━━━━━━━\n🔞 18+  •  Bet responsibly.\n\n<code>"+source+"</code>";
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
  const sent=await sendTelegramLogged(db,token,groupId,"Public channel",text,{publisher:"publish-vip-tips",slot:"vip_promo",correlation_key:"vip-promo:"+date+":"+eventKey},{reply_markup});
  return {status:"sent",message_id:sent.message_id??null,proof_days:4};
 } catch(error) {
  await db.from("group_updates").delete().eq("update_date",date).eq("update_type",updateType);
  throw error;
 }
}

async function postOnce(db:any,date:string,product:string,type:string,text:string,accumulatorId:string|null,payload:any){
 const prior=await db.from("telegram_vip_tip_posts").select("id,message_id").eq("prediction_date",date).eq("product_key",product).eq("post_type",type).maybeSingle();
 if(prior.error)throw prior.error;if(prior.data)return {status:"already_posted",message_id:prior.data.message_id};
 const sent=await telegram(db,Deno.env.get("TELEGRAM_BOT_TOKEN")!,text,date,product+"_"+type,"vip:"+date+":"+product+":"+type);
 const ins=await db.from("telegram_vip_tip_posts").insert({prediction_date:date,product_key:product,post_type:type,accumulator_id:accumulatorId,chat_id:VIP_CHANNEL_ID,message_id:sent.message_id,payload});
 if(ins.error)throw ins.error;
 return {status:"posted",message_id:sent.message_id};
}
async function savePublished(db:any,date:string,product:string,title:string,picks:any[],rule:string){
 const existing=await db.from("daily_accumulators").select("id,publication_status,selections,result_status,notes,target_odds").eq("prediction_date",date).eq("product_key",product).maybeSingle();
 if(existing.error)throw existing.error;
 if(existing.data){
  if(existing.data.publication_status==="draft"){
   const adminEdited=String(existing.data.notes||"").includes("[ADMIN-EDITED]");
   const finalPicks=adminEdited&&Array.isArray(existing.data.selections)?existing.data.selections:picks;
   const finalNotes=adminEdited?String(existing.data.notes||"")+" Scheduled publication at 11:00 EAT.":"Automatically generated from the daily football model. "+rule+" Bookmaker odds are not attached.";
   const u=await db.from("daily_accumulators").update({audience:"vip",title,selections:finalPicks,combined_odds:null,target_odds:existing.data.target_odds??2.00,publication_status:"published",result_status:"pending",notes:finalNotes,published_at:new Date().toISOString(),settled_at:null}).eq("id",existing.data.id);
   if(u.error)throw u.error;
   return {id:existing.data.id,status:"published",picks:finalPicks};
  }
  return {id:existing.data.id,status:existing.data.publication_status,picks:Array.isArray(existing.data.selections)?existing.data.selections:picks};
 }
 const ins=await db.from("daily_accumulators").insert({prediction_date:date,product_key:product,audience:"vip",title,selections:picks,combined_odds:null,target_odds:2.00,publication_status:"published",result_status:"pending",notes:"Automatically generated from the daily football model. "+rule+" Bookmaker odds are not attached.",published_at:new Date().toISOString()}).select("id").single();
 if(ins.error){if(ins.error.code==="23505"){const again=await db.from("daily_accumulators").select("id,publication_status,selections").eq("prediction_date",date).eq("product_key",product).single();if(again.error)throw again.error;return {id:again.data.id,status:again.data.publication_status,picks:Array.isArray(again.data.selections)?again.data.selections:picks};}throw ins.error;}
 return {id:ins.data.id,status:"published",picks};
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({ok:true,service:"VorScore automatic VIP tips publisher"});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),token=Deno.env.get("TELEGRAM_BOT_TOKEN");
 if(!url||!key||!token)return json({ok:false,error:"Server configuration incomplete."},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await db.rpc("verify_vorscore_cron_secret",{candidate:req.headers.get("x-cron-secret")});
 if(auth.error||auth.data!==true)return json({ok:false,error:"Unauthorized."},401);
 const date=eatDate(),now=new Date(),end=new Date(Date.parse(date+"T21:00:00.000Z"));
 try{
  const q=await db.from("football_charts_matches").select("slug,match_date,kickoff_at,status,league_code,country,league_name,home_team,away_team,selected_model,model_predictions,model_computed_at,model_data_through,model_stale,model_ready").eq("match_date",date).gte("kickoff_at",now.toISOString()).lt("kickoff_at",end.toISOString()).in("status",["scheduled","upcoming"]).order("kickoff_at",{ascending:true}).limit(1000);
  if(q.error)throw q.error;
  const matches=(q.data||[]).map((r:any)=>eligible(r,date,now)).filter((x:any)=>x&&x.home_team&&x.away_team);
  const double=buildDouble(matches),rollover=buildRollover(matches),results:any[]=[];
  const existingDouble=await db.from("daily_accumulators").select("id,publication_status,selections,notes").eq("prediction_date",date).eq("product_key","vip_doubles").maybeSingle();
  if(existingDouble.error)throw existingDouble.error;
  const keepDouble=existingDouble.data&&Array.isArray(existingDouble.data.selections)&&existingDouble.data.selections.length===3&&
    (existingDouble.data.publication_status==="published"||(existingDouble.data.publication_status==="draft"&&String(existingDouble.data.notes||"").includes("[ADMIN-EDITED]")));
  const doublePicks=keepDouble?existingDouble.data.selections:double.picks;
  if(doublePicks.length===3){
   const rule=keepDouble?"Admin-reviewed VIP Double selections.":double.rule;
   const saved=await savePublished(db,date,"vip_doubles","VIP Double",doublePicks,rule);
   const post=await postOnce(db,date,"vip_doubles","scheduled_tips",tipMessage("vip_doubles",date,saved.picks,String(existingDouble.data?.notes||"").includes("[ADMIN-EDITED]")?"AD":"MD"),saved.id,{picks:saved.picks,rule});
   results.push({product:"vip_doubles",selections:saved.picks.length,record:saved.status,telegram:post});
   }else {
    await recordTelegramAttempt(db,{publisher:"publish-vip-tips",slot:"vip_doubles_scheduled_tips",chat_id:VIP_CHANNEL_ID,destination_label:"VIP channel",status:"skipped",error_description:"Not enough eligible HOME selections to build the VIP Double.",message:"",correlation_key:"vip:"+date+":vip_doubles:scheduled_tips"});
    results.push({product:"vip_doubles",status:"not_enough_eligible_home_wins",eligible_home_wins:matches.filter((m:any)=>m.is_home_top).length});
   }
  const existingRollover=await db.from("daily_accumulators").select("id,publication_status,selections,notes").eq("prediction_date",date).eq("product_key","vip_rollover").maybeSingle();
  if(existingRollover.error)throw existingRollover.error;
  const keepRollover=existingRollover.data&&Array.isArray(existingRollover.data.selections)&&existingRollover.data.selections.length>=1&&existingRollover.data.selections.length<=3&&
    (existingRollover.data.publication_status==="published"||(existingRollover.data.publication_status==="draft"&&String(existingRollover.data.notes||"").includes("[ADMIN-EDITED]")));
  const rolloverPicks=keepRollover?existingRollover.data.selections:rollover.picks;
  if(rolloverPicks.length){
   const rule=keepRollover?"Admin-reviewed VIP Rollover selections.":rollover.rule;
   const saved=await savePublished(db,date,"vip_rollover","VIP Rollover",rolloverPicks,rule);
   const post=await postOnce(db,date,"vip_rollover","scheduled_tips",tipMessage("vip_rollover",date,saved.picks,String(existingRollover.data?.notes||"").includes("[ADMIN-EDITED]")?"AD":"MD"),saved.id,{picks:saved.picks,rule});
   results.push({product:"vip_rollover",selections:saved.picks.length,record:saved.status,telegram:post});
  }else{
   const post=await postOnce(db,date,"vip_rollover","no_picks","🔁 <b>VORSCORE VIP ROLLOVER</b>\n\n"+esc(NO_PICKS)+"\n\n<i>We do not force selections when the model finds no qualifying teams.</i>\n\n<code>MD</code>",null,{message:NO_PICKS});
   results.push({product:"vip_rollover",status:"no_qualifying_selections",telegram:post});
  }
  // Promote only after real VIP selections have been posted. Treat already_posted
  // as eligible too, so a failed main-group CTA can be retried on the next cron run.
  const vipTipsReady=results.some((x:any)=>
   ["vip_doubles","vip_rollover"].includes(x.product) &&
   ["posted","already_posted"].includes(x.telegram?.status)
  );
  if(vipTipsReady) {
   try { const eventKey=results.filter((x:any)=>["vip_doubles","vip_rollover"].includes(x.product)&&["posted","already_posted"].includes(x.telegram?.status)&&x.telegram?.message_id).map((x:any)=>x.product+":"+x.telegram.message_id).sort().join("_"); const promo=await notifyMainGroup(db,token,date,eventKey); results.push({product:"main_group_promo",telegram:promo}); }
   catch(error) { console.error("Main group VIP announcement failed:",String(error)); results.push({product:"main_group_promo",telegram:{status:"failed"}}); }
  }
  return json({ok:true,date,eligible_fixtures:matches.length,results});
 }catch(e){console.error("publish-vip-tips",String(e));return json({ok:false,error:"VIP tips publishing failed."},500);}
});