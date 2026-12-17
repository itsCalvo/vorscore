(() => {
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel=v=>v?new Date(v).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",weekday:"short",day:"numeric",month:"short"}):"Date TBC";
const timeLabel=v=>v?new Date(v).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hour12:false})+" EAT":"Kickoff TBC";
let fixtureStatusMap=new Map(), currentData=null, activeMarketId="straight-wins";
const LIVE_CODES=new Set(["1h","2h","ht","et","bt","live","inplay","in_play"]);
const FINISHED_CODES=new Set(["ft","aet","pen","finished","full_time","fulltime","complete","completed"]);
const EXCEPTION_CODES=new Set(["postponed","cancelled","canceled","abandoned","suspended"]);
const normalizedCode=v=>String(v??"").trim().toLowerCase().replace(/[ -]+/g,"_");
async function loadFixtureStatuses(groups){
 const slugs=[...new Set((groups||[]).flatMap(g=>g.picks||[]).map(p=>p.slug).filter(Boolean))];
 fixtureStatusMap=new Map();
 if(!slugs.length||typeof supabaseClient==="undefined"||!supabaseClient?.from)return;
 for(let i=0;i<slugs.length;i+=150){try{const {data,error}=await supabaseClient.from("football_charts_matches").select("slug,status,result_status,home_score,away_score").in("slug",slugs.slice(i,i+150));if(!error)(data||[]).forEach(row=>fixtureStatusMap.set(row.slug,row));}catch(_e){}}
}
function matchStatus(p){
 const api=fixtureStatusMap.get(p.slug)||{},raw=normalizedCode(api.status||api.result_status),kickoff=Date.parse(p.kickoff_at||""),now=Date.now(),elapsed=Number.isFinite(kickoff)?Math.floor((now-kickoff)/60000):null;
 if(EXCEPTION_CODES.has(raw))return {label:raw.replace("_"," ").toUpperCase(),cls:"match-status-exception",icon:"!"};
 if(FINISHED_CODES.has(raw)||normalizedCode(api.result_status)==="finished")return {label:"FINISHED",cls:"match-status-finished",icon:"✓"};
 if(LIVE_CODES.has(raw))return {label:raw==="ht"?"HALF-TIME":"LIVE"+(elapsed!==null&&elapsed>=0?" · "+Math.min(elapsed,120)+"′":""),cls:"match-status-live",icon:"●"};
 if(elapsed===null)return {label:"KICKOFF TBC",cls:"match-status-pending",icon:"○"};
 if(elapsed<0)return {label:"PENDING",cls:"match-status-pending",icon:"○"};
 if(elapsed<90)return {label:"LIVE · "+elapsed+"′",cls:"match-status-live",icon:"●"};
 return {label:"FINISHED · AWAITING SCORE",cls:"match-status-finished",icon:"✓"};
}
const statusMeta=s=>({won:["✓","Won","status-won"],lost:["✕","Lost","status-lost"],void:["—","Void","status-void"]}[s]||["●","Pending","status-pending"]);
function renderGroup(g){
const rows=g.picks.map(p=>{
const [mark,label,cls]=statusMeta(p.result_status),match=matchStatus(p),api=fixtureStatusMap.get(p.slug)||{};
const homeScore=p.final_home_score??api.home_score,awayScore=p.final_away_score??api.away_score;
const hasScore=homeScore!==null&&homeScore!==undefined&&awayScore!==null&&awayScore!==undefined;
return '<tr><td data-label="Fixture"><div class="fixture-cell"><strong>'+esc(p.home_team)+' <span>vs</span> '+esc(p.away_team)+'</strong><small>'+esc((p.country?p.country+" · ":"")+p.league)+' · '+esc(dateLabel(p.kickoff_at))+' '+esc(timeLabel(p.kickoff_at))+'</small></div></td><td data-label="Match status"><span class="match-status '+match.cls+'"><b>'+match.icon+'</b> '+esc(match.label)+'</span></td><td data-label="Prediction"><strong>'+esc(p.label)+'</strong></td><td data-label="Confidence" class="confidence-cell">'+esc(p.confidence)+'%</td><td data-label="Pick result"><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span>'+(hasScore?'<small class="score-line">FT '+esc(homeScore)+'–'+esc(awayScore)+'</small>':'')+'</td></tr>';
}).join("");
return '<section class="market-section"><div class="market-table-head"><div><p class="eyebrow">Selected market</p><h2>'+esc(g.label)+'</h2></div><span class="market-count">'+g.picks.length+' '+(g.picks.length===1?'pick':'picks')+'</span></div>'+(rows?'<div class="table-wrap"><table class="pick-table"><thead><tr><th>Fixture</th><th>Match status</th><th>Prediction</th><th>Confidence</th><th>Pick result</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state"><strong>No selections in this market today.</strong> We do not fill categories just to meet a quota.</div>')+'</section>';
}
async function render(data){
currentData=data;
const stats=data.stats||{};
$("#pickCount").textContent=stats.selected??0;
$("#feedStatus").textContent=data.feed?.latest_import?"Feed imported "+new Date(data.feed.latest_import).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})+" EAT · "+(data.feed.stale?"STALE":"freshness gate passed"):"Feed status unavailable";
$("#feedStatus").classList.toggle("feed-stale",!!data.feed?.stale);
$("#boardMessage").textContent=data.message||"Daily selection status unavailable.";
const groups=data.groups||[];
await loadFixtureStatuses(groups);
const candidates=groups.flatMap(g=>(g.picks||[]).map(p=>({...p,market_label:g.label}))).filter(p=>Number.isFinite(Number(p.confidence))).sort((a,b)=>Number(b.confidence)-Number(a.confidence)||Number(b.probability||0)-Number(a.probability||0));
let featured=candidates[0]||null;
let featuredMode="MODEL RANKED";
try{
 const {data:override,error:overrideError}=await supabaseClient.from("homepage_featured_pick").select("pick_id,prediction_date").eq("id",1).maybeSingle();
 if(!overrideError&&override?.pick_id&&override.prediction_date===data.date){
  const chosen=candidates.find(p=>p.id===override.pick_id);
  if(chosen){featured=chosen;featuredMode="ADMIN SELECTED";}
 }
}catch(_overrideError){}
const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value??"—";};
set("heroPickMode",featuredMode);
if(featured){
 set("heroLeague",[featured.country,featured.league].filter(Boolean).join(" · ")||"Football fixture");
 set("heroHome",featured.home_team);set("heroAway",featured.away_team);
 set("heroSelection",featured.label||featured.selection||featured.market_label||"Top model selection");
 set("heroConfidence",(Number(featured.confidence)/10).toFixed(1)+"/10");
 set("heroKickoff",featured.kickoff_at?dateLabel(featured.kickoff_at)+" · "+timeLabel(featured.kickoff_at):"Kickoff TBC");
}else{
 set("heroLeague","No qualified selection published");
 set("heroHome","—");set("heroAway","—");set("heroSelection","No top pick today");set("heroConfidence","—");set("heroKickoff","Check back after the next model refresh");
}
const marketTabs=$("#marketTabs");
const marketOrder=["straight-wins","over-1.5","under-1.5","btts","over-2.5","under-2.5","over-3.5","under-3.5"];
const marketLabels={"straight-wins":"Straight Wins (1X2)","over-1.5":"Over 1.5","under-1.5":"Under 1.5","btts":"Both Teams to Score","over-2.5":"Over 2.5","under-2.5":"Under 2.5","over-3.5":"Over 3.5","under-3.5":"Under 3.5"};
const ordered=marketOrder.map(id=>groups.find(g=>g.id===id)||{id,label:marketLabels[id],picks:[]});
const activeId=ordered.some(g=>g.id===activeMarketId)?activeMarketId:(ordered.some(g=>g.id==="straight-wins")?"straight-wins":(ordered[0]?.id||""));
marketTabs.innerHTML=ordered.map(g=>'<button class="market-tab'+(g.id===activeId?' active':'')+'" type="button" role="tab" aria-selected="'+(g.id===activeId)+'" data-market="'+esc(g.id)+'">'+esc(g.id==="straight-wins"?"Straight Wins (1X2)":g.label)+'</button>').join("");
marketTabs.querySelectorAll(".market-tab").forEach(button=>button.addEventListener("click",()=>{
 const selected=ordered.find(g=>g.id===button.dataset.market);
 if(!selected)return;
 activeMarketId=selected.id;
 marketTabs.querySelectorAll(".market-tab").forEach(tab=>{const active=tab===button;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));});
 $("#dailyGroups").innerHTML=renderGroup(selected);
}));
activeMarketId=activeId;
if(activeId)$("#dailyGroups").innerHTML=renderGroup(ordered.find(g=>g.id===activeId));
else $("#dailyGroups").innerHTML='<div class="empty-state"><strong>No valid picks to publish.</strong> The board will remain empty rather than inventing selections.</div>';
}
async function load(){
if(!window.supabase||!SUPABASE_URL||!SUPABASE_ANON_KEY){$("#boardMessage").textContent="Picks can’t load right now. Please refresh in a moment.";return;}
try{
const response=await fetch(SUPABASE_URL+"/functions/v1/daily-picks",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:"{}"});
const data=await response.json();
if(!response.ok||!data.ok)throw new Error(data.error||"Daily picks request failed.");
await render(data);
}catch(error){$("#boardMessage").textContent="Could not load the daily board: "+String(error.message||error);$("#dailyGroups").innerHTML='<div class="empty-state">The selection service is unavailable. No fallback fixture dump is shown.</div>';}
}
load();
setInterval(()=>{if(!currentData)return;const active=(currentData.groups||[]).find(g=>g.id===activeMarketId);if(active)$("#dailyGroups").innerHTML=renderGroup(active);},15000);
setInterval(load,60000);
})();