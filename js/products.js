(() => {
const $=id=>document.getElementById(id);
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi"}).format(new Date());
const labels={high_five:"Odds Five",super_10:"Odds Ten"};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderSlip(row){
 const legs=Array.isArray(row.selections)?row.selections:[];
 const legHtml=legs.map((p,i)=>'<div class="slip-leg"><span>'+(i+1)+'. '+esc(p.home_team||"Home")+' vs '+esc(p.away_team||"Away")+'</span><strong>'+esc(p.selection||p.label||"Selection")+'</strong></div>').join("");
 return '<strong>'+esc(labels[row.product_key])+' · '+esc(row.prediction_date)+'</strong><span class="slip-odds">'+(row.combined_odds?Number(row.combined_odds).toFixed(2):"Odds pending")+'</span>'+legHtml+'<span class="slip-status">'+esc(row.result_status||"pending").toUpperCase()+'</span>';
}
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
function renderSuggestion(productLabel,legs,rank){
 if(!legs.length)return '<strong>No suggested combination yet</strong><span>Not enough published market picks at rank '+rank+'.</span>';
 const rows=legs.map((p,i)=>'<div class="slip-leg"><span>'+(i+1)+'. '+esc(p.home_team||"Home")+' vs '+esc(p.away_team||"Away")+'<small> '+esc(p.market_label)+' · rank '+rank+'</small></span><strong>'+esc(p.label||p.selection||"Selection")+' · '+esc(p.confidence)+'%</strong></div>').join("");
 return '<strong>'+esc(productLabel)+' · suggested combination</strong><span class="slip-status">AUTO-DERIVED · NOT YET ADMIN-PUBLISHED</span>'+rows+'<span class="slip-status">Repeated fixtures removed; highest-confidence market retained. Bookmaker odds pending.</span>';
}
async function load(){
 $("accumulatorDate").textContent="For "+today()+" · Kenya time";
 if(!window.supabase||!supabaseClient){["highFiveResult","super10Result"].forEach(id=>$(id).innerHTML="<strong>Unavailable</strong><span>Database connection unavailable.</span>");return;}
 const [{data,error},dailyResponse]=await Promise.all([
  supabaseClient.from("daily_accumulators").select("prediction_date,product_key,selections,combined_odds,result_status").eq("prediction_date",today()).in("product_key",["high_five","super_10"]).in("publication_status",["published","settled"]).order("created_at",{ascending:false}),
  fetch(SUPABASE_URL+"/functions/v1/daily-picks",{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,Authorization:"Bearer "+SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:"{}"})
 ]);
 if(error){["highFiveResult","super10Result"].forEach(id=>$(id).innerHTML="<strong>Not available</strong><span>Could not load published slips.</span>");return;}
 let suggestions={high_five:[],super_10:[]};
 try{
  const daily=await dailyResponse.json();
  if(dailyResponse.ok&&daily.ok){
   suggestions.high_five=deriveCombination(daily.groups,3);
   suggestions.super_10=deriveCombination(daily.groups,5);
  }
 }catch(_error){}
 for(const [key,id,rank] of [["high_five","highFiveResult",3],["super_10","super10Result",5]]){
  const row=(data||[]).find(x=>x.product_key===key);
  $(id).innerHTML=row?renderSlip(row):renderSuggestion(labels[key],suggestions[key],rank);
 }
}
load();
})();