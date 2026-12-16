(() => {
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const date=v=>v?new Date(v+"T12:00:00").toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",day:"2-digit",month:"short",year:"numeric"}):"—";
const kickoff=v=>v?new Date(v).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}):"—";
const meta=s=>({won:["✓","Won","status-won"],lost:["✕","Lost","status-lost"],void:["—","Void","status-void"]}[s]||["●","Pending","status-pending"]);
const marketName=k=>({"straight-wins":"Straight win (1X2)","btts":"Both teams to score","over-2.5":"Over 2.5 goals","under-2.5":"Under 2.5 goals","over-1.5":"Over 1.5 goals","under-1.5":"Under 1.5 goals","over-3.5":"Over 3.5 goals","under-3.5":"Under 3.5 goals"}[k]||k);
function rate(w,l){return w+l?((w/(w+l))*100).toFixed(1)+"%":"—";}
function render(rows){
const won=rows.filter(x=>x.result_status==="won").length;
const lost=rows.filter(x=>x.result_status==="lost").length;
const pending=rows.filter(x=>x.result_status==="pending").length;
const voided=rows.filter(x=>x.result_status==="void").length;
$("#totalPicks").textContent=rows.length;$("#settledPicks").textContent=won+lost;$("#wonPicks").textContent=won;$("#hitRate").textContent=rate(won,lost);
const keys=["straight-wins","btts","over-2.5","under-2.5","over-1.5","under-1.5","over-3.5","under-3.5"];
$("#marketStats").innerHTML=keys.map(k=>{const a=rows.filter(x=>x.market_key===k),w=a.filter(x=>x.result_status==="won").length,l=a.filter(x=>x.result_status==="lost").length;return '<tr><td><strong>'+esc(marketName(k))+'</strong></td><td>'+(w+l)+'</td><td class="status-won">'+w+'</td><td class="status-lost">'+l+'</td><td><strong>'+rate(w,l)+'</strong></td></tr>';}).join("");
$("#historyRows").innerHTML=rows.length?rows.map(x=>{const [mark,label,cls]=meta(x.result_status);const score=x.final_home_score!==null&&x.final_away_score!==null?' · FT '+x.final_home_score+'–'+x.final_away_score:'';return '<tr><td>'+esc(date(x.prediction_date))+'</td><td><div class="fixture-cell"><strong>'+esc(x.home_team)+' <span>vs</span> '+esc(x.away_team)+'</strong><small>'+esc(x.league||"Football")+' · '+esc(kickoff(x.kickoff_at))+' EAT</small></div></td><td><strong>'+esc(marketName(x.market_key))+'</strong><small>'+esc(x.label)+'</small></td><td class="confidence-cell">'+esc(x.confidence)+'%</td><td><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span><small class="score-line">'+esc(score)+'</small></td></tr>';}).join(""):'<tr><td colspan="5">No published picks have been recorded yet.</td></tr>';
$("#historyMessage").textContent=rows.length?('Record includes '+rows.length+' published picks: '+pending+' pending and '+voided+' void. Pending picks are not included in hit rate.'): "The history begins when the new daily-pick snapshot system publishes its first board. No historical results have been fabricated.";
}
async function load(){try{if(!SUPABASE_URL||!SUPABASE_ANON_KEY)throw new Error("Picks can’t load right now. Please refresh in a moment.");const q="select=prediction_date,fixture_slug,kickoff_at,league,home_team,away_team,market_key,label,confidence,result_status,final_home_score,final_away_score&order=prediction_date.desc,kickoff_at.asc&limit=1000";const res=await fetch(SUPABASE_URL+"/rest/v1/daily_prediction_picks?"+q,{headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY}});if(!res.ok)throw new Error("Could not read the public performance record.");render(await res.json());}catch(e){$("#historyMessage").textContent=String(e.message||e);$("#historyRows").innerHTML='<tr><td colspan="5">Performance data is temporarily unavailable.</td></tr>';}}
load();
})();