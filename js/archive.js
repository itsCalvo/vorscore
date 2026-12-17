(() => {
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const TZ="Africa/Nairobi";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const shift=(date,days)=>{const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
const pretty=date=>new Date(date+"T12:00:00Z").toLocaleDateString("en-KE",{timeZone:TZ,weekday:"long",day:"numeric",month:"long",year:"numeric"});
const time=v=>v?new Date(v).toLocaleTimeString("en-KE",{timeZone:TZ,hour:"2-digit",minute:"2-digit",hour12:false})+" EAT":"Kickoff TBC";
let fixtureStatusMap=new Map();
const LIVE_CODES=new Set(["1h","2h","ht","et","bt","live","inplay","in_play"]);
const FINISHED_CODES=new Set(["ft","aet","pen","finished","full_time","fulltime","complete","completed"]);
const EXCEPTION_CODES=new Set(["postponed","cancelled","canceled","abandoned","suspended"]);
const code=v=>String(v??"").trim().toLowerCase().replace(/[ -]+/g,"_");
async function loadFixtureStatuses(rows){
 fixtureStatusMap=new Map();const slugs=[...new Set((rows||[]).map(r=>r.fixture_slug).filter(Boolean))];
 for(let i=0;i<slugs.length;i+=150){try{const {data,error}=await supabaseClient.from("football_charts_matches").select("slug,status,result_status,home_score,away_score").in("slug",slugs.slice(i,i+150));if(!error)(data||[]).forEach(x=>fixtureStatusMap.set(x.slug,x));}catch(_e){}}
}
function matchStatus(r){
 const api=fixtureStatusMap.get(r.fixture_slug)||{},raw=code(api.status||api.result_status),kickoff=Date.parse(r.kickoff_at||""),elapsed=Number.isFinite(kickoff)?Math.floor((Date.now()-kickoff)/60000):null;
 if(EXCEPTION_CODES.has(raw))return {label:raw.replace("_"," ").toUpperCase(),cls:"match-status-exception"};
 if(FINISHED_CODES.has(raw)||code(api.result_status)==="finished")return {label:"FINISHED",cls:"match-status-finished"};
 if(LIVE_CODES.has(raw))return {label:raw==="ht"?"HALF-TIME":"LIVE"+(elapsed!==null&&elapsed>=0?" · "+Math.min(elapsed,120)+"′":""),cls:"match-status-live"};
 if(elapsed===null)return {label:"KICKOFF TBC",cls:"match-status-pending"};
 if(elapsed<0)return {label:"PENDING",cls:"match-status-pending"};
 if(elapsed<90)return {label:"LIVE · "+elapsed+"′",cls:"match-status-live"};
 return {label:"FINISHED · AWAITING SCORE",cls:"match-status-finished"};
}
const markets=[
 ["straight-wins","Straight Wins (1X2)"],["btts","Both Teams to Score"],
 ["over-1.5","Over 1.5"],["under-1.5","Under 1.5"],
 ["over-2.5","Over 2.5"],["under-2.5","Under 2.5"],
 ["over-3.5","Over 3.5"],["under-3.5","Under 3.5"]
];
const meta=s=>({"won":["✓","Won","status-won"],"lost":["✕","Lost","status-lost"],"void":["—","Void","status-void"]}[String(s||"").toLowerCase()]||["●","Pending","status-pending"]);
const rate=(w,l)=>w+l?((w/(w+l))*100).toFixed(1)+"%":"—";
const state={date:today(),oldest:null,market:"straight-wins",rows:[]};
const FIELDS="id,prediction_date,fixture_slug,kickoff_at,league,country,home_team,away_team,market_key,selection,label,confidence,result_status,final_home_score,final_away_score";
async function readAll(){let all=[],from=0;for(let i=0;i<30;i++){const {data,error}=await supabaseClient.from("daily_prediction_picks").select("prediction_date,kickoff_at,result_status").lte("kickoff_at",new Date().toISOString()).order("prediction_date",{ascending:true}).range(from,from+999);if(error)throw error;const batch=data||[];all.push(...batch);if(batch.length<1000)break;from+=1000;}return all;}
function updateGlobal(rows){
 const statuses=rows.map(x=>String(x.result_status||"pending").toLowerCase());
 const w=statuses.filter(x=>x==="won").length;
 const l=statuses.filter(x=>x==="lost").length;
 const v=statuses.filter(x=>x==="void").length;
 const p=statuses.filter(x=>!["won","lost","void"].includes(x)).length;
 const graded=w+l;
 $("#archiveTotal").textContent=rows.length.toLocaleString("en-KE");
 $("#archiveWins").textContent=w.toLocaleString("en-KE");
 $("#archiveLosses").textContent=l.toLocaleString("en-KE");
 $("#archiveVoids").textContent=v.toLocaleString("en-KE");
 $("#archivePending").textContent=p.toLocaleString("en-KE");
 $("#archiveRate").textContent=rate(w,l);
 $("#archiveRateNote").textContent=graded?graded.toLocaleString("en-KE")+" graded · "+w+"W / "+l+"L":"No graded picks yet";
}
function renderTabs(){
 $("#archiveMarketTabs").innerHTML=markets.map(([id,label])=>{const n=state.rows.filter(x=>x.market_key===id).length;return '<button class="market-tab'+(state.market===id?' active':'')+'" type="button" role="tab" aria-selected="'+(state.market===id)+'" data-market="'+id+'">'+esc(label)+' <span>'+n+'</span></button>';}).join("");
 $("#archiveMarketTabs").querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>{state.market=b.dataset.market;renderTabs();renderPicks();}));
}
function renderPicks(){
 const rows=state.rows.filter(x=>x.market_key===state.market).sort((a,b)=>String(a.kickoff_at||"").localeCompare(String(b.kickoff_at||"")));
 if(!rows.length){$("#archivePicks").innerHTML='<div class="archive-empty"><strong>No published picks in this market for this date.</strong><span>Only actual VorScore selections are archived. Empty markets stay empty.</span></div>';return;}
 $("#archivePicks").innerHTML=rows.map(r=>{
  const [symbol,status,cls]=meta(r.result_status),match=matchStatus(r),api=fixtureStatusMap.get(r.fixture_slug)||{},homeScore=r.final_home_score??api.home_score,awayScore=r.final_away_score??api.away_score,score=homeScore!==null&&homeScore!==undefined&&awayScore!==null&&awayScore!==undefined?"FT "+homeScore+"–"+awayScore:"Awaiting verified score";
  const conf=r.confidence==null?"—":(Number(r.confidence)/10).toFixed(1)+"/10";
  return '<article class="archive-record archive-pick-record"><div class="archive-record-top"><span>'+esc([r.country,r.league].filter(Boolean).join(" · ")||"Football")+'</span><span class="archive-record-source">Published pick</span></div><div class="archive-pick-fixture"><strong>'+esc(r.home_team)+' <span>vs</span> '+esc(r.away_team)+'</strong><small>'+esc(time(r.kickoff_at))+'</small></div><div class="archive-pick-meta"><div><span class="match-status '+match.cls+'">'+esc(match.label)+'</span><span class="archive-market-name">'+esc(markets.find(x=>x[0]===r.market_key)?.[1]||r.market_key)+'</span><strong>'+esc(r.label||r.selection||"Selection")+'</strong><small>Confidence: '+esc(conf)+'</small></div><span class="pick-status '+cls+'"><b>'+symbol+'</b> '+status+'</span></div><div class="archive-record-foot"><span>'+esc(score)+'</span><span>Prediction ledger</span></div></article>';
 }).join("");
}
async function loadDate(date){
 state.date=date;$("#archiveDate").value=date;syncDateControls();$("#archiveDateHeading").textContent=pretty(date);$("#archiveLoadStatus").textContent="Loading…";$("#archivePicks").innerHTML='<div class="empty-state">Loading published picks…</div>';
 try{
  const {data,error}=await supabaseClient.from("daily_prediction_picks").select(FIELDS).eq("prediction_date",date).lte("kickoff_at",new Date().toISOString()).order("kickoff_at",{ascending:true}).limit(1000);
  if(error)throw error;
  state.rows=data||[];
  await loadFixtureStatuses(state.rows);
  const settled=state.rows.filter(x=>["won","lost","void"].includes(String(x.result_status).toLowerCase())).length;
  $("#dayPickCount").textContent=state.rows.length;$("#daySettledCount").textContent=settled;
  $("#archiveLoadStatus").textContent=state.rows.length+" picks · "+settled+" settled";
  renderTabs();renderPicks();
 }catch(e){$("#archiveLoadStatus").textContent="Could not load";$("#archivePicks").innerHTML='<div class="archive-empty"><strong>Results unavailable.</strong><span>'+esc(e.message||e)+'</span></div>';}
}
function syncDateControls(){
 $("#archivePrev").disabled=!state.oldest||state.date<=state.oldest;
 $("#archiveNext").disabled=state.date>=today();
 $("#archiveDate").max=today();
}
function bind(){
 $("#archiveDate").addEventListener("change",e=>{if(e.target.value&&e.target.value<=today())loadDate(e.target.value);else e.target.value=state.date;});
 $("#archivePrev").addEventListener("click",()=>{if(state.oldest&&state.date>state.oldest)loadDate(shift(state.date,-1));});
 $("#archiveNext").addEventListener("click",()=>{if(state.date<today())loadDate(shift(state.date,1));});
 document.querySelectorAll("[data-offset]").forEach(b=>b.addEventListener("click",()=>loadDate(shift(today(),Number(b.dataset.offset)))));
}
async function init(){
 if(!supabaseClient){$("#archiveLoadStatus").textContent="Results can’t load right now. Please refresh in a moment.";return;}
 bind();$("#archiveDate").max=today();$("#archiveDate").value=state.date;
 try{
  const rows=await readAll();const dates=rows.map(x=>x.prediction_date).filter(Boolean).sort();
  state.oldest=dates[0]||null;$("#archiveDateStatus").textContent=state.oldest?"Records since "+pretty(state.oldest):"No published records yet";
  updateGlobal(rows);syncDateControls();
 }catch(e){$("#archiveDateStatus").textContent="Archive summary unavailable";}
 await loadDate(state.date);
 setInterval(()=>{if(state.rows.length)renderPicks();},15000);
 setInterval(()=>loadDate(state.date),60000);
}
init();
})();