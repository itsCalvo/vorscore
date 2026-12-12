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
  }
  async function loadPublicPicks(){
    const date = $('publicPicksDate').value || today();
    $('publicPicksDate').value = date;
    $('publicPickRows').innerHTML='<tr><td colspan="7">Loading public picks…</td></tr>';
    const {data,error}=await supabaseClient.from('daily_prediction_picks')
      .select('id,prediction_date,fixture_slug,kickoff_at,league,country,home_team,away_team,market_key,market,selection,label,probability,confidence,result_status,final_home_score,final_away_score')
      .eq('prediction_date',date).order('kickoff_at',{ascending:true});
    if(error){$('publicPickRows').innerHTML='<tr><td colspan="7">'+esc(error.message)+'</td></tr>';return;}
    state.picks=data||[];
    if(!state.picks.length){$('publicPickRows').innerHTML='<tr><td colspan="7">No public picks for '+esc(date)+'.</td></tr>';return;}
    $('publicPickRows').innerHTML=state.picks.map(p=>'<tr><td>'+esc(p.kickoff_at?new Date(p.kickoff_at).toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false}):'TBC')+'</td><td><strong>'+esc(p.home_team)+' vs '+esc(p.away_team)+'</strong><div class="match-status">'+esc(p.country||'')+' '+esc(p.league||'')+'</div></td><td>'+esc(p.label)+'</td><td>'+esc(p.confidence)+'%</td><td>'+esc(p.result_status)+'</td><td>'+(p.final_home_score??'—')+' : '+(p.final_away_score??'—')+'</td><td><button class="icon-link" type="button" data-edit-public-pick="'+esc(p.id)+'">Edit</button></td></tr>').join('');
    $('publicPickRows').querySelectorAll('[data-edit-public-pick]').forEach(button=>button.addEventListener('click',()=>editPublicPick(button.dataset.editPublicPick)));
    $('publicPicksMeta').textContent=state.picks.length+' records · '+date+' · the same table used by the public board and archive';
  }
  function editPublicPick(id){
    const p=state.picks.find(row=>row.id===id); if(!p)return;
    state.editingPickId=id;
    $('pickHome').value=p.home_team||''; $('pickAway').value=p.away_team||'';
    $('pickLeague').value=p.league||''; $('pickKickoff').value=localDateTime(p.kickoff_at);
    $('pickMarket').value=p.market_key; $('pickSelection').value=p.selection||'';
    $('pickLabel').value=p.label||''; $('pickConfidence').value=p.confidence??'';
    $('pickResult').value=p.result_status||'pending';
    $('pickHomeScore').value=p.final_home_score??''; $('pickAwayScore').value=p.final_away_score??'';
    $('pickEditorTitle').textContent='Edit: '+p.home_team+' vs '+p.away_team;
    $('pickEditorHint').textContent='Changes save directly to daily_prediction_picks and therefore update the public board and archive.';
    $('pickSaveBtn').textContent='Save public changes';
    $('publicPickEditor').scrollIntoView({behavior:'smooth',block:'start'});
  }
  $('pickSaveBtn').addEventListener('click',async()=>{
    if(!state.editingPickId){status('publicPickStatus','Choose a public pick first.');return;}
    const confidence=Number($('pickConfidence').value);
    if(!Number.isFinite(confidence)||confidence<0||confidence>100){status('publicPickStatus','Confidence must be between 0 and 100.');return;}
    const result=$('pickResult').value;
    const homeScore=$('pickHomeScore').value===''?null:Number($('pickHomeScore').value);
    const awayScore=$('pickAwayScore').value===''?null:Number($('pickAwayScore').value);
    if((homeScore===null)!==(awayScore===null)){status('publicPickStatus','Enter both scores, or leave both blank.');return;}
    const payload={
      home_team:$('pickHome').value.trim(),away_team:$('pickAway').value.trim(),
      league:$('pickLeague').value.trim()||null,kickoff_at:isoFromLocal($('pickKickoff').value),
      market_key:$('pickMarket').value,selection:$('pickSelection').value.trim(),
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
  $('publicPicksDate').addEventListener('change',()=>{resetPickForm();loadPublicPicks();});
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