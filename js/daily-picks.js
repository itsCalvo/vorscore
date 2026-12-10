(() => {
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel=v=>v?new Date(v).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",weekday:"short",day:"numeric",month:"short"}):"Date TBC";
const timeLabel=v=>v?new Date(v).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hour12:false})+" EAT":"Kickoff TBC";
const statusMeta=s=>({won:["✓","Won","status-won"],lost:["✕","Lost","status-lost"],void:["—","Void","status-void"]}[s]||["●","Pending","status-pending"]);
function renderGroup(g){
const rows=g.picks.map(p=>{
const [mark,label,cls]=statusMeta(p.result_status);
return '<tr><td><div class="fixture-cell"><strong>'+esc(p.home_team)+' <span>vs</span> '+esc(p.away_team)+'</strong><small>'+esc((p.country?p.country+" · ":"")+p.league)+' · '+esc(dateLabel(p.kickoff_at))+' '+esc(timeLabel(p.kickoff_at))+'</small></div></td><td><strong>'+esc(p.label)+'</strong></td><td class="confidence-cell">'+esc(p.confidence)+'%</td><td><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span>'+(p.final_home_score!==null&&p.final_away_score!==null?'<small class="score-line">FT '+esc(p.final_home_score)+'–'+esc(p.final_away_score)+'</small>':'')+'</td><td>'+(p.provider_url?'<a class="match-link" href="'+esc(p.provider_url)+'" target="_blank" rel="noopener noreferrer">Source ↗</a>':'—')+'</td></tr>';
}).join("");
return '<section class="market-section"><div class="market-table-head"><div><p class="eyebrow">Selected market</p><h2>'+esc(g.label)+'</h2></div><span class="market-count">'+g.picks.length+' '+(g.picks.length===1?'pick':'picks')+'</span></div>'+(rows?'<div class="table-wrap"><table class="pick-table"><thead><tr><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state"><strong>No selections in this market today.</strong> We do not fill categories just to meet a quota.</div>')+'</section>';
}
async function render(data){
const stats=data.stats||{};
$("#pickCount").textContent=stats.selected??0;
$("#feedStatus").textContent=data.feed?.latest_import?"Feed imported "+new Date(data.feed.latest_import).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})+" EAT · "+(data.feed.stale?"STALE":"freshness gate passed"):"Feed status unavailable";
$("#feedStatus").classList.toggle("feed-stale",!!data.feed?.stale);
$("#boardMessage").textContent=data.message||"Daily selection status unavailable.";
const groups=data.groups||[];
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
const activeId=ordered.some(g=>g.id==="straight-wins")?"straight-wins":(ordered[0]?.id||"");
marketTabs.innerHTML=ordered.map(g=>'<button class="market-tab'+(g.id===activeId?' active':'')+'" type="button" role="tab" aria-selected="'+(g.id===activeId)+'" data-market="'+esc(g.id)+'">'+esc(g.id==="straight-wins"?"Straight Wins (1X2)":g.label)+'</button>').join("");
marketTabs.querySelectorAll(".market-tab").forEach(button=>button.addEventListener("click",()=>{
 const selected=ordered.find(g=>g.id===button.dataset.market);
 if(!selected)return;
 marketTabs.querySelectorAll(".market-tab").forEach(tab=>{const active=tab===button;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));});
 $("#dailyGroups").innerHTML=renderGroup(selected);
}));
if(activeId)$("#dailyGroups").innerHTML=renderGroup(ordered.find(g=>g.id===activeId));
else $("#dailyGroups").innerHTML='<div class="empty-state"><strong>No valid picks to publish.</strong> The board will remain empty rather than inventing selections.</div>';
}
async function load(){
if(!window.supabase||!SUPABASE_URL||!SUPABASE_ANON_KEY){$("#boardMessage").textContent="Supabase configuration unavailable.";return;}
try{
const response=await fetch(SUPABASE_URL+"/functions/v1/daily-picks",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:"{}"});
const data=await response.json();
if(!response.ok||!data.ok)throw new Error(data.error||"Daily picks request failed.");
await render(data);
}catch(error){$("#boardMessage").textContent="Could not load the daily board: "+String(error.message||error);$("#dailyGroups").innerHTML='<div class="empty-state">The selection service is unavailable. No fallback fixture dump is shown.</div>';}
}
load();
})();