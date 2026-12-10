(() => {
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const TZ="Africa/Nairobi";
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const shift=(date,days)=>{const d=new Date(date+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
const pretty=date=>new Date(date+"T12:00:00Z").toLocaleDateString("en-KE",{timeZone:TZ,weekday:"long",day:"numeric",month:"long",year:"numeric"});
const time=value=>value?new Date(value).toLocaleTimeString("en-KE",{timeZone:TZ,hour:"2-digit",minute:"2-digit",hour12:false})+" EAT":"Kickoff unavailable";
const marketName=k=>({"straight-wins":"Straight win (1X2)","btts":"Both teams to score","over-2.5":"Over 2.5 goals","under-2.5":"Under 2.5 goals","over-1.5":"Over 1.5 goals","under-1.5":"Under 1.5 goals","over-3.5":"Over 3.5 goals","under-3.5":"Under 3.5 goals"}[k]||k||"—");
const resultMeta=s=>({"won":["✓","Won","status-won"],"lost":["✕","Lost","status-lost"],"void":["—","Void","status-void"]}[String(s||"").toLowerCase()]||["●","Pending","status-pending"]);
const rate=(w,l)=>w+l?((w/(w+l))*100).toFixed(1)+"%":"—";
const state={date:today(),oldest:null};
const PICK_FIELDS="id,prediction_date,fixture_slug,match_date,kickoff_at,league,country,home_team,away_team,market_key,market,selection,label,probability,confidence,model,model_version,result_status,final_home_score,final_away_score,created_at";
const FIXTURE_FIELDS="slug,match_date,kickoff_at,status,league_code,country,league_name,home_team,away_team,home_score,away_score,result_status,provider_url,fetched_at";
const LEGACY_FIXTURE_FIELDS="fixture_id,fixture_date,kickoff,league,country,home_team,away_team,status,api_status,home_score,away_score,source";
const LEGACY_PICK_FIELDS="id,fixture_id,fixture_date,kickoff,league,home_team,away_team,pick,confidence,category,result,verdict,publication_status,home_score,away_score,final_status,created_at";
async function readAll(table,fields,orderColumn){let all=[],from=0;for(let page=0;page<20;page++){const {data,error}=await supabaseClient.from(table).select(fields).order(orderColumn,{ascending:true}).range(from,from+999);if(error)throw error;const batch=data||[];all.push(...batch);if(batch.length<1000)break;from+=1000;}return all;}
async function readDate(table,fields,dateColumn,date){const {data,error}=await supabaseClient.from(table).select(fields).eq(dateColumn,date).order(dateColumn,{ascending:true}).limit(1000);if(error)throw error;return data||[];}
function setSummary(rows){
 const won=rows.filter(r=>r.result_status==="won").length,lost=rows.filter(r=>r.result_status==="lost").length;
 $("#archiveTotal").textContent=rows.length;$("#archiveSettled").textContent=won+lost;$("#archiveWins").textContent=won;$("#archiveRate").textContent=rate(won,lost);
 const keys=["straight-wins","btts","over-2.5","under-2.5","over-1.5","under-1.5","over-3.5","under-3.5"];
 $("#archiveMarketStats").innerHTML=keys.map(k=>{const group=rows.filter(r=>r.market_key===k),w=group.filter(r=>r.result_status==="won").length,l=group.filter(r=>r.result_status==="lost").length;return '<tr><td><strong>'+esc(marketName(k))+'</strong></td><td>'+(w+l)+'</td><td class="status-won">'+w+'</td><td class="status-lost">'+l+'</td><td><strong>'+rate(w,l)+'</strong></td></tr>';}).join("");
}
function fixtureCard(r,legacy=false){
 const home=r.home_team||"Home team",away=r.away_team||"Away team",finished=legacy?/^(finished|ft|aet|complete|completed)$/i.test(String(r.status||r.api_status||"")):r.result_status==="finished";
 const hasScore=r.home_score!==null&&r.home_score!==undefined&&r.away_score!==null&&r.away_score!==undefined;
 const score=hasScore?'<strong class="archive-score">'+esc(r.home_score)+' – '+esc(r.away_score)+'</strong>':'<span class="archive-no-score">Score pending</span>';
 const competition=legacy?(r.league||"Legacy competition"):(r.league_name||r.league_code||"Competition");
 const kickoff=legacy?r.kickoff:r.kickoff_at;
 return '<article class="archive-record"><div class="archive-record-top"><span>'+esc(r.country||"")+(r.country?" · ":"")+esc(competition)+'</span><span class="archive-record-source '+(legacy?"legacy":"")+'">'+(legacy?"Legacy fixtures":"Football Charts")+'</span></div><div class="archive-record-main"><div class="archive-team-pair"><strong>'+esc(home)+'</strong><span>vs</span><strong>'+esc(away)+'</strong></div>'+score+'</div><div class="archive-record-foot"><span>'+esc(time(kickoff))+'</span><span>'+(finished&&hasScore?"Full time":esc(r.status||r.api_status||"Fixture"))+'</span></div>'+(r.provider_url?'<a class="archive-source-link" href="'+esc(r.provider_url)+'" target="_blank" rel="noopener noreferrer">Match source ↗</a>':"")+'</article>';
}
function pickCard(r,legacy=false){
 const status=legacy?(String(r.verdict||r.result||"").toLowerCase().includes("win")?"won":String(r.verdict||r.result||"").toLowerCase().includes("loss")?"lost":"pending"):r.result_status;
 const [mark,label,cls]=resultMeta(status);
 const publishDate=legacy?(r.created_at||r.fixture_date):r.prediction_date;
 const fixtureDate=r.match_date||r.fixture_date;
 const selection=legacy?(r.pick||"Legacy pick"):(r.label||r.selection||"Selection");
 const confidence=r.confidence==null?"—":Number(r.confidence)+"%";
 const scoreHome=legacy?r.home_score:r.final_home_score,scoreAway=legacy?r.away_score:r.final_away_score;
 const score=scoreHome!==null&&scoreHome!==undefined&&scoreAway!==null&&scoreAway!==undefined?" · FT "+scoreHome+"–"+scoreAway:"";
 return '<article class="archive-record archive-pick-record"><div class="archive-record-top"><span>'+esc(r.league||"Football")+'</span><span class="archive-record-source '+(legacy?"legacy":"")+'">'+(legacy?"Legacy prediction":"Published snapshot")+'</span></div><div class="archive-pick-fixture"><strong>'+esc(r.home_team)+' <span>vs</span> '+esc(r.away_team)+'</strong><small>Published '+esc(String(publishDate||"").slice(0,10))+' · Fixture '+esc(String(fixtureDate||"").slice(0,10))+' · '+esc(time(r.kickoff_at||r.kickoff))+'</small></div><div class="archive-pick-meta"><div><span class="archive-market-name">'+esc(legacy?(r.category||"Legacy market"):marketName(r.market_key))+'</span><strong>'+esc(selection)+'</strong><small>Confidence: '+esc(confidence)+'</small></div><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span></div><div class="archive-record-foot"><span>'+esc(legacy?"Historical legacy record":"Original published selection")+'</span><span>'+esc(score)+'</span></div></article>';
}
async function loadSummary(){
 const rows=await readAll("daily_prediction_picks",PICK_FIELDS,"prediction_date");setSummary(rows);
 const legacy=await readAll("fixtures","fixture_date,fixture_id","fixture_date").catch(()=>[]);
 const fc=await readAll("football_charts_matches","match_date","match_date").catch(()=>[]);
 const dates=[...legacy.map(x=>x.fixture_date),...fc.map(x=>x.match_date),...rows.flatMap(x=>[x.prediction_date,x.match_date])].filter(Boolean).sort();
 state.oldest=dates[0]||null;
 $("#archiveDateStatus").textContent=state.oldest?"Saved records from "+state.oldest+" onward":"No saved date coverage yet";
 $("#archiveOldest").disabled=!state.oldest;
}
async function loadDate(date){
 state.date=date;$("#archiveDate").value=date;$("#archiveDateHeading").textContent=pretty(date);$("#archiveLoadStatus").textContent="Loading records…";
 $("#archiveFixtures").innerHTML='<div class="empty-state">Loading fixtures…</div>';$("#archivePicks").innerHTML='<div class="empty-state">Loading predictions…</div>';$("#archiveLegacy").innerHTML='<div class="empty-state">Loading legacy records…</div>';
 try{
  const [fixtures,legacyFixtures,picksByPublish,picksByFixture,legacyPicks]=await Promise.all([
   readDate("football_charts_matches",FIXTURE_FIELDS,"match_date",date),
   readDate("fixtures",LEGACY_FIXTURE_FIELDS,"fixture_date",date).catch(()=>[]),
   readDate("daily_prediction_picks",PICK_FIELDS,"prediction_date",date),
   readDate("daily_prediction_picks",PICK_FIELDS,"match_date",date),
   readDate("predictions",LEGACY_PICK_FIELDS,"fixture_date",date).catch(()=>[])
  ]);
  const picks=[...new Map([...picksByPublish,...picksByFixture].map(x=>[x.id,x])).values()].sort((a,b)=>String(a.kickoff_at||"").localeCompare(String(b.kickoff_at||"")));
  const legacyPickIds=new Set(legacyPicks.map(x=>String(x.fixture_id)));
  const fixtureHtml=[...fixtures.map(x=>fixtureCard(x)),...legacyFixtures.map(x=>fixtureCard(x,true))];
  $("#archiveFixtures").innerHTML=fixtureHtml.length?fixtureHtml.join(""):'<div class="archive-empty"><strong>No fixtures saved for this date.</strong><span>Choose another date or move backwards/forwards. Empty dates are intentionally retained.</span></div>';
  $("#archivePicks").innerHTML=picks.length?picks.map(x=>pickCard(x)).join(""):'<div class="archive-empty"><strong>No new-system predictions recorded for this date.</strong><span>We only display picks that were actually published and saved. A blank date is not evidence of a prediction.</span></div>';
  $("#archiveLegacy").innerHTML=legacyPicks.length?legacyPicks.map(x=>pickCard(x,true)).join(""):'<div class="archive-empty"><strong>No legacy predictions recorded for this date.</strong><span>Legacy fixture records may still appear above, but are not included in new-system performance.</span></div>';
  $("#dayFixtureCount").textContent=fixtures.length+legacyFixtures.length;$("#dayPickCount").textContent=picks.length;$("#dayLegacyCount").textContent=legacyPicks.length;
  $("#archiveIntegrityNote").textContent="Data sources: Football Charts fixture archive, immutable daily_prediction_picks publication ledger, and the older fixtures/predictions tables. A prediction is shown against its publication date and fixture date; those dates can differ. Only the immutable publication ledger feeds the verified market performance figures.";
  $("#archiveLoadStatus").textContent="Loaded · "+(fixtures.length+legacyFixtures.length)+" fixtures · "+picks.length+" published picks";
 }catch(error){
  $("#archiveLoadStatus").textContent="Could not load this date";
  $("#archiveFixtures").innerHTML='<div class="archive-empty"><strong>Archive request failed.</strong><span>'+esc(error.message||error)+'</span></div>';
  $("#archivePicks").innerHTML='<div class="archive-empty">Prediction records unavailable.</div>';
  $("#archiveLegacy").innerHTML='<div class="archive-empty">Legacy records unavailable.</div>';
 }
}
function navigate(days){loadDate(shift(state.date,days));}
function bind(){
 $("#archiveDate").addEventListener("change",e=>{if(e.target.value)loadDate(e.target.value);});
 $("#archivePrev").addEventListener("click",()=>navigate(-1));$("#archiveNext").addEventListener("click",()=>navigate(1));
 document.querySelectorAll("[data-offset]").forEach(b=>b.addEventListener("click",()=>loadDate(shift(today(),Number(b.dataset.offset)))));
 $("#archiveOldest").addEventListener("click",()=>{if(state.oldest)loadDate(state.oldest);});
}
async function init(){
 if(!supabaseClient){$("#archiveLoadStatus").textContent="Database connection unavailable";return;}
 bind();$("#archiveDate").value=state.date;
 try{await loadSummary();}catch(error){$("#archiveDateStatus").textContent="Performance summary unavailable: "+(error.message||error);}
 await loadDate(state.date);
}
init();
})();