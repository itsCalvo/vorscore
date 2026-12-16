import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const TZ="Africa/Nairobi";
const MARKETS=["straight-wins","btts","over-2.5","under-2.5","over-1.5","under-1.5","over-3.5","under-3.5"];
const MAX_MODEL_AGE_HOURS=72;
const MAX_DATA_AGE_DAYS=4;

function json(body:unknown,status=200){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}
function eatDate(d=new Date()){return new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);}
function freshPick(p:any,date:string,now=new Date()){
 const computed=Date.parse(p.model_computed_at||"");
 const through=Date.parse(String(p.model_data_through||"")+"T00:00:00Z");
 if(!Number.isFinite(computed)||!Number.isFinite(through))return false;
 const modelAge=Math.max(0,(now.getTime()-computed)/3600000);
 const dataAge=Math.floor((Date.parse(date+"T00:00:00Z")-through)/86400000);
 return modelAge<=MAX_MODEL_AGE_HOURS&&dataAge>=0&&dataAge<=MAX_DATA_AGE_DAYS;
}
function dedupeAtRank(rows:any[],rank:number){
 const selected:any[]=[];
 for(const market of MARKETS){
  const group=rows.filter(p=>p.market_key===market)
   .sort((a,b)=>Number(b.probability)-Number(a.probability)||Number(b.quality_score||0)-Number(a.quality_score||0));
  if(group[rank-1])selected.push({...group[rank-1]});
 }
 const byFixture=new Map<string,any>();
 for(const pick of selected){
  const key=String(pick.fixture_slug||"");
  if(!key)continue;
  const old=byFixture.get(key);
  if(!old||Number(pick.confidence)>Number(old.confidence))byFixture.set(key,pick);
 }
 return [...byFixture.values()].sort((a,b)=>MARKETS.indexOf(a.market_key)-MARKETS.indexOf(b.market_key));
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({ok:true,service:"VorScore Daily Accumulator Publisher"});
 const url=Deno.env.get("SUPABASE_URL");
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json({ok:false,error:"Server configuration incomplete."},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await db.rpc("verify_vorscore_cron_secret",{candidate:req.headers.get("x-cron-secret")});
 if(auth.error||auth.data!==true)return json({ok:false,error:"Unauthorized."},401);
 const date=eatDate();
  try{
   const feed=await db.from("football_charts_matches").select("fetched_at").not("fetched_at","is",null).order("fetched_at",{ascending:false}).limit(1).maybeSingle();
   if(feed.error)throw feed.error;
   const feedFetchedAt=Date.parse(feed.data?.fetched_at||"");
   const feedAgeHours=Number.isFinite(feedFetchedAt)?Math.max(0,(Date.now()-feedFetchedAt)/3600000):null;
   if(feedAgeHours===null||feedAgeHours>36){
    return json({ok:true,date,feed_stale:true,feed_age_hours:feedAgeHours===null?null:Number(feedAgeHours.toFixed(1)),source_rows:0,fresh_rows:0,excluded_stale_rows:0,results:[]});
   }
  const q=await db.from("daily_prediction_picks")
   .select("id,fixture_slug,match_date,kickoff_at,league,country,home_team,away_team,market_key,market,selection,label,probability,confidence,quality_score,model_computed_at,model_data_through")
   .eq("prediction_date",date).in("market_key",MARKETS);
  if(q.error)throw q.error;
  const allRows=q.data||[];
   const rows=allRows.filter((p:any)=>freshPick(p,date));
  const products=[
   {key:"high_five",rank:3,target:5,title:"Odds Five"},
   {key:"super_10",rank:5,target:10,title:"Odds Ten"},
  ];
  const results:any[]=[];
  for(const product of products){
   const exists=await db.from("daily_accumulators").select("id,publication_status")
    .eq("prediction_date",date).eq("product_key",product.key).maybeSingle();
   if(exists.error)throw exists.error;
   if(exists.data){results.push({product:product.key,status:"already_published",legs:0});continue;}
   const legs=dedupeAtRank(rows,product.rank);
   if(legs.length<2||legs.length>10){results.push({product:product.key,status:"not_enough_eligible_selections",legs:legs.length});continue;}
   const snapshot=legs.map(p=>({
    pick_id:p.id,fixture_slug:p.fixture_slug,match_date:p.match_date,kickoff_at:p.kickoff_at,
    league:p.league,country:p.country,home_team:p.home_team,away_team:p.away_team,
    market_key:p.market_key,market:p.market,selection:p.selection,label:p.label,
    probability:Number(p.probability),confidence:p.confidence
   }));
   const ins=await db.from("daily_accumulators").insert({
    prediction_date:date,product_key:product.key,audience:"free",title:product.title,
    selections:snapshot,combined_odds:null,target_odds:product.target,
    publication_status:"published",result_status:"pending",
    notes:"Immutable daily snapshot. Uses rank "+product.rank+" from each available market, deduplicated by fixture while retaining the highest-confidence selection. Target odds are not confirmed bookmaker odds.",
    published_at:new Date().toISOString()
   }).select("id").single();
   if(ins.error){if(ins.error.code==="23505"){results.push({product:product.key,status:"already_published_race"});continue;}throw ins.error;}
   results.push({product:product.key,status:"published",id:ins.data.id,legs:snapshot.length});
  }
  return json({ok:true,date,source_rows:allRows.length,fresh_rows:rows.length,excluded_stale_rows:allRows.length-rows.length,results});
 }catch(e){console.error("publish-daily-accumulators",String(e));return json({ok:false,error:"Accumulator publishing failed."},500);}
});