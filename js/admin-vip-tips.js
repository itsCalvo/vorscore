(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const TZ = 'Africa/Nairobi';
  const state = { date: null, double: [], rollover: [], doubleRule: '', rolloverRule: '', feed: null, generatedAt: null };
  const NO_PICKS = "Today our experts couldn't find better rollover teams. We try again tomorrow.";
  const nowEatDate = () => new Intl.DateTimeFormat('en-CA', {timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  function eatDayEnd(date) {
    const [year,month,day] = date.split('-').map(Number);
    return new Date(Date.UTC(year,month-1,day+1)-3*60*60*1000);
  }
  function ageHours(value) {
    const stamp = Date.parse(value || '');
    return Number.isFinite(stamp) ? Math.max(0,(Date.now()-stamp)/3600000) : null;
  }
  function ageDays(value, date) {
    const stamp = Date.parse(String(value || '')+'T00:00:00Z');
    const target = Date.parse(String(date || '')+'T00:00:00Z');
    return Number.isFinite(stamp) ? Math.floor((target-stamp)/86400000) : null;
  }
  function obj(value) {
    if(value && typeof value === 'object' && !Array.isArray(value)) return value;
    if(typeof value === 'string') { try { const parsed=JSON.parse(value); return parsed && typeof parsed==='object' && !Array.isArray(parsed) ? parsed : {}; } catch(_){} }
    return {};
  }
  function probability(model,key) {
    const calibrated=obj(model.calibrated), raw=obj(model.raw);
    const n=Number(calibrated[key] ?? raw[key]);
    return Number.isFinite(n) && n>=0 && n<=1 ? n : null;
  }
  function eligibleRow(row,date,now) {
    if(!['scheduled','upcoming'].includes(String(row.status||'').toLowerCase())) return null;
    if(!row.kickoff_at || Date.parse(row.kickoff_at)<=now.getTime()) return null;
    const modelName=String(row.selected_model||'');
    const all=obj(row.model_predictions), model=obj(all[modelName]);
    if(!modelName || !Object.keys(model).length || row.model_ready!==true || row.model_stale!==false) return null;
    const gates=obj(model.gates), dataStatus=obj(model.data_status);
    if(gates.probabilities!==true || dataStatus.stale!==false) return null;
    const computed=row.model_computed_at || model.computed_at;
    const computedAge=ageHours(computed);
    const dataThrough=row.model_data_through || model.data_through;
    const dataAge=ageDays(dataThrough,date);
    if(computedAge===null || computedAge>168 || dataAge===null || dataAge>7) return null;
    const home=probability(model,'home'), away=probability(model,'away'), over15=probability(model,'over_1.5');
    const draw=probability(model,'draw');
    if(home===null || away===null || draw===null || over15===null) return null;
    return {
      fixture_id: row.slug,
      fixture_slug: row.slug,
      match_date: row.match_date,
      kickoff_at: row.kickoff_at,
      league: row.league_name || row.league_code || 'Football',
      country: row.country || '',
      home_team: row.home_team,
      away_team: row.away_team,
      model: modelName,
      model_version: model.model || modelName,
      model_computed_at: computed,
      model_data_through: dataThrough,
      home_probability: home,
      away_probability: away,
      draw_probability: draw,
      is_home_top: home>away && home>draw,
      over15_probability: over15,
      home_confidence: Math.round(home*100),
      over15_confidence: Math.round(over15*100),
    };
  }
  function legFrom(match,kind) {
    const home=kind==='HOME';
    const probability=home?match.home_probability:match.over15_probability;
    const confidence=home?match.home_confidence:match.over15_confidence;
    return {
      fixture_id: match.fixture_id,
      fixture_slug: match.fixture_slug,
      match_date: match.match_date,
      kickoff_at: match.kickoff_at,
      league: match.league,
      country: match.country,
      home_team: match.home_team,
      away_team: match.away_team,
      market: home?'1X2':'GOALS',
      market_label: home?'1X2 · Home Win':'Over 1.5 Goals',
      selection: home?'HOME':'OVER_1_5',
      label: home?'Home win':'Over 1.5 goals',
      confidence,
      probability,
      model: match.model,
      model_version: match.model_version,
      model_computed_at: match.model_computed_at,
      model_data_through: match.model_data_through,
      result_status:'pending',
    };
  }
  function rank(a,b,key) { return b[key]-a[key] || b.kickoff_at.localeCompare(a.kickoff_at); }
  function buildDouble(matches) {
    const homes=matches.filter(m=>m.is_home_top).sort((a,b)=>rank(a,b,'home_probability')).slice(0,2).map(m=>legFrom(m,'HOME'));
    const overs=matches.filter(m=>m.over15_probability!==null).sort((a,b)=>rank(a,b,'over15_probability'));
    if(overs.length) homes.push(legFrom(overs[0],'OVER_1_5'));
    return {picks:homes,rule:'Top 2 HOME probabilities + top Over 1.5 probability'};
  }
  function buildRollover(matches) {
    const ranked=matches.slice().sort((a,b)=>rank(a,b,'over15_probability'));
    const high=ranked.filter(m=>m.over15_confidence>=80);
    const middle=ranked.filter(m=>m.over15_confidence>=70 && m.over15_confidence<80);
    const fallback=ranked.filter(m=>m.over15_confidence>=60 && m.over15_confidence<70);
    let chosen=[],rule='';
    if(high.length>=3) { chosen=high.slice(0,3); rule='80%+ tier · top 3'; }
    else if(high.length>0) {
      chosen=high.slice(0,3);
      const fillers=middle.filter(m=>m.over15_confidence>=75).slice(0,3-chosen.length);
      chosen=chosen.concat(fillers);
      rule='80%+ tier, topped up only with 75%+ selections';
    } else if(middle.length) {
      chosen=middle.slice(0,2);
      rule='Fallback · top 2 from 70%–79%';
    } else if(fallback.length) {
      chosen=fallback.slice(0,1);
      rule='Last resort · top 1 from 60%–69%';
    } else {
      rule=NO_PICKS;
    }
    return {picks:chosen.map(m=>legFrom(m,'OVER_1_5')),rule};
  }
  function kickoff(value) {
    return value ? new Date(value).toLocaleString('en-KE',{timeZone:TZ,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})+' EAT' : 'Kickoff TBC';
  }
  function render(containerId,countId,legs,emptyText) {
    const el=$(containerId); $(countId).textContent=legs.length+' pick'+(legs.length===1?'':'s');
    if(!legs.length) { el.innerHTML='<div class="admin-acc-empty">'+esc(emptyText)+'</div>'; return; }
    el.innerHTML='<div class="table-scroll"><table><thead><tr><th>Fixture / kickoff</th><th>Selection</th><th>Confidence</th></tr></thead><tbody>'+
      legs.map((p,i)=>'<tr><td><strong>'+esc(p.home_team)+' vs '+esc(p.away_team)+'</strong><small>'+esc(p.league)+' · '+esc(kickoff(p.kickoff_at))+'</small></td><td><strong>'+esc(p.label)+'</strong><small>'+esc(p.market_label)+'</small></td><td class="vip-builder-confidence">'+esc(p.confidence)+'%</td></tr>').join('')+
      '</tbody></table></div>';
  }
  function setStatus(message,ok=false) {
    $('vipBuilderStatus').textContent=message;
    $('vipBuilderStatus').style.color=ok?'var(--green)':'var(--text-dim)';
  }
  async function generate() {
    const date=$('vipTipsDate').value || nowEatDate();
    const button=$('vipGenerateBtn'); button.disabled=true; button.textContent='Evaluating model fixtures…';
    $('vipSaveDouble').disabled=true; $('vipSaveRollover').disabled=true;
    state.date=date; state.double=[]; state.rollover=[]; await loadSavedRows();
    try {
      if(date<nowEatDate()) throw new Error('Historical dates cannot be generated. Choose today or a future date.');
      const now=new Date(), end=eatDayEnd(date);
      const {data:rows,error}=await supabaseClient.from('football_charts_matches')
        .select('slug,match_date,kickoff_at,status,league_code,country,league_name,home_team,away_team,selected_model,model_predictions,model_computed_at,model_data_through,model_stale,model_ready')
        .eq('match_date',date).gte('kickoff_at',now.toISOString()).lt('kickoff_at',end.toISOString())
        .in('status',['scheduled','upcoming']).order('kickoff_at',{ascending:true}).limit(1000);
      if(error) throw error;
      const {data:latest,error:feedError}=await supabaseClient.from('football_charts_matches').select('fetched_at').order('fetched_at',{ascending:false}).limit(1).maybeSingle();
      if(feedError) throw feedError;
      const feedAge=ageHours(latest?.fetched_at);
      if(feedAge===null || feedAge>168) throw new Error('Football-Charts feed is stale or unavailable. Refresh the fixture/model feed before generating VIP tips.');
      const matches=(rows||[]).map(row=>eligibleRow(row,date,now)).filter(Boolean).filter(m=>m.home_team&&m.away_team);
      if(!matches.length) throw new Error('No upcoming fixtures passed the model freshness and quality checks. No selections were fabricated.');
      const double=buildDouble(matches), rollover=buildRollover(matches);
      state.double=double.picks; state.rollover=rollover.picks;
      state.doubleRule=double.rule; state.rolloverRule=rollover.rule;
      state.generatedAt=new Date().toISOString(); state.feed={age:feedAge,fixtures:rows?.length||0,eligible:matches.length};
      render('vipDoublePreview','vipDoubleCount',state.double,'No eligible HOME or Over 1.5 selections are available.');
      render('vipRolloverPreview','vipRolloverCount',state.rollover,NO_PICKS);
      $('vipDoubleRule').textContent=double.rule;
      $('vipRolloverRule').textContent=rollover.rule;
      $('vipSaveDouble').disabled=state.double.length!==3;
      $('vipSaveRollover').disabled=state.rollover.length===0;
      setStatus('Generated '+matches.length+' eligible fixtures · feed age '+feedAge.toFixed(1)+'h · '+date+' EAT.',true);
    } catch(error) {
      render('vipDoublePreview','vipDoubleCount',[],'Could not generate VIP Double.');
      render('vipRolloverPreview','vipRolloverCount',[],'Selection data is unavailable. Refresh the model feed and try again.');
      $('vipDoubleRule').textContent='Not generated'; $('vipRolloverRule').textContent='Not generated';
      setStatus(error.message||String(error));
    } finally { button.disabled=false; button.textContent='Generate VIP tips'; }
  }
  async function saveDraft(product,picks,rule) {
    if(!picks.length) { setStatus('There are no qualifying selections to save.'); return; }
    if(product==='vip_doubles' && picks.length!==3) { setStatus('VIP Double requires two HOME wins and one Over 1.5 selection.'); return; }
    const existing=state.accumulatorRows?.[product];
    if(existing && ['published','settled'].includes(existing.publication_status)) {
      setStatus('A '+existing.publication_status+' '+(product==='vip_doubles'?'VIP Double':'VIP Rollover')+' already exists for this date. Edit that record instead of overwriting it.');
      return;
    }
    const title=product==='vip_doubles'?'VIP Double':'VIP Rollover';
    const payload={
      prediction_date:state.date,product_key:product,audience:'vip',title,
      selections:picks,combined_odds:null,target_odds:product==='vip_doubles'?2:null,
      publication_status:'draft',result_status:'pending',
      notes:'Auto-selected by VIP Tips Builder. '+rule+'. Generated '+state.generatedAt+'. Bookmaker odds not attached.',
      published_at:null,settled_at:null,
    };
    const button=$(product==='vip_doubles'?'vipSaveDouble':'vipSaveRollover');
    button.disabled=true;button.textContent='Saving draft…';
    try {
      const {error}=await supabaseClient.from('daily_accumulators').upsert(payload,{onConflict:'prediction_date,product_key'});
      if(error) throw error;
      setStatus(title+' saved as a VIP draft. Add verified bookmaker odds before publishing.',true);
      await loadSavedRows();
    } catch(error) { setStatus('Draft save failed: '+(error.message||error)); }
    finally { button.disabled=false;button.textContent=product==='vip_doubles'?'Save Double draft':'Save Rollover draft'; }
  }
  async function loadSavedRows() {
    const date=state.date || $('vipTipsDate').value || nowEatDate();
    const {data,error}=await supabaseClient.from('daily_accumulators').select('id,product_key,publication_status,selections,notes,combined_odds').eq('prediction_date',date).in('product_key',['vip_doubles','vip_rollover']);
    if(error) throw error;
    state.accumulatorRows={};
    (data||[]).forEach(row=>state.accumulatorRows[row.product_key]=row);
  }
  async function loadAdminVipTips() {
    if(!$('vipTipsBuilder') || !$('vipTipsDate')) return;
    $('vipTipsDate').value=nowEatDate();
    state.date=$('vipTipsDate').value;
    try {
      await loadSavedRows();
      const d=state.accumulatorRows?.vip_doubles;
      const r=state.accumulatorRows?.vip_rollover;
      if(d?.publication_status==='published' && Array.isArray(d.selections) && d.selections.length) {
        state.double=d.selections; state.doubleRule='Automatically published daily';
        render('vipDoublePreview','vipDoubleCount',state.double,'No VIP Double has been published.');
        $('vipDoubleRule').textContent='Published automatically · '+state.double.length+' selections';
        $('vipSaveDouble').disabled=true;
      }
      if(r?.publication_status==='published' && Array.isArray(r.selections) && r.selections.length) {
        state.rollover=r.selections; state.rolloverRule='Automatically published daily';
        render('vipRolloverPreview','vipRolloverCount',state.rollover,'No Rollover picks published.');
        $('vipRolloverRule').textContent='Published automatically · '+state.rollover.length+' selections';
        $('vipSaveRollover').disabled=true;
      }
      if(d?.publication_status==='published' || r?.publication_status==='published') setStatus('Automatically generated records loaded for '+state.date+'. Daily publishing target: 10:15 EAT.',true);
      else setStatus('Automatic VIP generation is scheduled daily for 10:15 EAT. Manual generation remains available.');
    } catch(error) { setStatus('Could not check existing VIP records: '+(error.message||error)); }
  }
  $('vipGenerateBtn').addEventListener('click',generate);
  $('vipSaveDouble').addEventListener('click',()=>saveDraft('vip_doubles',state.double,state.doubleRule));
  $('vipSaveRollover').addEventListener('click',()=>saveDraft('vip_rollover',state.rollover,state.rolloverRule));
  $('vipTipsDate').value=nowEatDate();
  $('vipTipsDate').addEventListener('change',async()=>{state.date=$('vipTipsDate').value;try{await loadSavedRows();}catch(error){setStatus(error.message||String(error));}});
  window.loadAdminVipTips=loadAdminVipTips;
})();