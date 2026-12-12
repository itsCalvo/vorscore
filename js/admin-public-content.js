(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(new Date());
  const state = { picks: [], accumulators: [], editingPickId: null, editingAccumulatorId: null };
  const products = { high_five:'Odds Five', super_10:'Odds Ten', vip_doubles:'Odds 2 VIP', vip_rollover:'Rollover VIP' };

  function status(el, message, ok=false){
    $(el).textContent = message;
    $(el).className = 'status-msg ' + (ok ? 'ok' : 'err');
  }
  function localDateTime(value){
    if(!value) return '';
    const d = new Date(value);
    const parts = new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
    return parts.replace(' ','T');
  }
  function isoFromLocal(value){
    if(!value) return null;
    // datetime-local is entered in the admin's Nairobi timezone.
    return new Date(value + ':00+03:00').toISOString();
  }
  function resetPickForm(){
    state.editingPickId = null;
    ['pickHome','pickAway','pickLeague','pickKickoff','pickSelection','pickLabel','pickConfidence','pickHomeScore','pickAwayScore'].forEach(id => $(id).value='');
    $('pickMarket').value='straight-wins'; $('pickResult').value='pending';
    $('pickEditorTitle').textContent='Edit public pick';
    $('pickEditorHint').textContent='Select Edit on a public pick to load it here.';
    $('pickSaveBtn').textContent='Save public pick';
    $('publicPickEditor').hidden=true;
  }
  const marketOrder=['straight-wins','over-1.5','under-1.5','btts','over-2.5','under-2.5','over-3.5','under-3.5'];
  const marketLabels={'straight-wins':'Straight wins · 1X2','over-1.5':'Over 1.5','under-1.5':'Under 1.5','btts':'Both teams to score','over-2.5':'Over 2.5','under-2.5':'Under 2.5','over-3.5':'Over 3.5','under-3.5':'Under 3.5'};
  const statusMeta=s=>({won:['✓','Won','status-won'],lost:['✕','Lost','status-lost'],void:['—','Void','status-void']}[s]||['●','Pending','status-pending']);
  function renderPublicMarket(group){
    const rows=(group.picks||[]).map(p=>{
      const [mark,label,cls]=statusMeta(p.result_status);
      return '<tr><td data-label="Fixture"><div class="fixture-cell"><strong>'+esc(p.home_team)+' <span>vs</span> '+esc(p.away_team)+'</strong><small>'+esc((p.country?p.country+' · ':'')+p.league)+' · '+esc(p.kickoff_at?new Date(p.kickoff_at).toLocaleDateString('en-KE',{timeZone:'Africa/Nairobi',weekday:'short',day:'numeric',month:'short'}):'Date TBC')+' '+esc(p.kickoff_at?new Date(p.kickoff_at).toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false})+' EAT':'Kickoff TBC')+'</small></div></td><td data-label="Prediction"><strong>'+esc(p.label)+'</strong></td><td data-label="Confidence" class="confidence-cell">'+esc(p.confidence)+'%</td><td data-label="Result"><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span>'+(p.final_home_score!==null&&p.final_away_score!==null?'<small class="score-line">FT '+esc(p.final_home_score)+'–'+esc(p.final_away_score)+'</small>':'')+'</td><td class="admin-pick-action"><button class="icon-link" type="button" data-edit-public-pick="'+esc(p.id)+'">Edit pick</button></td></tr>';
    }).join('');
    return '<section class="market-section admin-market-section"><div class="market-table-head"><div><p class="eyebrow">Public market</p><h3>'+esc(group.label)+'</h3></div><span class="market-count">'+group.picks.length+' '+(group.picks.length===1?'pick':'picks')+'</span></div>'+(rows?'<div class="table-wrap"><table class="pick-table admin-pick-table"><thead><tr><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th><th>Manage</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state"><strong>No selections in this market today.</strong> We do not fill categories just to meet a quota.</div>')+'</section>';
  }
  function bindPublicPickEdits(){
    $('publicPickBoard').querySelectorAll('[data-edit-public-pick]').forEach(button=>button.addEventListener('click',()=>editPublicPick(button.dataset.editPublicPick)));
  }
  async function loadPublicPicks(){
    $('publicPicksDate').value=today();
    $('publicPickBoard').innerHTML='<div class="empty-state">Loading the live public selection board…</div>';
    $('publicMarketTabs').innerHTML='';
    let response,data;
    try{
      response=await fetch(SUPABASE_URL+'/functions/v1/daily-picks',{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:'{}'});
      try{data=await response.json();}catch(_){data={ok:false,error:'The public selection service returned an invalid response.'};}
    }catch(error){
      $('publicPickBoard').innerHTML='<div class="empty-state">Could not reach the public selection service: '+esc(error.message||error)+'</div>';return;
    }
    if(!response.ok||!data.ok){$('publicPickBoard').innerHTML='<div class="empty-state">'+esc(data.error||'Could not load the public board.')+'</div>';return;}
    const groups=data.groups||[];
    const ordered=marketOrder.map(id=>groups.find(g=>g.id===id)||{id,label:marketLabels[id],picks:[]});
    state.picks=ordered.flatMap(g=>g.picks||[]);
    $('publicPicksMeta').textContent=(data.stats?.selected??state.picks.length)+' picks · '+data.date+' · live public-board feed · '+(data.stats?.markets_published??groups.length)+' active markets';
    $('publicMarketTabs').innerHTML=ordered.map(g=>'<button class="market-tab'+(g.id==='straight-wins'?' active':'')+'" type="button" role="tab" aria-selected="'+(g.id==='straight-wins')+'" data-market="'+esc(g.id)+'">'+esc(g.id==='straight-wins'?'Straight Wins (1X2)':g.label)+'</button>').join('');
    $('publicMarketTabs').querySelectorAll('.market-tab').forEach(button=>button.addEventListener('click',()=>{
      const selected=ordered.find(g=>g.id===button.dataset.market);if(!selected)return;
      $('publicMarketTabs').querySelectorAll('.market-tab').forEach(tab=>{const active=tab===button;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));});
      $('publicPickBoard').innerHTML=renderPublicMarket(selected);bindPublicPickEdits();
    }));
    let hero=state.picks.slice().sort((a,b)=>Number(b.confidence)-Number(a.confidence)||Number(b.probability||0)-Number(a.probability||0))[0];
    let heroMode='MODEL RANKED';
    try{
      const {data:override}=await supabaseClient.from('homepage_featured_pick').select('pick_id,prediction_date').eq('id',1).maybeSingle();
      if(override?.pick_id&&override.prediction_date===data.date){
        const selected=state.picks.find(p=>p.id===override.pick_id);
        if(selected){hero=selected;heroMode='ADMIN SELECTED';}
      }
    }catch(_){}
    if(hero){
      $('publicFeaturedPreview').innerHTML='<div class="admin-featured-kicker">PUBLIC HOMEPAGE · TOP PICK · '+esc(heroMode)+'</div><div class="admin-featured-fixture"><strong>'+esc(hero.home_team)+'</strong><span>VS</span><strong>'+esc(hero.away_team)+'</strong></div><div class="admin-featured-meta">'+esc(hero.country||'')+' · '+esc(hero.league||'')+' · '+esc(hero.label)+' · '+esc(hero.confidence)+'% confidence</div>';
    }else{$('publicFeaturedPreview').innerHTML='<div class="empty-state">No qualified public pick is available today.</div>';}
    const first=ordered.find(g=>g.id==='straight-wins');
    $('publicPickBoard').innerHTML=renderPublicMarket(first);bindPublicPickEdits();
  }
  $('pickSaveBtn').addEventListener('click',async()=>{
    if(!state.editingPickId){status('publicPickStatus','Choose a public pick first.');return;}
    const confidence=Number($('pickConfidence').value);
    if(!Number.isFinite(confidence)||confidence<0||confidence>100){status('publicPickStatus','Confidence must be between 0 and 100.');return;}
    const result=$('pickResult').value;
    const homeScore=$('pickHomeScore').value===''?null:Number($('pickHomeScore').value);
    const awayScore=$('pickAwayScore').value===''?null:Number($('pickAwayScore').value);
    if((homeScore===null)!==(awayScore===null)){status('publicPickStatus','Enter both scores, or leave both blank.');return;}
    const marketKey=$('pickMarket').value;
    const marketName=marketKey==='straight-wins'?'1X2':marketKey==='btts'?'BTTS':'GOALS';
    const payload={
      home_team:$('pickHome').value.trim(),away_team:$('pickAway').value.trim(),
      league:$('pickLeague').value.trim()||null,kickoff_at:isoFromLocal($('pickKickoff').value),
      market_key:marketKey,market:marketName,selection:$('pickSelection').value.trim(),
      label:$('pickLabel').value.trim(),confidence,probability:confidence/100,
      result_status:result,final_home_score:homeScore,final_away_score:awayScore,
      settled_at:result==='pending'?null:new Date().toISOString()
    };
    if(!payload.home_team||!payload.away_team||!payload.selection||!payload.label){status('publicPickStatus','Teams, selection and public label are required.');return;}
    const {error}=await supabaseClient.from('daily_prediction_picks').update(payload).eq('id',state.editingPickId);
    if(error){status('publicPickStatus','Save failed: '+error.message);return;}
    status('publicPickStatus','Public pick updated. The public board and archive now read the updated record.',true);
    await loadPublicPicks(); await loadFeaturedPickSettings();
  });
  $('pickCancelBtn').addEventListener('click',resetPickForm);
  $('publicPicksRefresh').addEventListener('click',loadPublicPicks);

  function resetAccumulatorForm(){
    state.editingAccumulatorId=null;
    $('accDate').value=today();$('accProduct').value='high_five';$('accAudience').value='free';
    $('accTitle').value='Odds Five';$('accOdds').value='';$('accTarget').value='';
    $('accPublication').value='draft';$('accResult').value='pending';$('accNotes').value='';
    $('accSelections').value='[]';$('accEditorTitle').textContent='Create accumulator';
    $('accSaveBtn').textContent='Save accumulator';$('accDeleteBtn').style.display='none';
  }
  function editAccumulator(id){
    const row=state.accumulators.find(x=>x.id===id);if(!row)return;
    state.editingAccumulatorId=id;
    $('accDate').value=row.prediction_date;$('accProduct').value=row.product_key;
    $('accAudience').value=row.audience;$('accTitle').value=row.title||'';
    $('accOdds').value=row.combined_odds??'';$('accTarget').value=row.target_odds??'';
    $('accPublication').value=row.publication_status;$('accResult').value=row.result_status;
    $('accNotes').value=row.notes||'';$('accSelections').value=JSON.stringify(row.selections||[],null,2);
    $('accEditorTitle').textContent='Edit '+(products[row.product_key]||row.product_key);
    $('accSaveBtn').textContent='Update accumulator';$('accDeleteBtn').style.display='inline-block';
    $('accumulatorEditor').scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function loadAccumulators(){
    $('accRows').innerHTML='<tr><td colspan="7">Loading…</td></tr>';
    const {data,error}=await supabaseClient.from('daily_accumulators').select('*').order('prediction_date',{ascending:false}).order('created_at',{ascending:false}).limit(100);
    if(error){$('accRows').innerHTML='<tr><td colspan="7">'+esc(error.message)+'</td></tr>';return;}
    state.accumulators=data||[];
    $('accRows').innerHTML=state.accumulators.map(r=>'<tr><td>'+esc(r.prediction_date)+'</td><td>'+esc(products[r.product_key]||r.product_key)+'</td><td>'+esc(r.audience)+'</td><td>'+esc(r.publication_status)+'</td><td>'+esc(r.result_status)+'</td><td>'+((r.combined_odds??'—')+' / target '+(r.target_odds??'—'))+'</td><td><button type="button" class="icon-link" data-edit-acc="'+esc(r.id)+'">Edit</button></td></tr>').join('')||'<tr><td colspan="7">No accumulators yet.</td></tr>';
    $('accRows').querySelectorAll('[data-edit-acc]').forEach(b=>b.addEventListener('click',()=>editAccumulator(b.dataset.editAcc)));
    $('accMeta').textContent=state.accumulators.length+' accumulator records · all four product keys';
  }
  $('accProduct').addEventListener('change',()=>{if(!state.editingAccumulatorId)$('accTitle').value=products[$('accProduct').value]||$('accProduct').value;});
  $('accSaveBtn').addEventListener('click',async()=>{
    let selections;
    try{selections=JSON.parse($('accSelections').value);}catch(_){status('accStatus','Selections must be valid JSON.');return;}
    if(!Array.isArray(selections)||selections.length<2||selections.length>10){status('accStatus','An accumulator needs between 2 and 10 selections.');return;}
    const target=Number($('accTarget').value);
    if(!Number.isFinite(target)||target<=1){status('accStatus','Target odds must be greater than 1.');return;}
    const odds=$('accOdds').value===''?null:Number($('accOdds').value);
    if(odds!==null&&(!Number.isFinite(odds)||odds<=1)){status('accStatus','Combined odds must be greater than 1.');return;}
    const publication=$('accPublication').value;
    const payload={prediction_date:$('accDate').value,product_key:$('accProduct').value,audience:$('accAudience').value,title:$('accTitle').value.trim(),selections,combined_odds:odds,target_odds:target,publication_status:publication,result_status:$('accResult').value,notes:$('accNotes').value.trim()||null,published_at:publication==='draft'?null:new Date().toISOString(),settled_at:$('accResult').value==='pending'?null:new Date().toISOString()};
    if(!payload.title||!payload.prediction_date){status('accStatus','Date and title are required.');return;}
    const request=state.editingAccumulatorId
      ?supabaseClient.from('daily_accumulators').update(payload).eq('id',state.editingAccumulatorId)
      :supabaseClient.from('daily_accumulators').insert(payload);
    const {error}=await request;
    if(error){status('accStatus','Save failed: '+error.message);return;}
    status('accStatus','Accumulator saved.',true);resetAccumulatorForm();await loadAccumulators();
  });
  $('accDeleteBtn').addEventListener('click',async()=>{
    if(!state.editingAccumulatorId||!confirm('Delete this accumulator? This cannot be undone.'))return;
    const {error}=await supabaseClient.from('daily_accumulators').delete().eq('id',state.editingAccumulatorId);
    if(error){status('accStatus','Delete failed: '+error.message);return;}
    status('accStatus','Accumulator deleted.',true);resetAccumulatorForm();await loadAccumulators();
  });
  $('accCancelBtn').addEventListener('click',resetAccumulatorForm);
  $('accRefresh').addEventListener('click',loadAccumulators);

  const originalShowDash=window.showDash;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$('dash')?.style.display==='block'){loadPublicPicks();loadAccumulators();}});
  document.addEventListener('DOMContentLoaded',()=>{});
  window.loadPublicContentAdmin=async()=>{resetPickForm();resetAccumulatorForm();$('publicPicksDate').value=today();await Promise.all([loadPublicPicks(),loadAccumulators()]);};
})();