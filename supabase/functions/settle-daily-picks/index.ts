import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-cron-secret","Access-Control-Allow-Methods":"POST, OPTIONS"};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json","Cache-Control":"no-store"}});}
function outcome(pick:any,home:number,away:number):"won"|"lost"|"void"{
 const total=home+away;
 if(pick.market_key==="straight-wins"){
  const actual=home>away?"HOME":away>home?"AWAY":"DRAW";
  return pick.selection===actual?"won":"lost";
 }
 if(pick.market_key==="btts"){
  const actual=home>0&&away>0;
  return (pick.selection==="YES")===actual?"won":"lost";
 }
 const match=String(pick.selection).match(/^(OVER|UNDER)_(\d)_(\d)$/);
 if(!match)return "void";
 const line=Number(match[2]+"."+match[3]);
 if(total===line)return "void";
 return (match[1]==="OVER"?total>line:total<line)?"won":"lost";
}
const VIP_CHANNEL_ID="-1005905821613";
function escapeHtml(v:any){return String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function vipLegOutcome(leg:any,home:number,away:number):"won"|"lost"|"void"{
 const selection=String(leg.selection||"").toUpperCase();
 const market=String(leg.market_key||leg.market||"").toLowerCase();
 if(market==="straight-wins"||market==="1x2"||selection==="HOME"||selection==="AWAY"||selection==="DRAW"){
  const actual=home>away?"HOME":away>home?"AWAY":"DRAW";
  return selection===actual?"won":"lost";
 }
 if(market==="over-1.5"||selection==="OVER_1_5")return home+away>1?"won":"lost";
 return "void";
}
async function sendVipResult(token:string,text:string){
 const response=await fetch("https://api.telegram.org/bot"+token+"/sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:VIP_CHANNEL_ID,text,parse_mode:"HTML",disable_web_page_preview:true})});
 const data=await response.json();if(!data?.ok)throw new Error(String(data?.description||"Telegram rejected VIP result post."));return data.result;
}
async function postVipResults(db:any,token:string|null){
 if(!token)return {posted:0,skipped:"Telegram bot token is not configured."};
 const q=await db.from("daily_accumulators").select("id,prediction_date,product_key,title,selections,result_status")
  .eq("audience","vip").eq("publication_status","published").in("product_key",["vip_doubles","vip_rollover"]).in("result_status",["won","lost","void"]);
 if(q.error)throw q.error;
 let posted=0,already=0,failed=0;
 for(const acc of q.data||[]){
  const tip=await db.from("telegram_vip_tip_posts").select("id").eq("prediction_date",acc.prediction_date).eq("product_key",acc.product_key).in("post_type",["tips","scheduled_tips"]).limit(1).maybeSingle();
  if(tip.error)throw tip.error;if(!tip.data)continue;
  const prior=await db.from("telegram_vip_tip_posts").select("id").eq("prediction_date",acc.prediction_date).eq("product_key",acc.product_key).eq("post_type","results").maybeSingle();
  if(prior.error)throw prior.error;if(prior.data){already++;continue;}
  const legs=Array.isArray(acc.selections)?acc.selections:[];
  const lines=legs.map((leg:any,i:number)=>{
   const score=leg.final_home_score!==null&&leg.final_home_score!==undefined&&leg.final_away_score!==null&&leg.final_away_score!==undefined?String(leg.final_home_score)+"–"+String(leg.final_away_score):"Score unavailable";
   const status=String(leg.result_status||"pending").toUpperCase();
   return "<b>"+(i+1)+". "+escapeHtml(leg.home_team)+" vs "+escapeHtml(leg.away_team)+"</b>\n"+escapeHtml(leg.label||leg.selection)+" · "+escapeHtml(score)+" · <b>"+escapeHtml(status)+"</b>";
  }).join("\n\n");
  const title=acc.product_key==="vip_doubles"?"⚡ VORSCORE VIP DOUBLE · RESULTS":"🔁 VORSCORE VIP ROLLOVER · RESULTS";
  const history=await db.from("daily_accumulators").select("prediction_date,result_status").eq("audience","vip").eq("product_key",acc.product_key).eq("publication_status","published").in("result_status",["won","lost","void"]).order("prediction_date",{ascending:false}).limit(5000);
  if(history.error)throw history.error;
  const postedTips=await db.from("telegram_vip_tip_posts").select("prediction_date,product_key").in("post_type",["tips","scheduled_tips"]).in("product_key",["vip_doubles","vip_rollover"]).limit(5000);
  if(postedTips.error)throw postedTips.error;
  const postedKeys=new Set((postedTips.data||[]).map((x:any)=>String(x.prediction_date)+"|"+x.product_key));
  const settledRows=(history.data||[]).filter((x:any)=>postedKeys.has(String(x.prediction_date)+"|"+acc.product_key));
  const wins=settledRows.filter((x:any)=>x.result_status==="won").length;
  const misses=settledRows.filter((x:any)=>x.result_status==="lost").length;
  const voids=settledRows.filter((x:any)=>x.result_status==="void").length;
  const decided=wins+misses;
  const rate=decided?Math.round(wins/decided*100):0;
  const historyLines=settledRows.slice(0,12).map((x:any)=>{
   const day=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",day:"2-digit",month:"short"}).format(new Date(String(x.prediction_date)+"T12:00:00Z"));
   return day+"  "+(x.result_status==="won"?"✅ WON":x.result_status==="lost"?"❌ MISS":"➖ VOID");
  }).join("\n");
  const message=title+"\n<b>"+escapeHtml(acc.prediction_date)+" · "+(acc.result_status==="won"?"✅ WON":acc.result_status==="lost"?"❌ MISS":"➖ VOID")+"</b>\n\n"+lines+"\n\n📈 <b>"+(acc.product_key==="vip_doubles"?"DOUBLE":"ROLLOVER")+" PERFORMANCE SO FAR</b>\n✅ Won: <b>"+wins+"</b>   ❌ Miss: <b>"+misses+"</b>\n🎯 Win rate: <b>"+rate+"%</b>   ·   Settled: <b>"+decided+"</b>"+(voids?"\n➖ Void: <b>"+voids+"</b>":"")+"\n\n📅 <b>HISTORY</b>\n"+(historyLines||"No settled history yet.")+"\n\n<i>Final scores are sourced from the Vorscore football results feed. 18+ · Bet responsibly.</i>";
  try{
   const sent=await sendVipResult(token,message);
   const ins=await db.from("telegram_vip_tip_posts").insert({prediction_date:acc.prediction_date,product_key:acc.product_key,post_type:"results",accumulator_id:acc.id,chat_id:VIP_CHANNEL_ID,message_id:sent.message_id,payload:{result_status:acc.result_status,selections:legs}});
   if(ins.error)throw ins.error;posted++;
  }catch(e){console.error("VIP result Telegram post failed",acc.id,String(e));failed++;}
 }
 return {posted,already,failed};
}
async function settleAccumulators(db:any,token:string|null){
 const q=await db.from("daily_accumulators").select("id,prediction_date,product_key,audience,selections,result_status")
  .eq("publication_status","published").eq("result_status","pending")
  .in("product_key",["high_five","super_10","vip_doubles","vip_rollover"]);
 if(q.error)throw q.error;
 const rows=q.data||[];
 let won=0,lost=0,voided=0,pending=0,missing=0,vipSettled=0;
 for(const acc of rows){
  const legs=Array.isArray(acc.selections)?acc.selections:[];
  if(["vip_doubles","vip_rollover"].includes(acc.product_key)&&acc.audience==="vip"){
   const slugs=[...new Set(legs.map((x:any)=>x.fixture_slug).filter(Boolean))];
   if(!slugs.length){missing++;continue;}
   const matches=await db.from("football_charts_matches").select("slug,result_status,home_score,away_score").in("slug",slugs);
   if(matches.error)throw matches.error;
   const map=new Map((matches.data||[]).map((m:any)=>[m.slug,m]));
   let changed=false;
   const updated=legs.map((leg:any)=>{
    if(["won","lost","void"].includes(String(leg.result_status||"").toLowerCase()))return leg;
    const match:any=map.get(leg.fixture_slug);
    if(!match||match.result_status!=="finished"||match.home_score===null||match.away_score===null)return leg;
    changed=true;
    const home=Number(match.home_score),away=Number(match.away_score);
    return {...leg,result_status:vipLegOutcome(leg,home,away),final_home_score:home,final_away_score:away,settled_at:new Date().toISOString()};
   });
   const states=updated.map((x:any)=>String(x.result_status||"pending").toLowerCase());
   let next:string|null=null;
   if(states.some((x:string)=>x==="lost"))next="lost";
   else if(states.every((x:string)=>["won","void"].includes(x)))next=states.every((x:string)=>x==="void")?"void":"won";
   if(!next){if(changed){const u=await db.from("daily_accumulators").update({selections:updated}).eq("id",acc.id).eq("result_status","pending");if(u.error)throw u.error;}pending++;continue;}
   const u=await db.from("daily_accumulators").update({selections:updated,result_status:next,settled_at:new Date().toISOString()}).eq("id",acc.id).eq("result_status","pending");
   if(u.error)throw u.error;
   if(next==="won")won++;else if(next==="lost")lost++;else voided++;
   vipSettled++;
   continue;
  }
  const ids=legs.map((x:any)=>x.pick_id).filter(Boolean);
  if(!ids.length){missing++;continue;}
  const picks=await db.from("daily_prediction_picks").select("id,result_status").in("id",ids);
  if(picks.error)throw picks.error;
  const map=new Map((picks.data||[]).map((p:any)=>[p.id,String(p.result_status||"pending").toLowerCase()]));
  const states=ids.map((id:string)=>map.get(id)||"pending");
  let next:string|null=null;
  if(states.some((s:string)=>["lost","loss"].includes(s)))next="lost";
  else if(states.some((s:string)=>![ "won","win","void"].includes(s)))next=null;
  else if(states.every((s:string)=>s==="void"))next="void";
  else next="won";
  if(!next){pending++;continue;}
  const u=await db.from("daily_accumulators").update({result_status:next,settled_at:new Date().toISOString()}).eq("id",acc.id).eq("result_status","pending");
  if(u.error)throw u.error;
  if(next==="won")won++;else if(next==="lost")lost++;else voided++;
 }
 const telegram=await postVipResults(db,token);
 return {checked:rows.length,won,lost,void: voided,pending,missing,vipSettled,telegram};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(req.method!=="POST")return json({ok:false,error:"Use POST."},405);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json({ok:false,error:"Server configuration incomplete."},503);
 try{
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:authorized,error:authError}=await db.rpc("verify_vorscore_cron_secret",{candidate:req.headers.get("x-cron-secret")});
  if(authError||authorized!==true)return json({ok:false,error:"Unauthorized."},401);
  const now=new Date();
  const q=await db.from("daily_prediction_picks").select("id,fixture_slug,market_key,selection")
   .eq("result_status","pending").lt("kickoff_at",now.toISOString()).order("kickoff_at",{ascending:true}).limit(1500);
  if(q.error)throw q.error;
  const pending=q.data||[];
  let settled=0,unmatched=0,awaitingResult=0;
  if(pending.length){
   const slugs=[...new Set(pending.map((p:any)=>p.fixture_slug).filter(Boolean))];
   const r=await db.from("football_charts_matches").select("slug,status,result_status,home_score,away_score").in("slug",slugs);
   if(r.error)throw r.error;
   const map=new Map((r.data||[]).map((x:any)=>[x.slug,x]));
   for(const pick of pending){
    const match:any=map.get(pick.fixture_slug);
    if(!match){unmatched++;continue;}
    if(match.result_status!=="finished"||match.home_score===null||match.away_score===null){awaitingResult++;continue;}
    const result=outcome(pick,Number(match.home_score),Number(match.away_score));
    const u=await db.from("daily_prediction_picks").update({
     result_status:result,final_home_score:Number(match.home_score),final_away_score:Number(match.away_score),settled_at:now.toISOString()
    }).eq("id",pick.id).eq("result_status","pending");
    if(u.error)throw u.error;
    settled++;
   }
  }
  const accumulators=await settleAccumulators(db,Deno.env.get("TELEGRAM_BOT_TOKEN")||null);
  return json({ok:true,checked:pending.length,settled,unmatched,awaitingResult,accumulators,
   source:"Football Charts final scores only; accumulator outcomes derive from immutable constituent pick IDs."});
 }catch(e){console.error("settle-daily-picks failed",String(e));return json({ok:false,error:"Could not settle daily picks and accumulators."},500);}
});