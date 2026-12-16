(() => {
const $=s=>document.querySelector(s), state={rows:[],date:"all",search:"",league:"all",visibleLimit:25};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct=v=>Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=1?Math.round(Number(v)*100)+"%":"—";
const eatDate=v=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
const eatTime=v=>v?new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(v))+" EAT":"Kickoff TBC";
const dateLabel=d=>new Date(d+"T12:00:00+03:00").toLocaleDateString("en-KE",{timeZone:"Africa/Nairobi",weekday:"short",day:"numeric",month:"short"});
const liveStatus=s=>/^(live|inplay|1h|2h|ht|et|bt|pen)$/i.test(String(s||"").trim());
const todayEAT=()=>eatDate(new Date());
const isFinished=r=>r.result_status==="finished"||(/^(finished|complete|completed|ft|aet)$/i.test(String(r.status||""))&&r.home_score!==null&&r.away_score!==null);
const isUpcomingOrLive=r=>isFinished(r)||liveStatus(r.status)||((r.kickoff_at?new Date(r.kickoff_at).getTime():Date.parse((r.match_date||"")+"T23:59:59+03:00"))>=Date.now());
function modelFor(r){const a=r.model_predictions||{},m=a[r.selected_model]||a.dc_v2||a.dc_base;if(!m)return null;return {m,p:{...(m.raw||{}),...(m.calibrated||{})}};}
function probs(r){
 const x=modelFor(r);if(!x||!r.model_ready||r.model_stale===true)return null;
 const p=x.p,home=Number(p.home),draw=Number(p.draw),away=Number(p.away);
 const over15=Number(p["over_1.5"]),over25=Number(p["over_2.5"]),over35=Number(p["over_3.5"]),btts=Number(p.btts_yes??p.btts);
 const valid=v=>Number.isFinite(v)&&v>=0&&v<=1?v:null;
 return {home:valid(home),draw:valid(draw)??(valid(home)!==null&&valid(away)!==null?valid(1-home-away):null),away:valid(away),btts:valid(btts),noBtts:valid(btts)!==null?1-btts:null,o15:valid(over15),u15:valid(over15)!==null?1-over15:null,o25:valid(over25),u25:valid(over25)!==null?1-over25:null,o35:valid(over35),u35:valid(over35)!==null?1-over35:null,model:x.m.model||r.selected_model};
}
function marketLine(label,values){
 const valid=values.map(x=>x[1]).filter(v=>Number.isFinite(v)),best=valid.length?Math.max(...valid):null;
 return '<div class="compact-market"><span class="compact-market-name">'+label+'</span><div class="compact-values">'+values.map(([name,value])=>'<span class="'+(best!==null&&value===best?'best-value':'')+'"><small>'+name+'</small><b>'+pct(value)+'</b></span>').join("")+'</div></div>';
}
function card(r){
 const p=probs(r),ready=!!p,isToday=(r.kickoff_at?eatDate(r.kickoff_at):r.match_date)===todayEAT(),isLive=liveStatus(r.status),isFinal=isFinished(r);
 const status=isLive?'<span class="fixture-state live">LIVE</span>':isFinal?'<span class="fixture-state finished">FINISHED</span>':ready?'<span class="fixture-state ready">MODEL READY</span>':'<span class="fixture-state pending">'+(r.model_stale===true?"STALE":r.model_predictions?"NOT CLEARED":"PENDING")+'</span>';
 const markets=ready
  ? '<div class="compact-markets">'+
    marketLine("1X2",[["1",p.home],["X",p.draw],["2",p.away]])+
    marketLine("BTTS",[["Yes",p.btts],["No",p.noBtts]])+
    marketLine("Goals 1.5",[["Over",p.o15],["Under",p.u15]])+
    marketLine("Goals 2.5",[["Over",p.o25],["Under",p.u25]])+
    marketLine("Goals 3.5",[["Over",p.o35],["Under",p.u35]])+
    '</div><div class="compact-foot">'+esc(p.model||"Model")+' · probabilities, not odds</div>'
  : '<div class="compact-no-model">'+(r.model_stale===true?"Model data is stale.":r.model_predictions?"Model has not cleared its quality checks.":"Model predictions are not available yet.")+'</div>';
 const day=r.kickoff_at?dateLabel(eatDate(r.kickoff_at)):dateLabel(r.match_date);
 return '<article class="fixture-tile '+(isToday?"today-match ":"")+(isLive?"live-match ":"")+(isFinal?"finished-match":"")+'"><div class="tile-top"><span class="tile-league">'+esc(r.country||"")+(r.country&&r.league_name?" · ":"")+esc(r.league_name||r.league_code||"Football")+'</span>'+status+'</div><div class="tile-date">'+(isLive?"LIVE · ":isFinal?"FULL TIME · ":isToday?"TODAY · ":"")+esc(day)+' · '+esc(isFinal?"FT":r.kickoff_at?eatTime(r.kickoff_at):r.kickoff_utc?r.kickoff_utc+" UTC":"Kickoff TBC")+'</div><div class="tile-teams"><strong>'+esc(r.home_team)+'</strong><span class="tile-score">'+(isFinal?esc(r.home_score)+" – "+esc(r.away_score):"vs")+'</span><strong>'+esc(r.away_team)+'</strong></div>'+markets+(r.provider_url?'<a class="tile-source" href="'+esc(r.provider_url)+'" target="_blank" rel="noopener noreferrer">Match source ↗</a>':"")+'</article>';
}
function visible(){return state.rows.filter(r=>{const d=r.kickoff_at?eatDate(r.kickoff_at):r.match_date;if(state.date==="today"&&d!==todayEAT())return false;if(state.date==="tomorrow"&&d!==eatDate(new Date(Date.now()+86400000)))return false;if(state.league!=="all"&&state.league!==r.league_code)return false;if(state.search&&![r.home_team,r.away_team,r.league_name,r.country].join(" ").toLowerCase().includes(state.search))return false;return true;});}
function render(){
 const rows=visible(),shown=rows.slice(0,state.visibleLimit);$("#matchGrid").innerHTML=rows.length?shown.map(card).join(""):'<div class="empty-state"><strong>No fixtures match those filters.</strong>Try another date, league or search.</div>';
 $("#shownCount").textContent=rows.length?("Showing "+shown.length+" of "+rows.length):"0";
 const remaining=Math.max(0,rows.length-shown.length);$("#loadMoreWrap").hidden=remaining===0;$("#loadMoreMatches").textContent="See more games · "+Math.min(25,remaining)+" more";$("#loadMoreHint").textContent=remaining?remaining+" remaining":"";
 const latest=state.rows.map(r=>r.fetched_at).filter(Boolean).sort().at(-1),ageHours=latest?(Date.now()-new Date(latest).getTime())/36e5:null;
 $("#lastUpdated").textContent=latest?"Feed last imported "+new Date(latest).toLocaleString("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"})+" EAT"+(ageHours>24?" · STALE — refresh required":" · Fresh"):"Awaiting first import";
 $("#lastUpdated").classList.toggle("feed-stale",ageHours>24);
 document.querySelectorAll("[data-date]").forEach(b=>b.classList.toggle("active",b.dataset.date===state.date));
}
async function load(){
 if(typeof supabaseClient==="undefined"||!supabaseClient){$("#matchGrid").innerHTML='<div class="empty-state"><strong>Fixtures can’t load right now.</strong>Please refresh in a moment.</div>';return;}
 $("#matchGrid").innerHTML='<div class="empty-state">Loading upcoming fixture feed…</div>';
 const since=new Date(Date.now()-7*86400000).toISOString().slice(0,10);const {data,error}=await supabaseClient.from("football_charts_matches").select("slug,match_date,kickoff_at,kickoff_utc,status,league_code,country,league_name,home_team,away_team,home_score,away_score,result_status,result_fetched_at,provider_url,model_predictions,selected_model,model_computed_at,model_data_through,model_stale,matches_behind,model_ready,attribution,fetched_at").gte("match_date",since).order("match_date",{ascending:false}).order("kickoff_at",{ascending:false}).limit(1500);
 if(error){$("#matchGrid").innerHTML='<div class="empty-state"><strong>Could not load fixture feed.</strong>'+esc(error.message)+'</div>';return;}
 state.rows=(data||[]).filter(isUpcomingOrLive).sort((a,b)=>{const group=r=>liveStatus(r.status)?0:isFinished(r)?1:2;const g=group(a)-group(b);if(g)return g;const ta=Date.parse(a.kickoff_at||a.match_date),tb=Date.parse(b.kickoff_at||b.match_date);return group(a)===1?tb-ta:ta-tb;});
 const leagues=[...new Map(state.rows.filter(r=>r.league_code).map(r=>[r.league_code,r.league_name||r.league_code])).entries()].sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
 $("#leagueFilter").innerHTML='<option value="all">All leagues</option>'+leagues.map(([c,n])=>'<option value="'+esc(c)+'">'+esc(n)+'</option>').join("");
 render();
}
document.querySelectorAll("[data-date]").forEach(b=>b.addEventListener("click",()=>{state.date=b.dataset.date;state.visibleLimit=25;render();}));
$("#searchMatches").addEventListener("input",e=>{state.search=e.target.value.trim().toLowerCase();state.visibleLimit=25;render();});
$("#leagueFilter").addEventListener("change",e=>{state.league=e.target.value;state.visibleLimit=25;render();});
$("#refreshFeed").addEventListener("click",load);
$("#loadMoreMatches").addEventListener("click",()=>{state.visibleLimit+=25;render();});
const today=eatDate(new Date());const shortDay=d=>d.toLocaleDateString("en-GB",{timeZone:"Africa/Nairobi",day:"numeric",month:"short"});$("#dateToday").textContent="Today · "+shortDay(new Date());$("#dateTomorrow").textContent="Tomorrow · "+shortDay(new Date(Date.now()+86400000));load();
})();