(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(new Date());
  const state = { picks: [], accumulators: [], editingPickId: null, editingAccumulatorId: null, accumulatorEditorLegs: [], selectedPickIds: new Set(), activeMarket: 'straight-wins' };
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
  function filterPicks(picks){const q=($('publicPickSearch').value||'').trim().toLowerCase(),r=$('publicPickResultFilter').value;return picks.filter(p=>(!q||[p.home_team,p.away_team,p.league,p.label,p.selection].join(' ').toLowerCase().includes(q))&&(!r||(p.result_status||'pending')===r));}
  function renderPublicMarket(group){
    const visible=filterPicks(group.picks||[]);
    const rows=visible.map(p=>{
      const [mark,label,cls]=statusMeta(p.result_status);
      return '<tr class="'+(state.selectedPickIds.has(String(p.id))?'is-selected':'')+'"><td><input type="checkbox" aria-label="Select '+esc(p.home_team)+' vs '+esc(p.away_team)+'" data-select-public-pick="'+esc(p.id)+'" '+(state.selectedPickIds.has(String(p.id))?'checked':'')+'></td><td data-label="Fixture"><div class="fixture-cell"><strong>'+esc(p.home_team)+' <span>vs</span> '+esc(p.away_team)+'</strong><small>'+esc((p.country?p.country+' · ':'')+p.league)+' · '+esc(p.kickoff_at?new Date(p.kickoff_at).toLocaleDateString('en-KE',{timeZone:'Africa/Nairobi',weekday:'short',day:'numeric',month:'short'}):'Date TBC')+' '+esc(p.kickoff_at?new Date(p.kickoff_at).toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false})+' EAT':'Kickoff TBC')+'</small></div></td><td data-label="Prediction"><strong>'+esc(p.label)+'</strong></td><td data-label="Confidence" class="confidence-cell">'+esc(p.confidence)+'%</td><td data-label="Result"><span class="pick-status '+cls+'"><b>'+mark+'</b> '+label+'</span>'+(p.final_home_score!==null&&p.final_away_score!==null?'<small class="score-line">FT '+esc(p.final_home_score)+'–'+esc(p.final_away_score)+'</small>':'')+'</td><td class="admin-pick-action"><button class="icon-link" type="button" data-edit-public-pick="'+esc(p.id)+'">Edit pick</button></td></tr>';
    }).join('');
    return '<section class="market-section admin-market-section"><div class="market-table-head"><div><p class="eyebrow">Public market</p><h3>'+esc(group.label)+'</h3></div><span class="market-count">'+visible.length+' of '+(group.picks||[]).length+' picks</span></div>'+(rows?'<div class="table-wrap"><table class="pick-table admin-pick-table"><thead><tr><th>Select</th><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th><th>Manage</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state"><strong>No matching picks.</strong> Adjust the search or result filter to see more selections.</div>')+'</section>';
  }
  function bindPublicPickEdits(group){
    $('publicPickBoard').querySelectorAll('[data-edit-public-pick]').forEach(button=>button.addEventListener('click',()=>editPublicPick(button.dataset.editPublicPick)));
    $('publicPickBoard').querySelectorAll('[data-select-public-pick]').forEach(input=>input.addEventListener('change',()=>{const id=String(input.dataset.selectPublicPick);if(input.checked)state.selectedPickIds.add(id);else state.selectedPickIds.delete(id);input.closest('tr').classList.toggle('is-selected',input.checked);updateBulkUi(group);}));updateBulkUi(group);
  }
  function updateBulkUi(group){const visible=filterPicks(group.picks||[]);const all=visible.length>0&&visible.every(p=>state.selectedPickIds.has(String(p.id)));$('publicPickSelectedCount').textContent=state.selectedPickIds.size+' selected';$('publicPickBulkApply').disabled=!state.selectedPickIds.size;$('publicPickSelectVisible').checked=all;$('publicPickSelectVisible').indeterminate=!all&&visible.some(p=>state.selectedPickIds.has(String(p.id)));}
  function editPublicPick(id){
    const pick=state.picks.find(item=>String(item.id)===String(id));
    if(!pick)return;
    state.editingPickId=pick.id;
    $('pickHome').value=pick.home_team||'';
    $('pickAway').value=pick.away_team||'';
    $('pickLeague').value=pick.league||'';
    $('pickKickoff').value=localDateTime(pick.kickoff_at);
    $('pickMarket').value=marketOrder.includes(pick.market_key)?pick.market_key:'straight-wins';
    $('pickSelection').value=pick.selection||'';
    $('pickLabel').value=pick.label||'';
    $('pickConfidence').value=pick.confidence??'';
    $('pickResult').value=pick.result_status||'pending';
    $('pickHomeScore').value=pick.final_home_score??'';
    $('pickAwayScore').value=pick.final_away_score??'';
    $('pickEditorTitle').textContent='Edit '+(marketLabels[pick.market_key]||'public pick');
    $('pickEditorHint').textContent='Changes go live immediately after validation and confirmation.';
    $('pickSaveBtn').textContent='Save verified pick';
    $('publicPickEditor').hidden=false;
    $('publicPickEditor').scrollIntoView({behavior:'smooth',block:'start'});
    $('publicPickStatus').textContent='';
  }
  async function loadPublicPicks(){
    state.selectedPickIds.clear();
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
    state.picks=ordered.flatMap(g=>(g.picks||[]).map(p=>({...p,market_key:p.market_key||g.id})));
    $('publicPicksMeta').textContent=(data.stats?.selected??state.picks.length)+' picks · '+data.date+' · live public-board feed · '+(data.stats?.markets_published??groups.length)+' active markets';
    $('publicMarketTabs').innerHTML=ordered.map(g=>'<button class="market-tab'+(g.id==='straight-wins'?' active':'')+'" type="button" role="tab" aria-selected="'+(g.id==='straight-wins')+'" data-market="'+esc(g.id)+'">'+esc(g.id==='straight-wins'?'Straight Wins (1X2)':g.label)+'</button>').join('');
    $('publicMarketTabs').querySelectorAll('.market-tab').forEach(button=>button.addEventListener('click',()=>{
      const selected=ordered.find(g=>g.id===button.dataset.market);if(!selected)return;state.activeMarket=selected.id;
      $('publicMarketTabs').querySelectorAll('.market-tab').forEach(tab=>{const active=tab===button;tab.classList.toggle('active',active);tab.setAttribute('aria-selected',String(active));});
      $('publicPickBoard').innerHTML=renderPublicMarket(selected);bindPublicPickEdits(selected);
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
    state.activeMarket='straight-wins';$('publicPickBoard').innerHTML=renderPublicMarket(first);bindPublicPickEdits(first);
  }
  function validatePublicPick(payload,id){
    const issues=[];
    if(!payload.home_team||!payload.away_team)issues.push('Both team names are required.');
    if(!payload.league)issues.push('League is required.');
    if(!payload.selection)issues.push('Selection code is required.');
    if(!payload.label)issues.push('Public display label is required.');
    if(!payload.kickoff_at||!Number.isFinite(Date.parse(payload.kickoff_at)))issues.push('A valid kickoff date and time is required.');
    if(!Number.isFinite(payload.confidence)||payload.confidence<0||payload.confidence>100)issues.push('Confidence must be between 0 and 100.');
    if(!marketOrder.includes(payload.market_key))issues.push('Choose a valid public market.');
    const normal=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
    const day=value=>{const stamp=Date.parse(value||'');return Number.isFinite(stamp)?new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(new Date(stamp)):'';};
    const kickoffDay=day(payload.kickoff_at);
    const duplicate=state.picks.find(p=>p.id!==id&&p.market_key===payload.market_key&&normal(p.home_team)===normal(payload.home_team)&&normal(p.away_team)===normal(payload.away_team)&&day(p.kickoff_at)===kickoffDay);
    if(duplicate)issues.push('This fixture already has a selection in '+(marketLabels[payload.market_key]||payload.market_key)+'.');
    return issues;
  }
  $('pickSaveBtn').addEventListener('click',async()=>{
    if(!state.editingPickId){status('publicPickStatus','Choose a public pick first.');return;}
    const confidence=Number($('pickConfidence').value);
    const result=$('pickResult').value;
    const homeScore=$('pickHomeScore').value===''?null:Number($('pickHomeScore').value);
    const awayScore=$('pickAwayScore').value===''?null:Number($('pickAwayScore').value);
    if((homeScore===null)!==(awayScore===null)){status('publicPickStatus','Enter both scores, or leave both blank.');return;}
    if([homeScore,awayScore].some(v=>v!==null&&(!Number.isInteger(v)||v<0))){status('publicPickStatus','Scores must be non-negative whole numbers.');return;}
    if(['won','lost'].includes(result)&&(homeScore===null||awayScore===null)){status('publicPickStatus','A Won/Lost result requires both final scores.');return;}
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
    const issues=validatePublicPick(payload,state.editingPickId);
    if(issues.length){status('publicPickStatus','Save blocked by publishing checks: '+issues.join(' '));return;}
    if(!confirm('This edit updates the live public board immediately. Confirm the fixture, market, selection, confidence and result are correct.'))return;
    const button=$('pickSaveBtn');button.disabled=true;button.textContent='Saving verified pick…';
    try{
      const {error}=await supabaseClient.from('daily_prediction_picks').update(payload).eq('id',state.editingPickId);
      if(error)throw error;
      status('publicPickStatus','Pick updated. Admin performance and the public archive now read the same verified record.',true);
      await loadPublicPicks(); await loadFeaturedPickSettings(); if(window.refreshAdminPerformance)await window.refreshAdminPerformance();
    }catch(error){status('publicPickStatus','Save failed: '+(error.message||error));}
    finally{button.disabled=false;button.textContent='Save public pick';}
  });
  $('pickCancelBtn').addEventListener('click',resetPickForm);
  ['publicPickSearch','publicPickResultFilter'].forEach(id=>$(id).addEventListener(id==='publicPickSearch'?'input':'change',()=>{const group={id:state.activeMarket,label:marketLabels[state.activeMarket],picks:state.picks.filter(p=>p.market_key===state.activeMarket)};$('publicPickBoard').innerHTML=renderPublicMarket(group);bindPublicPickEdits(group);}));
  $('publicPickSelectVisible').addEventListener('change',()=>{const group={id:state.activeMarket,label:marketLabels[state.activeMarket],picks:state.picks.filter(p=>p.market_key===state.activeMarket)};filterPicks(group.picks).forEach(p=>{const id=String(p.id);if($('publicPickSelectVisible').checked)state.selectedPickIds.add(id);else state.selectedPickIds.delete(id);});$('publicPickBoard').innerHTML=renderPublicMarket(group);bindPublicPickEdits(group);});
  $('publicPickBulkApply').addEventListener('click',async()=>{const ids=[...state.selectedPickIds],action=$('publicPickBulkAction').value;if(!ids.length)return;if(!confirm('Apply '+(action==='void'?'Void':'Reopen as Pending')+' to '+ids.length+' selected public picks? This changes the live board and archive.'))return;const button=$('publicPickBulkApply');button.disabled=true;button.textContent='Applying…';try{const payload=action==='void'?{result_status:'void',settled_at:new Date().toISOString()}:{result_status:'pending',final_home_score:null,final_away_score:null,settled_at:null};const {error}=await supabaseClient.from('daily_prediction_picks').update(payload).in('id',ids);if(error)throw error;state.selectedPickIds.clear();status('publicPickBulkStatus',ids.length+' public picks updated.',true);await loadPublicPicks();await loadFeaturedPickSettings();if(window.refreshAdminPerformance)await window.refreshAdminPerformance();}catch(error){status('publicPickBulkStatus','Bulk update failed: '+(error.message||error));}finally{button.disabled=false;button.textContent='Apply to selected';}});

  $('publicPicksRefresh').addEventListener('click',loadPublicPicks);

  function resetAccumulatorForm(){
    state.editingAccumulatorId=null;
    $('accDate').value=today();$('accProduct').value='high_five';$('accAudience').value='free';
    $('accTitle').value='Odds Five';$('accOdds').value='';$('accTarget').value='';
    $('accPublication').value='draft';$('accResult').value='pending';$('accNotes').value='';
    $('accSelections').value='[]';state.accumulatorEditorLegs=[];renderAccumulatorLegEditor();$('accEditorTitle').textContent='Create accumulator';
    $('accSaveBtn').textContent='Save accumulator';$('accDeleteBtn').style.display='none';
    $('accManualSettlement').style.display='none';$('accManualLegs').innerHTML='';$('accManualStatus').textContent='';
  }
  function editAccumulator(id){
    const row=state.accumulators.find(x=>x.id===id);if(!row)return;
    state.editingAccumulatorId=id;
    $('accDate').value=row.prediction_date;$('accProduct').value=row.product_key;
    $('accAudience').value=row.audience;$('accTitle').value=row.title||'';
    $('accOdds').value=row.combined_odds??'';$('accTarget').value=row.target_odds??'';
    $('accPublication').value=row.publication_status;$('accResult').value=row.result_status;
    $('accNotes').value=row.notes||'';$('accSelections').value=JSON.stringify(row.selections||[],null,2);state.accumulatorEditorLegs=(row.selections||[]).map(x=>({...x}));renderAccumulatorLegEditor();
    $('accEditorTitle').textContent='Edit '+(products[row.product_key]||row.product_key);
    $('accSaveBtn').textContent='Update accumulator';$('accDeleteBtn').style.display='inline-block';
    renderManualSettlement(row);
    $('accumulatorEditor').scrollIntoView({behavior:'smooth',block:'start'});
  }
  function renderAccumulatorLegEditor(){
    const legs=state.accumulatorEditorLegs||[];
    $('accLegEditor').innerHTML=legs.map((leg,i)=>'<div class="acc-leg-editor-row" data-acc-leg-row="'+i+'"><div class="acc-leg-editor-head"><strong>Leg '+(i+1)+'</strong><button type="button" class="icon-link danger" data-remove-acc-leg="'+i+'" '+(legs.length<=1?'disabled':'')+'>Remove</button></div><div class="grid acc-leg-fields"><div><label>Home team</label><input data-acc-leg="home_team" value="'+esc(leg.home_team||'')+'" placeholder="Home team"></div><div><label>Away team</label><input data-acc-leg="away_team" value="'+esc(leg.away_team||'')+'" placeholder="Away team"></div><div><label>Selection / market</label><input data-acc-leg="selection" value="'+esc(leg.selection||leg.label||'')+'" placeholder="e.g. HOME / Over 2.5"></div><div><label>Kickoff (EAT)</label><input data-acc-leg="kickoff_at" type="datetime-local" value="'+esc(localDateTime(leg.kickoff_at||leg.kickoff_time))+'"></div><div><label>Confidence (%)</label><input data-acc-leg="confidence" type="number" min="0" max="100" step="1" value="'+esc(leg.confidence??'')+'"></div><div><label>Decimal odds (optional)</label><input data-acc-leg="decimal_odds" type="number" min="1.01" step="0.01" value="'+esc(leg.decimal_odds??'')+'" placeholder="e.g. 1.45"></div></div></div>').join('')||'<div class="admin-acc-empty">No legs added yet. Add at least one selection.</div>';
    $('accLegCount').textContent=legs.length+' leg'+(legs.length===1?'':'s');
    $('accSelections').value=JSON.stringify(legs,null,2);
    $('accLegEditor').querySelectorAll('[data-remove-acc-leg]').forEach(button=>button.addEventListener('click',()=>{state.accumulatorEditorLegs.splice(Number(button.dataset.removeAccLeg),1);renderAccumulatorLegEditor();}));
  }
  function readAccumulatorLegEditor(){
    return [...$('accLegEditor').querySelectorAll('[data-acc-leg-row]')].map((row,index)=>{
      const leg={...(state.accumulatorEditorLegs[index]||{})};
      row.querySelectorAll('[data-acc-leg]').forEach(input=>{
        const key=input.dataset.accLeg,value=input.value.trim();
        if(key==='kickoff_at'){if(value)leg.kickoff_at=isoFromLocal(value);else delete leg.kickoff_at;delete leg.kickoff_time;}
        else if(key==='confidence'){if(value==='')delete leg.confidence;else leg.confidence=Number(value);}
        else if(key==='decimal_odds'){if(value==='')delete leg.decimal_odds;else leg.decimal_odds=Number(value);}
        else if(value)leg[key]=value;else delete leg[key];
      });
      if(!leg.label)leg.label=leg.selection||'Selection';
      return leg;
    });
  }
  $('accAddLegBtn').addEventListener('click',()=>{state.accumulatorEditorLegs.push({home_team:'',away_team:'',selection:'',label:'',confidence:null});renderAccumulatorLegEditor();});
  $('accLegSyncBtn').addEventListener('click',()=>{try{const parsed=JSON.parse($('accSelections').value);if(!Array.isArray(parsed))throw new Error('Expected a JSON array.');state.accumulatorEditorLegs=parsed.map(x=>({...x}));renderAccumulatorLegEditor();status('accStatus','Structured editor refreshed from advanced JSON.',true);}catch(error){status('accStatus','Could not read advanced JSON: '+error.message);}});
  function renderManualSettlement(row){
    const enabled=row.publication_status==='published'&&row.result_status==='pending';
    $('accManualSettlement').style.display=enabled?'block':'none';
    if(!enabled)return;
    const legs=Array.isArray(row.selections)?row.selections:[];
    $('accManualLegs').innerHTML='<p class="blog-help">This settlement applies to free and VIP products. Every leg must be verified. If leg-level decimal odds are missing, the saved combined odds cannot be recalculated after voids.</p><table class="admin-acc-legs"><thead><tr><th>Fixture / selection</th><th>Result</th><th>Home score</th><th>Away score</th></tr></thead><tbody>'+legs.map((leg,i)=>{
      const status=['won','lost','void'].includes(String(leg.result_status||'').toLowerCase())?String(leg.result_status).toLowerCase():'pending';
      return '<tr><td><strong>'+esc(leg.home_team||'Home')+' vs '+esc(leg.away_team||'Away')+'</strong><small>'+esc(leg.label||leg.selection||'Selection')+'</small></td><td><select data-manual-result="'+i+'" '+(status!=='pending'?'disabled':'')+'><option value="pending"'+(status==='pending'?' selected':'')+'>Pending</option><option value="won"'+(status==='won'?' selected':'')+'>Won</option><option value="lost"'+(status==='lost'?' selected':'')+'>Lost</option><option value="void"'+(status==='void'?' selected':'')+'>Void</option></select></td><td><input aria-label="Home score" data-manual-home="'+i+'" type="number" min="0" step="1" style="width:76px" value="'+(leg.final_home_score??'')+'"></td><td><input aria-label="Away score" data-manual-away="'+i+'" type="number" min="0" step="1" style="width:76px" value="'+(leg.final_away_score??'')+'"></td></tr>';
    }).join('')+'</tbody></table>';
    $('accManualSettleBtn').disabled=false;
    $('accManualSettleBtn').textContent='Confirm settlement';
  }
  $('accManualSettleBtn').addEventListener('click',async()=>{
    const row=state.accumulators.find(x=>x.id===state.editingAccumulatorId);
    if(!row||row.publication_status!=='published'||row.result_status!=='pending'){status('accManualStatus','Select a published, unsettled accumulator first.');return;}
    const original=Array.isArray(row.selections)?row.selections:[];
    const now=new Date().toISOString();
    let legs;
    try{legs=original.map((leg,i)=>{
      const result=$('accManualLegs').querySelector('[data-manual-result="'+i+'"]').value;
      const prior=String(leg.result_status||'pending').toLowerCase();
      if(['won','lost','void'].includes(prior)&&result!==prior)throw new Error('Previously verified leg results cannot be overwritten in this settlement.');
      const homeValue=$('accManualLegs').querySelector('[data-manual-home="'+i+'"]').value;
      const awayValue=$('accManualLegs').querySelector('[data-manual-away="'+i+'"]').value;
      if((homeValue==='')!==(awayValue===''))throw new Error('Enter both scores for a fixture, or leave both blank.');
      const next={...leg,result_status:result,settlement_source:'admin_manual',settled_at:result==='pending'?null:now};
      if(homeValue!==''&&awayValue!==''){next.final_home_score=Number(homeValue);next.final_away_score=Number(awayValue);}
      else {delete next.final_home_score;delete next.final_away_score;}
      return next;
    });}catch(error){status('accManualStatus',error.message||String(error));return;}
    if(!legs.length||legs.some(x=>!['won','lost','void'].includes(String(x.result_status)))){status('accManualStatus','Set every selection to Won, Lost or Void before confirming.');return;}
    if(legs.some(x=>(x.final_home_score!==undefined&&(!Number.isInteger(x.final_home_score)||x.final_home_score<0))||(x.final_away_score!==undefined&&(!Number.isInteger(x.final_away_score)||x.final_away_score<0)))){status('accManualStatus','Scores must be whole numbers of zero or more.');return;}
    if(legs.some(x=>(x.final_home_score===undefined)!==(x.final_away_score===undefined))){status('accManualStatus','Each leg must have both final scores or neither.');return;}
    const states=legs.map(x=>x.result_status);
    const result=states.includes('lost')?'lost':states.every(x=>x==='void')?'void':'won';
    const resultLabel=result==='won'?'WON':result==='lost'?'MISS':'VOID';
    if(!confirm('Settle '+(products[row.product_key]||row.product_key)+' for '+row.prediction_date+' as '+resultLabel+'? Every leg will be recorded. VIP results are announced only when an original VIP tip post exists.'))return;
    const button=$('accManualSettleBtn');button.disabled=true;button.textContent='Saving settlement…';
    try{
      const notes=(row.notes||'').replace(/\n?\[MANUAL SETTLEMENT[^\]]*\]/g,'');
      const oddsAvailable=legs.every(x=>Number.isFinite(Number(x.decimal_odds))&&Number(x.decimal_odds)>1);
      const effectiveOdds=oddsAvailable?legs.filter(x=>x.result_status!=='void').reduce((total,x)=>total*Number(x.decimal_odds),1):null;
      const updatePayload={selections:legs,result_status:result,publication_status:row.audience==='vip'?'published':'settled',settled_at:now,notes:(notes+'\n[MANUAL SETTLEMENT '+now+']').trim()};
      if(oddsAvailable)updatePayload.combined_odds=effectiveOdds>1?Number(effectiveOdds.toFixed(4)):null;
      const update=await supabaseClient.from('daily_accumulators').update(updatePayload).eq('id',row.id).eq('publication_status','published').eq('result_status','pending');
      if(update.error)throw update.error;
      status('accManualStatus','Settlement saved as '+resultLabel+'. '+(oddsAvailable?'Combined odds recalculated after void legs.':'Saved combined odds retained: one or more legs have no decimal odds.'),true);
      if(row.audience==='vip'){
        const sessionResult=await supabaseClient.auth.getSession();
        const accessToken=sessionResult?.data?.session?.access_token;
        if(accessToken){const response=await fetch(SUPABASE_URL+'/functions/v1/settle-daily-picks',{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:'{}'});const body=await response.json().catch(()=>({}));if(!response.ok||body.ok===false)status('accManualStatus','Settlement saved. VIP Telegram announcement was not confirmed: '+(body.error||response.status));}
        else status('accManualStatus','Settlement saved. VIP Telegram announcement was not attempted because the admin session is unavailable.');
      }
      await loadAccumulators();
      if(state.accumulators.find(x=>x.id===row.id))editAccumulator(row.id);
    }catch(error){
      status('accManualStatus',''+(error.message||error));
      await loadAccumulators();
    }finally{button.disabled=false;button.textContent='Confirm manual settlement';}
  });

  function accumulatorStatus(status){
    return ({won:['✓','Won','won'],lost:['✕','Lost','lost'],void:['—','Void','void']}[String(status||'').toLowerCase()]||['●','Pending','pending']);
  }
  function accumulatorDateLabel(value){
    return value?new Date(value).toLocaleDateString('en-KE',{timeZone:'Africa/Nairobi',weekday:'short',day:'numeric',month:'short'}):'Date TBC';
  }
  function accumulatorTimeLabel(value){
    return value?new Date(value).toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit',hour12:false})+' EAT':'Kickoff TBC';
  }
  function renderAccumulatorLegs(legs){
    return (legs||[]).map(leg=>{
      const [mark,label,cls]=accumulatorStatus(leg.result_status);
      const meta=[leg.country,leg.league].filter(Boolean).join(' · ');
      const kickoff=leg.kickoff_at||leg.kickoff_time;
      const selection=leg.selection||leg.label||'Selection';
      const market=leg.market_label||leg.market||'';
      const hasScore=leg.final_home_score!==null&&leg.final_home_score!==undefined&&leg.final_away_score!==null&&leg.final_away_score!==undefined;
      return '<tr><td><strong>'+esc(leg.home_team||'Home')+' <span style="color:var(--text-dim)">vs</span> '+esc(leg.away_team||'Away')+'</strong><small>'+esc(meta?meta+' · ':'')+esc(accumulatorDateLabel(kickoff))+' · '+esc(accumulatorTimeLabel(kickoff))+'</small></td><td><strong>'+esc(selection)+'</strong>'+(market?'<small>'+esc(market)+'</small>':'')+'</td><td class="acc-confidence">'+(leg.confidence!==undefined&&leg.confidence!==null?(Number(leg.confidence)/10).toFixed(1)+'/10':'—')+'</td><td><span class="admin-acc-status '+cls+'">'+mark+' '+label+'</span>'+(hasScore?'<small class="admin-acc-score">FT '+esc(leg.final_home_score)+'–'+esc(leg.final_away_score)+'</small>':'')+'</td></tr>';
    }).join('');
  }
  function renderSavedAccumulator(row){
    const legs=Array.isArray(row.selections)?row.selections:[];
    const rows=renderAccumulatorLegs(legs);
    const target=row.target_odds?Number(row.target_odds).toFixed(2):'—';
    const odds=row.combined_odds?Number(row.combined_odds).toFixed(2):'Odds pending';
    const result=String(row.result_status||'pending').toUpperCase();
    return '<div class="admin-acc-summary"><div><strong>'+esc(row.title||products[row.product_key]||row.product_key)+' · '+esc(row.prediction_date)+'</strong><span>'+esc(row.publication_status||'draft').toUpperCase()+' COMBINATION · '+esc(result)+'</span></div><div class="admin-acc-odds"><span>COMBINED ODDS</span><b>'+esc(odds)+'</b><span>Target '+esc(target)+'</span></div></div>'+
      (rows?'<div class="table-scroll"><table class="admin-acc-legs"><thead><tr><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="admin-acc-empty">No selections have been recorded for this slip.</div>')+
      '<div class="admin-acc-foot"><span>'+esc(result)+'</span><button type="button" class="admin-acc-edit" data-edit-acc-preview="'+esc(row.id)+'">Edit this slip</button></div>';
  }
  function accumulatorFixtureKey(p){
    if(p.fixture_id!=null)return 'fixture:'+String(p.fixture_id);
    if(p.match_id!=null)return 'match:'+String(p.match_id);
    return 'teams:'+[p.home_team,p.away_team,p.kickoff_at||p.kickoff_time||''].map(v=>String(v||'').trim().toLowerCase()).join('|');
  }
  function deriveAdminCombination(groups,rank){
    const byFixture=new Map();
    for(const group of (groups||[])){
      const pick=(group.picks||[])[rank-1];if(!pick)continue;
      const candidate={...pick,market_label:group.label||group.id||'Market'};
      const key=accumulatorFixtureKey(candidate),previous=byFixture.get(key);
      if(!previous||Number(candidate.confidence||0)>Number(previous.confidence||0))byFixture.set(key,candidate);
    }
    return [...byFixture.values()];
  }
  function renderSuggestedAccumulator(title,legs){
    if(!legs.length)return '<div class="admin-acc-empty"><strong>No suggested combination yet.</strong><br>Not enough public selections are available for this preview date.</div>';
    return '<div class="admin-acc-summary"><div><strong>'+esc(title)+' · Suggested combination</strong><span>PREVIEW · NOT PUBLISHED</span></div><div class="admin-acc-odds"><span>COMBINED ODDS</span><b>Pending</b></div></div><div class="table-scroll"><table class="admin-acc-legs"><thead><tr><th>Fixture</th><th>Prediction</th><th>Confidence</th><th>Result</th></tr></thead><tbody>'+renderAccumulatorLegs(legs)+'</tbody></table></div><div class="admin-acc-foot"><span>PREVIEW · NOT PUBLISHED</span><span>Model-ranked</span></div>';
  }
  async function renderAccumulatorPreview(){
    const date=$('accPreviewDate').value||today();
    const cards=[];
    let publicGroups=[];
    if(date===today()){
      try{
        const response=await fetch(SUPABASE_URL+'/functions/v1/daily-picks',{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:'{}'});
        const data=await response.json();if(response.ok&&data.ok)publicGroups=data.groups||[];
      }catch(_){}
    }
    const productDefs=[
      {key:'high_five',title:'Odds Five',target:'5.00',number:'01',rank:3,desc:'A daily multi-market combination, presented with its published selections and tracked outcome.'},
      {key:'super_10',title:'Odds Ten',target:'10.00',number:'02',rank:5,desc:'A broader daily combination, presented with its published selections and tracked outcome.'}
    ];
    for(const def of productDefs){
      const row=state.accumulators.find(x=>x.prediction_date===date&&x.product_key===def.key&&x.audience==='free'&&['published','settled'].includes(x.publication_status));
      const draft=state.accumulators.find(x=>x.prediction_date===date&&x.product_key===def.key&&x.audience==='free'&&x.publication_status==='draft');
      const fallback=deriveAdminCombination(publicGroups,def.rank);
      const content=row?renderSavedAccumulator(row):renderSuggestedAccumulator(def.title,fallback);
      cards.push('<article class="admin-acc-card"><div class="admin-acc-card-head"><div><span class="acc-kicker">FREE · DAILY</span><h4>'+esc(def.title)+'</h4><p>'+esc(def.desc)+'</p></div><div class="admin-acc-target">TARGET<b>'+def.target+'</b></div></div><div class="admin-acc-body">'+content+(draft&&!row?'<div class="admin-acc-empty" style="margin-top:10px">A draft exists for this date but is not visible on the public site.</div>':'')+'</div></article>');
    }
    const vipDefs=[{key:'vip_doubles',title:'Odds 2 VIP',target:'2.00',desc:'Premium three-leg combination.'},{key:'vip_rollover',title:'Rollover VIP',target:'TRACKED SERIES',desc:'Sequential premium selection record.'}];
    for(const def of vipDefs){
      const row=state.accumulators.find(x=>x.prediction_date===date&&x.product_key===def.key&&x.audience==='vip'&&['published','settled'].includes(x.publication_status));
      const draft=state.accumulators.find(x=>x.prediction_date===date&&x.product_key===def.key&&x.audience==='vip'&&x.publication_status==='draft');
      const content=row?renderSavedAccumulator(row):'<div class="admin-acc-empty"><strong>No published VIP record for this date.</strong><br>Private product content is shown here only when a saved VIP record exists.</div>';
      cards.push('<article class="admin-acc-card"><div class="admin-acc-card-head"><div><span class="acc-kicker">MEMBERS · VIP</span><h4>'+esc(def.title)+'</h4><p>'+esc(def.desc)+'</p></div><div class="admin-acc-target">TARGET<b>'+esc(def.target)+'</b></div></div><div class="admin-acc-body">'+content+(draft&&!row?'<div class="admin-acc-empty" style="margin-top:10px">A draft exists for this date but is not visible to members.</div>':'')+'</div><div class="admin-acc-foot" style="margin:0 16px 14px"><span>PRIVATE ACCESS · VIP</span><span>'+state.accumulators.filter(x=>x.product_key===def.key).length+' saved records</span></div></article>');
    }
    $('accPublicPreview').innerHTML=cards.join('');
    $('accPublicPreview').querySelectorAll('[data-edit-acc-preview]').forEach(button=>button.addEventListener('click',()=>editAccumulator(button.dataset.editAccPreview)));
    $('accPreviewStatus').textContent=date===today()?'Live date preview: published records are shown exactly as the public Strategy Desk sees them; if none exists, the model-ranked suggestion is shown as an unpublished preview.':'Historical preview: only saved published/settled slips are shown; the public model fallback is available for today only.';
  }
  function renderAccumulatorRecords(){
    const q=($('accSearch')?.value||'').trim().toLowerCase(),productFilter=$('accProductFilter')?.value||'',resultFilter=$('accResultFilter')?.value||'';
    const visible=state.accumulators.filter(r=>(!q||[r.title,r.product_key,r.prediction_date,...(r.selections||[]).flatMap(x=>[x.home_team,x.away_team,x.selection,x.label])].join(' ').toLowerCase().includes(q))&&(!productFilter||r.product_key===productFilter)&&(!resultFilter||r.result_status===resultFilter));
    $('accRows').innerHTML=visible.map(r=>'<tr><td>'+esc(r.prediction_date)+'</td><td>'+esc(products[r.product_key]||r.product_key)+'</td><td>'+esc(r.audience)+'</td><td>'+esc(r.publication_status)+'</td><td>'+esc(r.result_status)+'</td><td>'+((r.combined_odds??'—')+' / target '+(r.target_odds??'—'))+'</td><td>'+((r.selections||[]).length)+'</td><td><button type="button" class="icon-link" data-edit-acc="'+esc(r.id)+'">Edit</button>'+(r.publication_status==='published'&&r.result_status==='pending'?' <button type="button" class="icon-link" data-settle-acc="'+esc(r.id)+'">Settle</button>':'')+'</td></tr>').join('')||'<tr><td colspan="8">No matching accumulators.</td></tr>';
    $('accRows').querySelectorAll('[data-edit-acc]').forEach(b=>b.addEventListener('click',()=>editAccumulator(b.dataset.editAcc)));
    $('accRows').querySelectorAll('[data-settle-acc]').forEach(b=>b.addEventListener('click',()=>editAccumulator(b.dataset.settleAcc)));
    $('accMeta').textContent=state.accumulators.length+' accumulator records · all four product keys';$('accRecordsMeta').textContent=visible.length+' shown · '+state.accumulators.length+' loaded records';
    renderAccumulatorPerformance();
  }
  async function loadAccumulators(){
    $('accRows').innerHTML='<tr><td colspan="8">Loading…</td></tr>';
    let data=[],offset=0;
    while(true){
      const page=await supabaseClient.from('daily_accumulators').select('*').order('prediction_date',{ascending:false}).order('created_at',{ascending:false}).range(offset,offset+499);
      if(page.error){$('accRows').innerHTML='<tr><td colspan="8">'+esc(page.error.message)+'</td></tr>';return;}
      data=data.concat(page.data||[]);
      if(!page.data||page.data.length<500)break;
      offset+=500;
    }
    state.accumulators=data;
    renderAccumulatorRecords();
    await renderAccumulatorPreview();
  }
  function renderAccumulatorPerformance(){
    const settled=state.accumulators.filter(x=>['won','lost','void'].includes(String(x.result_status||'').toLowerCase()));
    const wins=settled.filter(x=>x.result_status==='won').length;
    const losses=settled.filter(x=>x.result_status==='lost').length;
    const voids=settled.filter(x=>x.result_status==='void').length;
    const decided=wins+losses;
    const rate=decided?Math.round(wins/decided*100):0;
    const pending=state.accumulators.filter(x=>x.result_status==='pending').length;
    const productRows=Object.keys(products).map(key=>{
      const rows=settled.filter(x=>x.product_key===key),w=rows.filter(x=>x.result_status==='won').length,l=rows.filter(x=>x.result_status==='lost').length,d=w+l;
      return '<div class="acc-performance-product"><span>'+esc(products[key])+'</span><b>'+w+'W / '+l+'L / '+rows.filter(x=>x.result_status==='void').length+'V</b><small>'+(d?Math.round(w/d*100)+'% strike rate':'No decided records')+'</small></div>';
    }).join('');
    $('accPerformanceStats').innerHTML='<div class="acc-performance-grid"><div><small>Settled slips</small><strong>'+settled.length+'</strong></div><div><small>Wins</small><strong>'+wins+'</strong></div><div><small>Losses</small><strong>'+losses+'</strong></div><div><small>Voids</small><strong>'+voids+'</strong></div><div><small>Pending</small><strong>'+pending+'</strong></div><div><small>Strike rate</small><strong>'+rate+'%</strong></div></div><div class="acc-performance-products">'+productRows+'</div><p class="blog-help">Strike rate = wins ÷ (wins + losses). Voids are excluded. This is record-count performance, not profit or ROI; stake and payout data are not stored.</p>';
  }
  function validateAccumulatorForPublish(payload){
    const issues=[];
    const vip=['vip_doubles','vip_rollover'].includes(payload.product_key);
    if(payload.audience!==(vip?'vip':'free'))issues.push('Audience must match the selected product (VIP or free).');
    const minSelections=payload.product_key==='vip_rollover'?1:2;const maxSelections=['vip_doubles','vip_rollover'].includes(payload.product_key)?3:10;if(!Array.isArray(payload.selections)||payload.selections.length<minSelections||payload.selections.length>maxSelections)issues.push(payload.product_key==='vip_rollover'?'A published Rollover needs 1–3 selections.':payload.product_key==='vip_doubles'?'VIP Double must contain exactly 3 selections.':'A published accumulator needs 2–10 selections.');if(payload.product_key==='vip_doubles'&&payload.selections.length!==3)issues.push('VIP Double must contain exactly 3 selections.');
    if(!Number.isFinite(Number(payload.combined_odds))||Number(payload.combined_odds)<=1)issues.push('Enter valid combined odds greater than 1 before publishing.');
    const seen=new Set();
    (payload.selections||[]).forEach((leg,index)=>{
      const label='Selection '+(index+1);
      if(!String(leg.home_team||'').trim()||!String(leg.away_team||'').trim())issues.push(label+': both teams are required.');
      if(!String(leg.selection||leg.label||'').trim())issues.push(label+': a prediction/selection is required.');
      const kickoff=leg.kickoff_at||leg.kickoff_time;
      if(!kickoff||!Number.isFinite(Date.parse(kickoff)))issues.push(label+': a valid kickoff timestamp is required.');
      if(leg.confidence!==undefined&&leg.confidence!==null&&(!Number.isFinite(Number(leg.confidence))||Number(leg.confidence)<0||Number(leg.confidence)>100))issues.push(label+': confidence must be between 0 and 100.');
      const fixtureKey=leg.fixture_id!=null?'fixture:'+leg.fixture_id:leg.match_id!=null?'match:'+leg.match_id:'teams:'+String(leg.home_team||'').trim().toLowerCase()+'|'+String(leg.away_team||'').trim().toLowerCase();const marketKey=String(leg.market||leg.market_label||leg.selection||'').trim().toLowerCase();const key=fixtureKey+'::'+marketKey;
      if(seen.has(key))issues.push(label+': duplicate fixture in this accumulator.');
      seen.add(key);
    });
    if(payload.publication_status==='settled'&&payload.result_status==='pending')issues.push('A settled accumulator must have a Won, Lost or Void result.');
    return issues;
  }
  $('accProduct').addEventListener('change',()=>{if(!state.editingAccumulatorId)$('accTitle').value=products[$('accProduct').value]||$('accProduct').value;});
  $('accSaveBtn').addEventListener('click',async()=>{
    let selections;
    try{selections=readAccumulatorLegEditor();$('accSelections').value=JSON.stringify(selections,null,2);}catch(error){status('accStatus','Could not read selections: '+error.message);return;}
    const selectedProduct=$('accProduct').value;const minSelections=selectedProduct==='vip_rollover'?1:2;const maxSelections=['vip_doubles','vip_rollover'].includes(selectedProduct)?3:10;if(!Array.isArray(selections)||selections.length<minSelections||selections.length>maxSelections){status('accStatus',selectedProduct==='vip_rollover'?'Rollover needs 1–3 selections.':selectedProduct==='vip_doubles'?'VIP Double needs exactly 3 selections.':'An accumulator needs between 2 and 10 selections.');return;}if(selectedProduct==='vip_doubles'&&selections.length!==3){status('accStatus','VIP Double needs exactly 3 selections.');return;}
    const targetInput=$('accTarget').value.trim();
    const target=targetInput===''?null:Number(targetInput);
    if(targetInput!==''&&(!Number.isFinite(target)||target<=1)){status('accStatus','Target odds must be greater than 1.');return;}
    if($('accProduct').value!=='vip_rollover'&&target===null){status('accStatus','Enter target odds greater than 1 for this product.');return;}
    const odds=$('accOdds').value===''?null:Number($('accOdds').value);
    if(odds!==null&&(!Number.isFinite(odds)||odds<=1)){status('accStatus','Combined odds must be greater than 1.');return;}
    if(selections.some(x=>x.decimal_odds!==undefined&&(!Number.isFinite(Number(x.decimal_odds))||Number(x.decimal_odds)<=1))){status('accStatus','Each leg decimal odds value must be greater than 1, or left blank.');return;}
    const publication=$('accPublication').value;
    const existing=state.accumulators.find(x=>x.id===state.editingAccumulatorId);
    if(existing&&existing.publication_status==='published'&&existing.result_status==='pending'&&$('accResult').value!=='pending'){status('accStatus','Use the verified settlement panel to record a result. Do not set the overall result directly.');return;}
    if(existing&&existing.publication_status==='settled'){status('accStatus','This settled record is locked to protect historical performance. Create a new record if a correction is required.');return;}
    const allLegOdds=selections.length>0&&selections.every(x=>Number.isFinite(Number(x.decimal_odds))&&Number(x.decimal_odds)>1);
    const calculatedOdds=allLegOdds?selections.reduce((total,x)=>total*Number(x.decimal_odds),1):null;
    const finalOdds=allLegOdds?Number(calculatedOdds.toFixed(4)):odds;
    const payload={prediction_date:$('accDate').value,product_key:$('accProduct').value,audience:$('accAudience').value,title:$('accTitle').value.trim(),selections,combined_odds:finalOdds,target_odds:target,publication_status:existing?.publication_status==='settled'?'settled':publication,result_status:existing?.result_status==='settled'?existing.result_status:$('accResult').value,notes:$('accNotes').value.trim()||null,published_at:existing?.published_at||(publication==='draft'?null:new Date().toISOString()),settled_at:existing?.settled_at||(existing?.publication_status==='settled'?existing.settled_at:null)};
    if(!payload.title||!payload.prediction_date){status('accStatus','Date and title are required.');return;}
    if(publication!=='draft'&&payload.publication_status!=='settled'){
      const issues=validateAccumulatorForPublish(payload);
      if(issues.length){status('accStatus','Publishing blocked: '+issues.join(' '));return;}
      if(!confirm('This will publish/update '+payload.title+' on the public product page. Confirm every leg, kickoff, selection and combined odds.'))return;
    }
    const button=$('accSaveBtn');button.disabled=true;button.textContent=publication==='draft'?'Saving draft…':'Publishing verified slip…';
    try{
      const request=state.editingAccumulatorId
        ?supabaseClient.from('daily_accumulators').update(payload).eq('id',state.editingAccumulatorId)
        :supabaseClient.from('daily_accumulators').insert(payload);
      const {error}=await request;
      if(error)throw error;
      status('accStatus',publication==='draft'?'Accumulator draft saved.':'Accumulator published after validation.',true);
      resetAccumulatorForm();await loadAccumulators();
    }catch(error){status('accStatus','Save failed: '+(error.message||error));}
    finally{button.disabled=false;button.textContent=state.editingAccumulatorId?'Update accumulator':'Save accumulator';}
  });
  $('accDeleteBtn').addEventListener('click',async()=>{
    if(!state.editingAccumulatorId||!confirm('Delete this accumulator? This cannot be undone.'))return;
    const {error}=await supabaseClient.from('daily_accumulators').delete().eq('id',state.editingAccumulatorId);
    if(error){status('accStatus','Delete failed: '+error.message);return;}
    status('accStatus','Accumulator deleted.',true);resetAccumulatorForm();await loadAccumulators();
  });
  $('accCancelBtn').addEventListener('click',resetAccumulatorForm);
  $('accRefresh').addEventListener('click',loadAccumulators);
  ['accSearch','accProductFilter','accResultFilter'].forEach(id=>$(id).addEventListener(id==='accSearch'?'input':'change',renderAccumulatorRecords));
  $('accPreviewDate').value=today();$('accPreviewDate').addEventListener('change',renderAccumulatorPreview);

  const originalShowDash=window.showDash;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$('dash')?.style.display==='block'){loadPublicPicks();loadAccumulators();}});
  document.addEventListener('DOMContentLoaded',()=>{});
  window.loadPublicContentAdmin=async()=>{resetPickForm();resetAccumulatorForm();$('publicPicksDate').value=today();await Promise.all([loadPublicPicks(),loadAccumulators()]);};
})();

// Load the Autoblog Studio alongside the existing blog admin workspace.
(() => {
  const script = document.createElement("script");
  script.src = "js/autoblog-admin.js?v=10";
  script.defer = true;
  document.body.appendChild(script);
})();
