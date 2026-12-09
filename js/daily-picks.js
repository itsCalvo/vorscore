(() => {
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct=v=>Math.round(Number(v)*100)+"%";
const dateLabel=v=>v?new Date(v).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",weekday:"short",day:"numeric",month:"short"}):"Date TBC";
const timeLabel=v=>v?new Date(v).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hour12:false})+" EAT":"Kickoff TBC";
function renderPick(p){
return '<article class="match-card"><div class="match-top"><span class="league-label">'+esc((p.country?p.country+" · ":"")+p.league)+'</span><span class="state-pill ready">'+esc(p.confidence)+'% confidence</span></div><div class="teams"><div class="team">'+esc(p.home_team)+'</div><div class="versus">VS</div><div class="team away">'+esc(p.away_team)+'</div></div><div class="kickoff">'+esc(dateLabel(p.kickoff_at))+' · '+esc(timeLabel(p.kickoff_at))+'</div><div class="market-block"><div class="market-head"><strong>'+esc(p.label)+'</strong><span class="model-tag">'+esc(p.model_version||p.model)+'</span></div><div class="prob-grid"><div class="prob highlight"><span>Model probability</span><b>'+esc(pct(p.probability))+'</b></div><div class="prob"><span>Market</span><b>'+esc(p.market)+'</b></div><div class="prob"><span>Data through</span><b style="font-size:12px">'+esc(p.model_data_through||"—")+'</b></div></div><div class="model-foot"><span>Computed: '+esc(p.model_computed_at?new Date(p.model_computed_at).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"}):"—")+' EAT</span>'+(p.provider_url?'<a class="match-link" href="'+esc(p.provider_url)+'" target="_blank" rel="noopener noreferrer">SOURCE ↗</a>':"")+'</div></div></article>';
}
function render(data){
const stats=data.stats||{};
$("#fixtureCount").textContent=stats.fixtures_today??0;
$("#candidateCount").textContent=stats.qualifying_market_candidates??0;
$("#pickCount").textContent=stats.selected??0;
$("#feedStatus").textContent=data.feed?.latest_import?"Feed imported "+new Date(data.feed.latest_import).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})+" EAT · "+(data.feed.stale?"STALE":"within freshness limit"):"Feed status unavailable";
$("#feedStatus").classList.toggle("feed-stale",!!data.feed?.stale);
$("#boardMessage").textContent=data.message||"Daily selection status unavailable.";
const groups=data.groups||[];
$("#dailyGroups").innerHTML=groups.length?groups.map(g=>'<section><div class="section-head"><div><p class="eyebrow">Market group</p><h2>'+esc(g.label)+'</h2><p>'+g.picks.length+' qualifying selection'+(g.picks.length===1?"":"s")+'</p></div></div><div class="match-grid">'+g.picks.map(renderPick).join("")+'</div></section>').join(""):'<div class="empty-state"><strong>No qualifying picks to publish.</strong>The board will stay empty until the feed and model pass the quality rules. That is intentional.</div>';
}
async function load(){
if(!window.supabase||!SUPABASE_URL||!SUPABASE_ANON_KEY){$("#boardMessage").textContent="Supabase configuration unavailable.";return;}
try{
const response=await fetch(SUPABASE_URL+"/functions/v1/daily-picks",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:"{}"});
const data=await response.json();
if(!response.ok||!data.ok)throw new Error(data.error||"Daily picks request failed.");
render(data);
}catch(error){$("#boardMessage").textContent="Could not load the daily board: "+String(error.message||error);$("#dailyGroups").innerHTML='<div class="empty-state">The selection service is unavailable. No fallback fixture dump is shown.</div>';}
}
load();
})();
