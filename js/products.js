(() => {
const $=id=>document.getElementById(id);
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi"}).format(new Date());
const labels={high_five:"High Five",super_10:"Super 10"};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function renderSlip(row){
 const legs=(Array.isArray(row.selections)?row.selections:[]);
 const legHtml=legs.map((p,i)=>'<div class="slip-leg"><span>'+(i+1)+'. '+esc(p.home_team||"Home")+' vs '+esc(p.away_team||"Away")+'</span><strong>'+esc(p.selection||p.label||"Selection")+'</strong></div>').join("");
 return '<strong>'+esc(labels[row.product_key])+' · '+esc(row.prediction_date)+'</strong><span class="slip-odds">'+(row.combined_odds?Number(row.combined_odds).toFixed(2):"Odds pending")+'</span>'+legHtml+'<span class="slip-status">'+esc(row.result_status||"pending").toUpperCase()+'</span>';
}
async function load(){
 $("accumulatorDate").textContent="For "+today()+" · Kenya time";
 if(!window.supabase||!supabaseClient){["highFiveResult","super10Result"].forEach(id=>$(id).innerHTML="<strong>Unavailable</strong><span>Database connection unavailable.</span>");return;}
 const {data,error}=await supabaseClient.from("daily_accumulators").select("prediction_date,product_key,selections,combined_odds,result_status").eq("prediction_date",today()).in("product_key",["high_five","super_10"]).in("publication_status",["published","settled"]).order("created_at",{ascending:false});
 if(error){["highFiveResult","super10Result"].forEach(id=>$(id).innerHTML="<strong>Not available</strong><span>Could not load published slips.</span>");return;}
 for(const [key,id] of [["high_five","highFiveResult"],["super_10","super10Result"]]){
  const row=(data||[]).find(x=>x.product_key===key);
  $(id).innerHTML=row?renderSlip(row):'<strong>No slip published yet</strong><span>We publish only after the selections and bookmaker odds have been checked. No forced accumulator.</span>';
 }
}
load();
})();