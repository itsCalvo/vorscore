import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const API_ROOT = "https://api.football-charts.com/api/v1";
const PRIORITY_LEAGUES = [
  "premier","eng1","eng2","cha","national","north","south",
  "italy1","italy2","france1","france2","germany1","germany2",
  "holland1","holland2","spain1","spain2","portugal1","portugal2",
  "scot-premier","scot-champ","belgium1","turkey1","usa1"
];
const cors = {
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods":"POST, OPTIONS"
};
function json(data:unknown,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
}
function obj(v:unknown):Record<string,any> {
  return v && typeof v==="object" && !Array.isArray(v) ? v as Record<string,any> : {};
}
function list(v:unknown):any[] {
  if(Array.isArray(v)) return v;
  const o=obj(v);
  for(const k of ["matches","fixtures","leagues","data","results"]) if(Array.isArray(o[k])) return o[k];
  return [];
}
function leaguePath(l:any):string|null {
  const raw=l?.league??l?.slug??l?.path??l?.api_slug??l?.league_slug??l?.url_path;
  if(typeof raw==="string"&&raw.trim()) return raw.replace(/^\/+|\/+$/g,"").replace(/^leagues\//,"");
  return null;
}
function modelInfo(predictions:any) {
  const all=obj(predictions);
  const candidates=["dc_v2","dc_base"].filter(n=>all[n]);
  const selectedName=candidates.find(n=>{
    const c=obj(all[n]);
    return obj(c.gates).probabilities===true && obj(c.data_status).stale!==true;
  })??candidates[0]??null;
  const selected=selectedName?obj(all[selectedName]):{};
  const gates=obj(selected.gates), status=obj(selected.data_status);
  return {
    selectedName, computed:selected.computed_at??null,
    dataThrough:selected.data_through??null,
    stale:typeof status.stale==="boolean"?status.stale:null,
    behind:Number.isFinite(Number(status.matches_behind))?Number(status.matches_behind):null,
    ready:Boolean(selectedName&&gates.probabilities===true&&status.stale!==true)
  };
}
function toRow(m:any,response:any) {
  const slug=typeof m?.slug==="string"?m.slug:null;
  const date=typeof m?.match_date==="string"?m.match_date.slice(0,10):null;
  if(!slug||!date||!m?.home_team||!m?.away_team) return null;
  const time=typeof m.time==="string"?m.time:null;
  let kickoffAt:string|null=null;
  if(m.kickoff_utc&&!Number.isNaN(Date.parse(m.kickoff_utc))) kickoffAt=new Date(m.kickoff_utc).toISOString();
  else if(time&&/^\d{1,2}:\d{2}/.test(time)) {
    const hhmm=time.length===4?"0"+time:time;
    const parsed=new Date(date+"T"+hhmm.slice(0,5)+":00Z");
    if(!Number.isNaN(parsed.getTime())) kickoffAt=parsed.toISOString();
  }
  const predictions=m.model_predictions??null;
  const model=modelInfo(predictions);
  const computedAt=model.computed&&!Number.isNaN(Date.parse(model.computed))?new Date(model.computed).toISOString():null;
  return {
    slug,
    // Prefer native provider ID; current Football Charts payloads expose slug as stable fixture key.
    provider_fixture_id:String(m.id??m.fixture_id??m.match_id??slug),
    match_date:date,kickoff_at:kickoffAt,kickoff_utc:time,
    status:String(m.status??"scheduled"),league_code:m.league??null,country:m.country??null,
    league_name:m.real_league_name??null,home_team:String(m.home_team),away_team:String(m.away_team),
    provider_url:m.url??null,model_predictions:predictions,selected_model:model.selectedName,
    model_computed_at:computedAt,model_data_through:model.dataThrough??null,
    model_stale:model.stale,matches_behind:model.behind,model_ready:model.ready,
    source_url:response.source_url??null,
    attribution:response.attribution??"Data by football-charts.com",
    raw_payload:m,fetched_at:new Date().toISOString(),updated_at:new Date().toISOString()
  };
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return json({ok:false,error:"Use POST."},405);
  const url=Deno.env.get("SUPABASE_URL"), serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey=Deno.env.get("FOOTBALL_CHARTS_API_KEY");
  if(!url||!serviceKey||!apiKey) return json({ok:false,error:"Server configuration incomplete."},503);
  const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const cronSecret=req.headers.get("x-cron-secret");
  let isAdminSession=false;
  if(cronSecret) {
    const {data:authorized,error:authError}=await admin.rpc("verify_vorscore_cron_secret",{candidate:cronSecret});
    if(authError||authorized!==true) return json({ok:false,error:"Unauthorized."},401);
  } else {
    const tokenMatch=(req.headers.get("authorization")||"").match(/^Bearer\s+(.+)$/i);
    if(!tokenMatch) return json({ok:false,error:"Administrator session required."},401);
    const {data:userData,error:userError}=await admin.auth.getUser(tokenMatch[1]);
    const user=userData?.user;
    if(userError||!user) return json({ok:false,error:"Invalid administrator session."},401);
    if(user.id!=="0b3f0f59-4dea-42f0-bb64-13cab128f52d"||user.app_metadata?.role!=="admin"||user.app_metadata?.admin!==true)
      return json({ok:false,error:"Administrator access required."},403);
    isAdminSession=true;
  }

  let body:any={};
  try { body=await req.json(); } catch { body={}; }
  const mode=body?.mode==="priority"?"priority":"full";
  if(isAdminSession&&mode!=="priority")
    return json({ok:false,error:"Manual administrator refresh is limited to priority leagues."},403);
  const expected=mode==="priority"?PRIORITY_LEAGUES.length:99;
  const {data:budget,error:budgetError}=await admin.rpc("reserve_football_charts_api_budget",{
    p_requests:expected,p_purpose:"fixtures-"+mode
  });
  if(budgetError) return json({ok:false,error:"Could not reserve provider request budget."},503);
  if(budget!==true) return json({ok:false,error:"Daily provider safety budget reached; refresh skipped.",mode,requestsRequested:expected},429);

  try {
    let leagues:{path:string}[]=[];
    if(mode==="priority") {
      leagues=PRIORITY_LEAGUES.map(path=>({path}));
    } else {
      const directory=await fetch(API_ROOT+"/leagues/",{headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"}});
      if(!directory.ok) return json({ok:false,error:"League directory request failed.",providerStatus:directory.status,mode},502);
      const directoryBody=await directory.json();
      leagues=list(directoryBody).map(entry=>({path:leaguePath(entry)}))
        .filter((x):x is {path:string}=>Boolean(x.path)).slice(0,98);
      if(!leagues.length) return json({ok:false,error:"No usable league paths returned.",mode},502);
    }
    let fetched=0,failed=0,skipped=0,upserted=0;
    const failures:any[]=[];
    for(let i=0;i<leagues.length;i++) {
      const path=leagues[i].path;
      const safe=path.split("/").map(part=>encodeURIComponent(part)).join("/");
      try {
        const response=await fetch(API_ROOT+"/leagues/"+safe+"/fixtures/",{
          headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"}
        });
        if(!response.ok) { failed++; failures.push({league:path,status:response.status}); }
        else {
          const responseBody=await response.json();
          const matches=list(responseBody);
          const rows=matches.map(m=>toRow(m,responseBody)).filter(Boolean);
          skipped+=matches.length-rows.length;
          for(let offset=0;offset<rows.length;offset+=100) {
            const chunk=rows.slice(offset,offset+100);
            const {data,error}=await admin.from("football_charts_matches").upsert(chunk,{onConflict:"slug"}).select("slug");
            if(error) { failed++; failures.push({league:path,reason:error.message.slice(0,160)}); }
            else upserted+=data?.length??chunk.length;
          }
          fetched++;
        }
      } catch(e) {
        failed++; failures.push({league:path,reason:String(e).slice(0,160)});
      }
      if(i+1<leagues.length) await new Promise(r=>setTimeout(r,1100));
    }
    return json({
      ok:failed===0,mode,leaguesTargeted:leagues.length,leaguesFetched:fetched,
      leaguesFailed:failed,matchesUpserted:upserted,matchesSkipped:skipped,
      providerRequestsReserved:expected,
      note:"Priority mode refreshes the configured 24 leagues. Full mode refreshes the provider league directory and up to 98 leagues. UTC provider times retained.",
      failures:failures.slice(0,15),finishedAt:new Date().toISOString()
    },failed?207:200);
  } catch(e) {
    console.error("football-charts-sync",String(e).slice(0,300));
    return json({ok:false,error:"Importer failed. Check function logs.",mode},500);
  }
});