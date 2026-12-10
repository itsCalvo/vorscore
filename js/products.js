(() => {
const $=id=>document.getElementById(id);
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi"}).format(new Date());
const labels={high_five:"Odds Five",super_10:"Odds Ten"};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel=v=>v?new Date(v).toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",weekday:"short",day:"numeric",month:"short"}):"Date TBC";
const timeLabel=v=>v?new Date(v).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hour12:false})+" EAT":"Kickoff TBC";
const statusMeta=s=>({won:["✓","Won","status-won"],lost:["✕","Lost","status-lost"],void:["—","Void","status-void"]}[String(s||"").toLowerCase()]||["●","Pending","status-pending"]);
function fixtureKey(p){
 if(p.fixture_id!=null)return "fixture:"+String(p.fixture_id);
 if(p.match_id!=null)return "match:"+String(p.match_id);
 return "teams:"+[p.home_team,p.away_team,p.kickoff_at||p.kickoff_time||""].map(v=>String(v||"").trim().toLowerCase()).join("|");
}
function deriveCombination(groups,rank){
 const byFixture=new Map();
 for(const group of (groups||[])){
  const pick=(group.picks||[])[rank-1];
  if(!pick)continue;
  const candidate={...pick,market_label:group.label||group.id||"Market"};
  const key=fixtureKey(candidate),previous=byFixture.get(key);
  if(!previous||Number(candidate.confidence||0)>Number(previous.confidence||0))byFixture.set(key,candidate);
 }
 return [...byFixture.values()];
}
function renderRows(legs){
 return legs.map((p,i)=>{
  const [mark,label,cls]=statusMeta(p.result_status);
  const fixture=[p.home_team||"Home",p.away_team||"Away"];
  const meta=[p.country,p.league].filter(Boolean).join(" · ");
  const kickoff=p.kickoff_at||p.kickoff_time;
  const selection=p.selection||p.label||"Selection";
  const market=p.market_label||p.market||"";
  const score=p.final_home_score!==null&&p.final_home_score!==undefined&&p.final_away_score!==null&&p.final_away_score!==undefined?'<small class="score-line">FT '+esc(p.final_home_score)+'–'+esc(p.final_away_score)+'</small>':"";
  return '<tr><td><div class="fixture-cell"><strong>'+esc(fixture[0])+' <span>vs</span> '+esc(fixture[1])+'</strong><small>'+esc(meta?meta+" · ":"")+esc(dateLabel(kickoff))+' · '+esc(timeLabel(kickoff))+'</small></div></td><td><strong>'+esc(selection)+'</strong>'+(market?'<small class="slip-market-label">'+esc(market)+'</small>':"")+'</td><td class="confidence-cell">'+(p.confidence!==undefined&&p.confidence!==null?esc(p.confidence)+'%':"—")+'</td><td><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span>'+score+'</td></tr>';
 }).join("");
}
function renderSlip(row){
 const legs=Array.isArray(row.selections)?row.selections:[];
 const rows=renderRows(legs);
 return '<div class="slip-summary"><div><strong>'+esc(labels[row.product_key])+' · '+esc(row.prediction_date)+'</strong><span class="slip-status">PUBLISHED COMBINATION</span></div><div class="slip-summary-odds"><small>COMBINED ODDS</small><b>'+(row.combined_odds?Number(row.combined_odds).toFixed(2):"Odds pending")+'</b></div></div>'+
 (rows?'<div class="table-wrap slip-table-wrap"><table class="pick-table slip-table"><thead><tr><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state">No selections have been recorded for this slip.</div>')+
 '<div class="slip-bottom"><span>'+legs.length+' '+(legs.length===1?"SELECTION":"SELECTIONS")+'</span><span class="slip-status">'+esc(row.result_status||"pending").toUpperCase()+'</span></div>';
}
function renderSuggestion(productLabel,legs,rank){
 if(!legs.length)return '<strong>No suggested combination yet</strong><span>Not enough published market picks at rank '+rank+'.</span>';
 const rows=renderRows(legs);
 return '<div class="slip-summary"><div><strong>'+esc(productLabel)+' · Suggested combination</strong><span class="slip-status">PREVIEW · NOT PUBLISHED</span></div><div class="slip-summary-odds"><small>COMBINED ODDS</small><b>Pending</b></div></div><div class="table-wrap slip-table-wrap"><table class="pick-table slip-table"><thead><tr><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="slip-bottom"><span>'+legs.length+' '+(legs.length===1?"SELECTION":"SELECTIONS")+'</span><span class="slip-status">HIGHEST-CONFIDENCE DUPLICATE RULE</span></div>';
}
async function load(){
 $("accumulatorDate").textContent="For "+today()+" · Kenya time";
 if(!window.supabase||!supabaseClient){["highFiveResult","super10Result"].forEach(id=>$(id).innerHTML="<strong>Unavailable</strong><span>Database connection unavailable.</span>");return;}
 const [{data,error},dailyResponse]=await Promise.all([
  supabaseClient.from("daily_accumulators").select("prediction_date,product_key,selections,combined_odds,result_status,publication_status").eq("prediction_date",today()).in("product_key",["high_five","super_10"]).in("publication_status",["published","settled"]).order("created_at",{ascending:false}),
  fetch(SUPABASE_URL+"/functions/v1/daily-picks",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:"{}"})
 ]);
 if(error){["highFiveResult","super10Result"].forEach(id=>$(id).innerHTML="<strong>Not available</strong><span>Could not load published slips.</span>");return;}
 let suggestions={high_five:[],super_10:[]};
 try{const daily=await dailyResponse.json();if(dailyResponse.ok&&daily.ok){suggestions.high_five=deriveCombination(daily.groups,3);suggestions.super_10=deriveCombination(daily.groups,5);}}catch(_error){}
 for(const [key,id,rank] of [["high_five","highFiveResult",3],["super_10","super10Result",5]]){
  const row=(data||[]).find(x=>x.product_key===key);
  $(id).innerHTML=row?renderSlip(row):renderSuggestion(labels[key],suggestions[key],rank);
 }
}
load();
})();