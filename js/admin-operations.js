(() => {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const TZ='Africa/Nairobi';
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const state={results:[],fixtures:[],analytics:[],selected:new Set()};
  const markets=[['straight-wins','Straight Wins'],['over-1.5','Over 1.5'],['under-1.5','Under 1.5'],['btts','BTTS'],['over-2.5','Over 2.5'],['under-2.5','Under 2.5'],['over-3.5','Over 3.5'],['under-3.5','Under 3.5']];
  const msg=(id,text,ok=false)=>{if($(id)){$(id).textContent=text;$(id).className='status-msg '+(ok?'ok':'err');}};
  const dt=v=>v?new Date(v).toLocaleString('en-KE',{timeZone:TZ,dateStyle:'medium',timeStyle:'short'}):'Kickoff TBC';
  async function loadTelegramDeliveryMonitor(){
    ['telegramDeliveryTotal','telegramDeliverySent','telegramDeliveryFailed','telegramDeliveryLastSent'].forEach(id=>{if($(id))$(id).textContent='…';});
    $('telegramDeliveryRows').innerHTML='<div class="ops-muted">Loading Telegram delivery attempts…</div>';
    try{
      const {data,error}=await supabaseClient.from('telegram_delivery_attempts')
        .select('created_at,publisher,slot,destination_label,status,message_id,error_code,error_description,attempt_number,duration_ms,correlation_key')
        .order('created_at',{ascending:false}).limit(100);
      if(error)throw error;
      const rows=data||[],sent=rows.filter(x=>x.status==='sent'),failed=rows.filter(x=>x.status==='failed');
      const lastSent=sent[0];
      $('telegramDeliveryTotal').textContent=String(rows.length);
      $('telegramDeliverySent').textContent=String(sent.length);
      $('telegramDeliveryFailed').textContent=String(failed.length);
      $('telegramDeliveryLastSent').textContent=lastSent?dt(lastSent.created_at):'None yet';
      const date=today();
      const nowEAT=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date());
      const expected=[
        {key:'public:'+date+':bet_of_day',label:'Bet of the Day',time:'09:00',publisher:'Public channel'},
        {key:'public:'+date+':free_picks',label:'Free Picks',time:'09:05',publisher:'Public channel'},
        {key:'public:'+date+':high_five',label:'High Five',time:'09:10',publisher:'Public channel'},
        {key:'public:'+date+':cta',label:'Website / VIP CTA',time:'09:15',publisher:'Public channel'},
        {key:'public:'+date+':results',label:'Previous-day results',time:'09:20',publisher:'Public channel'},
        {key:'vip:'+date+':vip_doubles:scheduled_tips',label:'VIP Double',time:'11:00',publisher:'VIP channel'},
        {key:'vip:'+date+':vip_rollover:scheduled_tips',label:'VIP Rollover',time:'11:00',publisher:'VIP channel'}
      ];
      $('telegramDeliveryCoverage').innerHTML=expected.map(item=>{
        const attempts=rows.filter(x=>x.correlation_key===item.key);
        const latest=attempts[0];
        const due=nowEAT>=item.time;
        const status=latest?(latest.status==='sent'?'Telegram accepted':latest.status==='failed'?'Failed':'Skipped'):(due?'Missing attempt':'Not due yet');
        const cls=latest?(latest.status==='sent'?'good':latest.status==='failed'?'bad':'ops-muted'):(due?'bad':'ops-muted');
        const detail=latest?'Last attempt '+dt(latest.created_at)+' · Attempt '+(latest.attempt_number||1)+(attempts.length>1?' · '+attempts.length+' total attempts':'')+(latest.error_description?' · '+latest.error_description:''):(due?'Scheduled at '+item.time+' EAT. No delivery attempt has been logged.':'Scheduled for '+item.time+' EAT; this slot is not due yet.');
        return '<div class="ops-check"><b class="'+cls+'">'+(latest?.status==='sent'?'✓':latest?.status==='failed'||(!latest&&due)?'!':'·')+'</b><div><strong>'+esc(item.label)+'</strong><small>'+esc(item.publisher)+' · Scheduled '+item.time+' EAT · '+esc(detail)+'</small></div><span class="ops-muted">'+status+'</span></div>';
      }).join('');
      $('telegramDeliveryRows').innerHTML=rows.length?rows.map(row=>{
        const ok=row.status==='sent',label=ok?'Accepted':row.status==='failed'?'Failed':'Skipped';
        const details=[row.publisher,row.message_id?'Message ID '+row.message_id:null,'Attempt '+(row.attempt_number||1),row.duration_ms!=null?row.duration_ms+'ms':null,row.error_code?'Telegram '+row.error_code:null].filter(Boolean).join(' · ');
        return '<div class="ops-check"><b class="'+(ok?'good':row.status==='failed'?'bad':'ops-muted')+'">'+(ok?'✓':row.status==='failed'?'!':'·')+'</b><div><strong>'+esc(row.destination_label)+' · '+esc(row.slot)+'</strong><small>'+esc(details)+' · '+esc(dt(row.created_at))+(row.error_description?' · '+esc(row.error_description):'')+'</small></div><span class="ops-muted">'+label+'</span></div>';
      }).join(''):'<div class="ops-muted">No Telegram send attempts have been recorded yet. New publisher executions will appear here.</div>';
      $('telegramDeliveryStatus').textContent='Showing the latest '+rows.length+' attempts. Checked '+new Date().toLocaleString('en-KE',{timeZone:TZ})+' EAT. A retry creates a separate attempt record.';
    }catch(error){
      ['telegramDeliveryTotal','telegramDeliverySent','telegramDeliveryFailed','telegramDeliveryLastSent'].forEach(id=>{if($(id))$(id).textContent='—';});
      $('telegramDeliveryRows').innerHTML='<div class="ops-check"><b class="bad">!</b><div><strong>Delivery log unavailable</strong><small>'+esc(error.message||error)+'</small></div></div>';
      if($('telegramDeliveryCoverage'))$('telegramDeliveryCoverage').innerHTML='';
      $('telegramDeliveryStatus').textContent='Check admin access to telegram_delivery_attempts.';
    }
  }

  async function fetchDailyPicksStatus(){
    const response=await fetch(SUPABASE_URL+'/functions/v1/daily-picks',{
      method:'POST',
      headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+SUPABASE_ANON_KEY,'Content-Type':'application/json'},
      body:'{}'
    });
    let data={};try{data=await response.json();}catch(_){}
    if(!response.ok||!data.ok)throw new Error(data.error||'Daily picks status unavailable.');
    return data;
  }
  async function loadModelFreshnessMonitor(){
    ['modelFreshSelected','modelFreshStored','modelFreshFiltered','modelFreshFeedAge','modelFreshModelAge','modelFreshDataThrough'].forEach(id=>{if($(id))$(id).textContent='…';});
    try{
      const data=await fetchDailyPicksStatus(),stats=data.stats||{},feed=data.feed||{},model=data.model_freshness||{};
      $('modelFreshSelected').textContent=String(stats.selected??0);
      $('modelFreshStored').textContent=String(stats.stored_snapshot_picks??0);
      $('modelFreshFiltered').textContent=String(stats.filtered_stale_snapshot_picks??0);
      $('modelFreshFeedAge').textContent=feed.age_hours==null?'Unknown':Number(feed.age_hours).toFixed(1)+'h'+(feed.stale?' · stale':'');
      $('modelFreshModelAge').textContent=model.oldest_model_age_hours==null?'—':Number(model.oldest_model_age_hours).toFixed(1)+'h / '+model.max_model_age_hours+'h';
      $('modelFreshDataThrough').textContent=model.oldest_data_through&&model.newest_data_through?model.oldest_data_through+' – '+model.newest_data_through:'No eligible data';
      $('modelFreshStatus').textContent=(data.message||'Freshness status loaded.')+' Feed limit '+(feed.max_age_hours??36)+'h; model limit '+(model.max_model_age_hours??72)+'h; data limit '+(model.max_data_age_days??4)+' days. Checked '+new Date().toLocaleString('en-KE',{timeZone:TZ})+' EAT.';
    }catch(error){
      ['modelFreshSelected','modelFreshStored','modelFreshFiltered','modelFreshFeedAge','modelFreshModelAge','modelFreshDataThrough'].forEach(id=>{if($(id))$(id).textContent='—';});
      $('modelFreshStatus').textContent='Model freshness monitor unavailable: '+(error.message||error);
    }
  }
  const statusLabel=s=>({won:'Won',lost:'Lost',void:'Void'}[s]||'Pending');
  async function loadResults(){
    const from=$('opsFrom')?.value||'2000-01-01',to=$('opsTo')?.value||today();
    $('resultsRows').innerHTML='<tr><td colspan="8">Loading prediction ledger…</td></tr>';
    const {data,error}=await supabaseClient.from('daily_prediction_picks')
      .select('id,prediction_date,kickoff_at,league,home_team,away_team,market_key,label,selection,confidence,result_status,final_home_score,final_away_score')
      .gte('prediction_date',from).lte('prediction_date',to).order('kickoff_at',{ascending:false}).limit(1500);
    if(error){$('resultsRows').innerHTML='<tr><td colspan="8">Could not load: '+esc(error.message)+'</td></tr>';return;}
    state.results=data||[];state.selected.clear();renderResults();
  }
  function renderResults(){
    const rows=state.results.filter(r=>(!$('opsMarket').value||r.market_key===$('opsMarket').value)&&(!$('opsStatus').value||r.result_status===$('opsStatus').value));
    const wins=rows.filter(r=>r.result_status==='won').length,losses=rows.filter(r=>r.result_status==='lost').length,voids=rows.filter(r=>r.result_status==='void').length,pending=rows.filter(r=>!['won','lost','void'].includes(r.result_status)).length;
    $('resTotal').textContent=rows.length;$('resWins').textContent=wins;$('resLosses').textContent=losses;$('resPending').textContent=pending;
    $('resultsRows').innerHTML=rows.map(r=>'<tr><td><input type="checkbox" data-result-check="'+r.id+'" aria-label="Select '+esc(r.home_team)+' vs '+esc(r.away_team)+'"></td><td>'+esc(r.prediction_date)+'</td><td><strong>'+esc(r.home_team)+' vs '+esc(r.away_team)+'</strong><small class="ops-muted">'+esc(r.league||'')+' · '+esc(dt(r.kickoff_at))+'</small></td><td>'+esc(markets.find(m=>m[0]===r.market_key)?.[1]||r.market_key)+'</td><td>'+esc(r.label||r.selection)+'</td><td><span class="ops-status '+esc(r.result_status||'pending')+'">'+esc(statusLabel(r.result_status))+'</span></td><td>'+((r.final_home_score??'—')+' : '+(r.final_away_score??'—'))+'</td><td><button class="icon-link" data-result-edit="'+r.id+'" type="button">Settle / edit</button></td></tr>').join('')||'<tr><td colspan="8">No published picks in this date range.</td></tr>';
    $('resultsRows').querySelectorAll('[data-result-check]').forEach(el=>el.addEventListener('change',()=>{el.checked?state.selected.add(el.dataset.resultCheck):state.selected.delete(el.dataset.resultCheck);}));
    $('resultsRows').querySelectorAll('[data-result-edit]').forEach(el=>el.addEventListener('click',()=>openResultEditor(el.dataset.resultEdit)));
    $('resSelected').textContent=state.selected.size+' selected';
  }
  function openResultEditor(id){
    const r=state.results.find(x=>x.id===id);if(!r)return;
    $('resultEditId').value=r.id;$('resultEditFixture').textContent=r.home_team+' vs '+r.away_team;
    $('resultEditHome').value=r.final_home_score??'';$('resultEditAway').value=r.final_away_score??'';
    $('resultEditStatus').value=r.result_status||'pending';$('resultEditor').hidden=false;
    $('resultEditor').scrollIntoView({behavior:'smooth',block:'center'});
  }
  async function saveResult(){
    const id=$('resultEditId').value;if(!id)return;
    const h=$('resultEditHome').value===''?null:Number($('resultEditHome').value),a=$('resultEditAway').value===''?null:Number($('resultEditAway').value),status=$('resultEditStatus').value;
    if((h===null)!==(a===null)||[h,a].some(v=>v!==null&&(!Number.isInteger(v)||v<0))){msg('resultEditMsg','Enter both non-negative whole-number scores, or leave both blank.');return;}
    if((status==='won'||status==='lost')&&(h===null||a===null)){msg('resultEditMsg','A Won/Lost result requires both final scores. Use Void if the match was abandoned.');return;}
    const {error}=await supabaseClient.from('daily_prediction_picks').update({final_home_score:h,final_away_score:a,result_status:status,settled_at:status==='pending'?null:new Date().toISOString()}).eq('id',id);
    if(error){msg('resultEditMsg','Save failed: '+error.message);return;}
    msg('resultEditMsg','Result saved. Admin performance and the public archive now use this same record.',true);$('resultEditor').hidden=true;await Promise.all([loadResults(),loadAnalytics()]);
  }
  async function bulkSettle(){
    const ids=[...state.selected];if(!ids.length){msg('bulkResultMsg','Select at least one pick first.');return;}
    const status=$('bulkResultStatus').value;if((status==='won'||status==='lost')&&ids.some(id=>{const row=state.results.find(r=>r.id===id);return row?.final_home_score===null||row?.final_home_score===undefined||row?.final_away_score===null||row?.final_away_score===undefined;})){msg('bulkResultMsg','Bulk Won/Lost requires final scores on every selected pick. Set scores individually first, or bulk-set Void.');return;}if(!confirm('Set '+ids.length+' selected predictions to '+status.toUpperCase()+'?'))return;
    const {error}=await supabaseClient.from('daily_prediction_picks').update({result_status:status,settled_at:status==='pending'?null:new Date().toISOString()}).in('id',ids);
    if(error){msg('bulkResultMsg','Bulk update failed: '+error.message);return;}
    msg('bulkResultMsg',ids.length+' picks updated. Performance figures refreshed.',true);await Promise.all([loadResults(),loadAnalytics()]);
  }
  async function runPublishingCheck(){
    const button=$('publishCheckBtn');
    if(button){button.disabled=true;button.textContent='Checking live board…';}
    $('publishChecks').innerHTML='<div class="ops-muted">Fetching the exact public feed and validating its data…</div>';
    $('publishSummary').textContent='Validation in progress…';
    try{
      const response=await fetch(SUPABASE_URL+'/functions/v1/daily-picks',{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:'{}'});
      let data;try{data=await response.json();}catch(_){throw new Error('Daily-picks returned invalid JSON.');}
      if(!response.ok||!data?.ok)throw new Error(data?.error||'Daily board endpoint failed.');
      const groups=Array.isArray(data.groups)?data.groups:[];
      const picks=groups.flatMap(g=>Array.isArray(g?.picks)?g.picks.map(p=>({...p,_market:g.id||p.market_key||'unknown'})):[]);
      const checks=[];
      const add=(label,ok,detail,level='blocker')=>checks.push({label,ok:!!ok,detail,level});
      const todayDate=today();
      const groupIds=groups.map(g=>g?.id).filter(Boolean);
      const duplicateGroups=groupIds.filter((id,i)=>groupIds.indexOf(id)!==i);
      const seen=new Set(),duplicates=[];
      picks.forEach(p=>{
        const fixture=String(p.fixture_id??p.match_id??[p.home_team,p.away_team,p.kickoff_at||''].join('|')).trim().toLowerCase();
        const key=p._market+'|'+fixture;
        if(seen.has(key))duplicates.push((p.home_team||'Unknown')+' vs '+(p.away_team||'Unknown')+' · '+p._market);
        seen.add(key);
      });
      const missingFields=picks.filter(p=>!p.home_team||!p.away_team||!p.selection||!p.label);
      const invalidConfidence=picks.filter(p=>p.confidence===null||p.confidence===undefined||!Number.isFinite(Number(p.confidence))||Number(p.confidence)<0||Number(p.confidence)>100);
      const missingKickoff=picks.filter(p=>!p.kickoff_at||!Number.isFinite(Date.parse(p.kickoff_at)));
      const missingLeague=picks.filter(p=>!String(p.league||'').trim());
      const latePicks=picks.filter(p=>p.kickoff_at&&Number.isFinite(Date.parse(p.kickoff_at))&&Date.parse(p.kickoff_at)<Date.now()&&p.result_status==='pending');
      const emptyMarkets=groups.filter(g=>!Array.isArray(g?.picks)||g.picks.length===0).map(g=>g.label||g.id||'Unnamed market');
      add('Public feed responds',true,'Daily-picks endpoint returned a valid response.');
      add('Feed date is current',data.date===todayDate,'Returned date: '+(data.date||'missing')+' · expected EAT date: '+todayDate+'.');
      add('At least one public selection',picks.length>0,picks.length+' selections returned.');
      add('Market groups are uniquely identified',duplicateGroups.length===0,duplicateGroups.length?'Duplicate group IDs: '+duplicateGroups.join(', '):groupIds.length+' unique market groups.');
      add('Required pick fields complete',missingFields.length===0,missingFields.length?missingFields.length+' picks missing teams, selection or display label.':'All picks have teams, selection and display label.');
      add('Confidence values valid',invalidConfidence.length===0,invalidConfidence.length?invalidConfidence.length+' picks have confidence outside 0–100 or no value.':'All '+picks.length+' picks have valid 0–100 confidence.');
      add('Kickoff timestamps valid',missingKickoff.length===0,missingKickoff.length?missingKickoff.length+' picks have missing or invalid kickoff timestamps.':'All picks have valid kickoff timestamps.');
      add('No duplicate fixture/market entries',duplicates.length===0,duplicates.length?duplicates.slice(0,8).join('; '):'No duplicate fixture-market combinations detected.');
      add('League metadata present',missingLeague.length===0,missingLeague.length?missingLeague.length+' picks have no league metadata.':'League metadata is present for every pick.','warning');
      add('No pending picks with past kickoff',latePicks.length===0,latePicks.length?latePicks.length+' pending picks have already kicked off. Verify live/settled status.':'No pending selection has a past kickoff.','warning');
      add('All market groups populated',emptyMarkets.length===0,emptyMarkets.length?'Empty markets: '+emptyMarkets.join(', '):'Every returned market group contains selections.','warning');
      const blockers=checks.filter(c=>!c.ok&&c.level==='blocker').length;
      const warnings=checks.filter(c=>!c.ok&&c.level==='warning').length;
      $('publishChecks').innerHTML=checks.map(c=>'<div class="ops-check '+(!c.ok?(c.level==='warning'?'warning':'blocked'):'')+'"><b class="'+(c.ok?'good':c.level==='warning'?'warn':'bad')+'">'+(c.ok?'✓':c.level==='warning'?'△':'!')+'</b><div><strong>'+esc(c.label)+'</strong><small>'+esc(c.detail)+'</small></div><span class="ops-muted">'+(c.ok?'PASS':c.level==='warning'?'WARNING':'BLOCKED')+'</span></div>').join('');
      $('publishSummary').textContent=blockers===0
        ?'Quality gate passed · '+picks.length+' live selections checked'+(warnings?' · '+warnings+' warning(s) to review.':' · no warnings.')
        :'Live board needs correction · '+blockers+' critical issue(s) detected'+(warnings?' · '+warnings+' additional warning(s).':'.');
      $('publishSummary').dataset.blocked=String(blockers>0);
      $('publishSummary').dataset.checkedAt=new Date().toISOString();
      $('publishSummary').dataset.feedDate=data.date||'';
      $('publishSummary').dataset.pickCount=String(picks.length);
      $('publishSummary').dataset.blockerCount=String(blockers);
      $('publishSummary').dataset.warningCount=String(warnings);
      $('publishSummary').style.color=blockers?'var(--red)':'var(--green)';
      $('publishChecks').dataset.blockers=String(blockers);
      $('publishChecks').dataset.warnings=String(warnings);
    }catch(e){
      $('publishChecks').innerHTML='<div class="ops-check blocked"><b class="bad">!</b><div><strong>Board validation failed</strong><small>'+esc(e.message||e)+'</small></div><span class="ops-muted">BLOCKED</span></div>';
      $('publishSummary').textContent='Live board status unknown · unable to verify the public feed.';
      $('publishSummary').dataset.blocked='true';
      $('publishSummary').style.color='var(--red)';
    }finally{
      if(button){button.disabled=false;button.textContent='Run live-board checks';}
    }
  }
  async function loadAnalytics(){
    $('analyticsStatus').textContent='Loading archive-aligned performance ledger…';
    const now=new Date().toISOString(),rows=[];let from=0;
    try{
      for(let page=0;page<30;page++){
        const {data,error}=await supabaseClient.from('daily_prediction_picks')
          .select('prediction_date,kickoff_at,league,market_key,probability,confidence,result_status')
          .not('kickoff_at','is',null).lte('kickoff_at',now)
          .order('kickoff_at',{ascending:true}).range(from,from+999);
        if(error)throw error;
        const batch=data||[];rows.push(...batch);
        if(batch.length<1000)break;
        from+=1000;
      }
    }catch(error){$('analyticsStatus').textContent='Analytics unavailable: '+error.message;return;}
    const wins=rows.filter(r=>r.result_status==='won').length;
    const losses=rows.filter(r=>r.result_status==='lost').length;
    const voids=rows.filter(r=>r.result_status==='void').length;
    const pending=rows.length-wins-losses-voids,graded=wins+losses;
    const calibrated=rows.filter(r=>['won','lost'].includes(r.result_status)&&r.probability!==null&&r.probability!==undefined&&Number.isFinite(Number(r.probability))&&Number(r.probability)>=0&&Number(r.probability)<=1);
    const brier=calibrated.length?calibrated.reduce((sum,r)=>{const error=Number(r.probability)-(r.result_status==='won'?1:0);return sum+error*error;},0)/calibrated.length:null;
    $('anaBrier').textContent=brier===null?'—':brier.toFixed(3);
    $('anaBrierNote').textContent=calibrated.length.toLocaleString('en-KE')+' graded picks with probabilities · lower is better';
    $('anaPicks').textContent=rows.length.toLocaleString('en-KE');
    $('anaWins').textContent=wins.toLocaleString('en-KE');
    $('anaLosses').textContent=losses.toLocaleString('en-KE');
    $('anaVoids').textContent=voids.toLocaleString('en-KE');
    $('anaPending').textContent=pending.toLocaleString('en-KE');
    $('anaHitRate').textContent=graded?(wins/graded*100).toFixed(1)+'%':'—';
    $('anaHitRateNote').textContent=graded?graded.toLocaleString('en-KE')+' graded · '+wins+'W / '+losses+'L':'No graded picks yet';
    const marketsMap={};rows.forEach(r=>{const k=r.market_key||'unknown';(marketsMap[k]??={w:0,l:0,p:0,brierSum:0,brierN:0}).w+=r.result_status==='won'?1:0;if(r.result_status==='lost')marketsMap[k].l++;else if(!['won','lost'].includes(r.result_status))marketsMap[k].p++;if(['won','lost'].includes(r.result_status)&&r.probability!==null&&r.probability!==undefined&&Number.isFinite(Number(r.probability))&&Number(r.probability)>=0&&Number(r.probability)<=1){const error=Number(r.probability)-(r.result_status==='won'?1:0);marketsMap[k].brierSum+=error*error;marketsMap[k].brierN++;}});
    $('marketAnalytics').innerHTML=Object.entries(marketsMap).sort((a,b)=>(b[1].w+b[1].l)-(a[1].w+a[1].l)).map(([k,v])=>{const n=v.w+v.l,rate=n?v.w/n*100:0,brierText=v.brierN?' · Brier '+(v.brierSum/v.brierN).toFixed(3):'';return '<div class="ops-bar-row"><div><strong>'+esc(markets.find(m=>m[0]===k)?.[1]||k)+'</strong><small>'+v.w+' wins · '+v.l+' losses · '+v.p+' pending/void'+brierText+'</small></div><div class="ops-bar"><i style="width:'+rate+'%"></i></div><b>'+ (n?rate.toFixed(1)+'%':'—')+'</b></div>';}).join('')||'No prediction history yet.';
    const leagueMap={};rows.forEach(r=>{const k=r.league||'Unspecified';(leagueMap[k]??={w:0,l:0}).w+=r.result_status==='won'?1:0;if(r.result_status==='lost')leagueMap[k].l++;});
    $('leagueAnalytics').innerHTML=Object.entries(leagueMap).sort((a,b)=>(b[1].w+b[1].l)-(a[1].w+a[1].l)).slice(0,12).map(([k,v])=>'<div class="ops-list-row"><span>'+esc(k)+'</span><b>'+(v.w+v.l?(v.w/(v.w+v.l)*100).toFixed(1)+'%':'Not enough settled data')+'</b></div>').join('')||'No league data.';
    const settled=rows.filter(r=>['won','lost'].includes(r.result_status));
    const bins=[['0–49%',0,49],['50–59%',50,59],['60–69%',60,69],['70–79%',70,79],['80–89%',80,89],['90–100%',90,100]];
    $('confidenceAnalytics').innerHTML=bins.map(([label,min,max])=>{const group=settled.filter(r=>Number(r.confidence)>=min&&Number(r.confidence)<=max),w=group.filter(r=>r.result_status==='won').length;return '<div class="ops-list-row"><span>'+label+' · '+group.length+' settled</span><b>'+(group.length?(w/group.length*100).toFixed(1)+'%':'—')+'</b></div>';}).join('');
    const reliabilityBins=Array.from({length:10},(_,i)=>({low:i/10,high:(i+1)/10,rows:[]}));
    calibrated.forEach(r=>{const bin=Math.min(9,Math.floor(Number(r.probability)*10));reliabilityBins[bin].rows.push(r);});
    $('probabilityCalibration').innerHTML=reliabilityBins.filter(bin=>bin.rows.length).map(bin=>{const predicted=bin.rows.reduce((sum,r)=>sum+Number(r.probability),0)/bin.rows.length,observed=bin.rows.filter(r=>r.result_status==='won').length/bin.rows.length,gap=(observed-predicted)*100;return '<div class="ops-list-row"><span>'+(Math.round(bin.low*100))+'–'+(Math.round(bin.high*100))+'% · n='+bin.rows.length+' · predicted '+(predicted*100).toFixed(1)+'%</span><b>Observed '+(observed*100).toFixed(1)+'% · '+(gap>=0?'+':'')+gap.toFixed(1)+'pp</b></div>';}).join('')||'No settled picks with valid stored probabilities yet.';
    $('analyticsStatus').textContent='Calculated from '+rows.length.toLocaleString('en-KE')+' past-kickoff picks, matching the public archive. Hit rate = wins ÷ (wins + losses); Brier score and probability reliability use '+calibrated.length.toLocaleString('en-KE')+' settled picks with valid model probabilities. Void and pending excluded.';
  }
  window.refreshAdminPerformance=loadAnalytics;
  async function loadFixtureIntel(){
    const date=$('intelDate').value||today(),q=($('intelSearch').value||'').toLowerCase();
    $('fixtureIntelRows').innerHTML='<tr><td colspan="6">Loading fixtures…</td></tr>';
    const [{data:fixtures,error:fErr},{data:picks,error:pErr}]=await Promise.all([
      supabaseClient.from('fixtures').select('fixture_id,fixture_date,kickoff,league,country,home_team,away_team,status,home_score,away_score').eq('fixture_date',date).order('kickoff').limit(1000),
      supabaseClient.from('daily_prediction_picks').select('fixture_slug,home_team,away_team,market_key').eq('prediction_date',date).limit(1000)
    ]);
    if(fErr||pErr){$('fixtureIntelRows').innerHTML='<tr><td colspan="6">'+esc((fErr||pErr).message)+'</td></tr>';return;}
    state.fixtures=fixtures||[];
    const counts={};(picks||[]).forEach(p=>{const k=(p.home_team+'|'+p.away_team).toLowerCase();counts[k]=(counts[k]||0)+1;});
    const dup=state.fixtures.filter(f=>state.fixtures.filter(x=>x.home_team===f.home_team&&x.away_team===f.away_team&&x.league===f.league).length>1).length;
    const missing=state.fixtures.filter(f=>!f.kickoff).length,without=state.fixtures.filter(f=>!counts[(f.home_team+'|'+f.away_team).toLowerCase()]).length;
    $('intelFixtureCount').textContent=state.fixtures.length;$('intelNoPick').textContent=without;$('intelMissingTime').textContent=missing;$('intelDuplicates').textContent=dup;
    const rows=state.fixtures.filter(f=>!q||[f.home_team,f.away_team,f.league,f.country].join(' ').toLowerCase().includes(q));
    $('fixtureIntelRows').innerHTML=rows.map(f=>'<tr><td>'+esc(f.fixture_id)+'</td><td><strong>'+esc(f.home_team)+' vs '+esc(f.away_team)+'</strong><small class="ops-muted">'+esc(f.country||'')+' · '+esc(f.league||'')+'</small></td><td>'+esc(dt(f.kickoff))+'</td><td>'+esc(f.status||'—')+'</td><td>'+((f.home_score??'—')+' : '+(f.away_score??'—'))+'</td><td>'+(counts[(f.home_team+'|'+f.away_team).toLowerCase()]||0)+'</td></tr>').join('')||'<tr><td colspan="6">No matching fixtures.</td></tr>';
  }
  async function loadAudit(){
    const {data,error}=await supabaseClient.from('admin_audit_log').select('id,actor_id,table_name,record_id,action,old_data,new_data,created_at').order('created_at',{ascending:false}).limit(100);
    if(error){$('auditRows').innerHTML='<tr><td colspan="5">Audit log unavailable: '+esc(error.message)+'</td></tr>';return;}
    $('auditRows').innerHTML=(data||[]).map(r=>{const changed=r.action==='UPDATE'?Object.keys(r.new_data||{}).filter(k=>JSON.stringify(r.new_data?.[k])!==JSON.stringify(r.old_data?.[k])&&k!=='updated_at').slice(0,5).join(', '):r.action==='INSERT'?'Record created':'Record deleted';return '<tr><td>'+esc(dt(r.created_at))+'</td><td>'+esc(r.table_name)+'</td><td>'+esc(r.action)+'</td><td>'+esc(r.record_id||'—')+'</td><td>'+esc(changed)+'</td></tr>';}).join('')||'<tr><td colspan="5">No recorded admin changes yet.</td></tr>';
  }
  async function loadSiteContent(){
    const [{data,error},{data:announcement,error:announcementError}]=await Promise.all([
      supabaseClient.from('site_content').select('content,is_published').eq('content_key','subscribe_page').maybeSingle(),
      supabaseClient.from('site_content').select('content,is_published').eq('content_key','announcement').maybeSingle()
    ]);
    if(error){msg('siteContentMsg','Page content table unavailable: '+error.message);return;}
    const c=data?.content||{};
    const notice=announcement?.content||{};
    $('announcementTitle').value=notice.title||'';$('announcementBody').value=notice.body||'';
    $('announcementUrl').value=notice.url||'';$('announcementButton').value=notice.button||'';
    $('announcementEnabled').checked=!!announcement?.is_published&&!!notice.enabled;
    if(announcementError)msg('announcementMsg','Could not load announcement: '+announcementError.message);
    ['hero_kicker','hero_title','hero_body','cta_label','cta_url','bankers_label','bankers_value','slip_label','slip_value','archive_label','contact_email'].forEach(k=>{if($(k))$(k).value=c[k]||'';});
    $('siteContentPublished').checked=!!data?.is_published;
    msg('siteContentMsg',data?'Loaded saved subscription page content.':'No saved content yet. Current hardcoded public copy remains active.',true);
  }
  async function saveSiteContent(){
    const keys=['hero_kicker','hero_title','hero_body','cta_label','cta_url','bankers_label','bankers_value','slip_label','slip_value','archive_label','contact_email'];
    const content={};keys.forEach(k=>content[k]=$(k).value.trim());
    const {data:{user}}=await supabaseClient.auth.getUser();
    const {error}=await supabaseClient.from('site_content').upsert({content_key:'subscribe_page',content,is_published:$('siteContentPublished').checked,updated_at:new Date().toISOString(),updated_by:user?.id||null},{onConflict:'content_key'});
    msg('siteContentMsg',error?'Save failed: '+error.message:'Subscription page content saved.',!error);
  }
  async function saveAnnouncement(){
    const content={enabled:$('announcementEnabled').checked,title:$('announcementTitle').value.trim(),body:$('announcementBody').value.trim(),url:$('announcementUrl').value.trim(),button:$('announcementButton').value.trim()};
    const {data:{user}}=await supabaseClient.auth.getUser();
    const {error}=await supabaseClient.from('site_content').upsert({content_key:'announcement',content,is_published:content.enabled,updated_at:new Date().toISOString(),updated_by:user?.id||null},{onConflict:'content_key'});
    msg('announcementMsg',error?'Save failed: '+error.message:'Announcement saved. It will display across public pages when enabled.',!error);
  }
  function diagnosticLabel(reason){
    const labels={
      missing_league_code:'Missing provider league code',
      provider_request_failed:'Provider request failed',
      ambiguous_exact_match:'Multiple exact candidates — manual review',
      exact_slug_missing_score:'Exact fixture found, score missing',
      exact_team_match_missing_score:'Exact teams found, score missing',
      exact_slug_date_mismatch:'Exact fixture slug found on a different provider date',
      exact_teams_date_mismatch:'Exact teams found on a different provider date',
      exact_match_not_saved:'Exact provider match needs review',
      possible_team_name_variant:'Possible team-name variant — not auto-matched',
      no_provider_result_for_fixture_date:'No provider result for this fixture date'
    };
    return labels[reason]||'Awaiting verified result';
  }
  async function saveManualFixtureScore(button){
    const slug=button.dataset.slug;
    const homeEl=document.querySelector('[data-home-score="'+CSS.escape(slug)+'"]');
    const awayEl=document.querySelector('[data-away-score="'+CSS.escape(slug)+'"]');
    const home=homeEl?.value===''?null:Number(homeEl?.value);
    const away=awayEl?.value===''?null:Number(awayEl?.value);
    if(home===null||away===null||!Number.isInteger(home)||!Number.isInteger(away)||home<0||away<0){
      $('settleManualMsg').textContent='Enter both final scores as non-negative whole numbers.';
      return;
    }
    if(!confirm('Verify final score '+home+'–'+away+' for '+button.dataset.fixture+'? This will allow the scheduled settlement job to grade linked picks and accumulators.'))return;
    button.disabled=true;button.textContent='Saving…';
    const sourceEl=document.querySelector('[data-result-source="'+CSS.escape(slug)+'"]');
    const sourceUrl=String(sourceEl?.value||'').trim();
    if(!/^https:\/\//i.test(sourceUrl)){
      $('settleManualMsg').textContent='Add the HTTPS URL of the result source you checked before saving.';
      return;
    }
    const verifiedAt=new Date().toISOString();
    const {error}=await supabaseClient.from('football_charts_matches').update({
      status:'finished',result_status:'finished',home_score:home,away_score:away,
      result_fetched_at:verifiedAt,updated_at:verifiedAt,
      result_payload:{source:'admin_manual_verification',verified_at:verifiedAt,verified_by:'authenticated_admin',verification_url:sourceUrl,verification_method:'admin_checked_external_source'}
    }).eq('slug',slug);
    if(error){
      $('settleManualMsg').textContent='Score save failed: '+error.message;
      button.disabled=false;button.textContent='Verify score';return;
    }
    $('settleManualMsg').textContent='Verified score saved. Linked picks and accumulators will be processed by the next scheduled settlement run (every 20 minutes).';
    await loadSettlementMonitor();
  }
  async function loadSettlementMonitor(){
    const ids=['settleOverduePicks','settleOverdueFixtures','settleScoredFixtures','settleMissingFixtures'];
    ids.forEach(id=>{if($(id))$(id).textContent='…';});
    $('settleMonitorRows').innerHTML='<div class="ops-muted">Checking overdue picks, fixture diagnostics and verified scores…</div>';
    try{
      const now=new Date().toISOString();
      const [{data:picks,error:picksError},{data:vipAccumulators,error:vipError}]=await Promise.all([
        supabaseClient.from('daily_prediction_picks')
          .select('id,fixture_slug,kickoff_at,home_team,away_team,result_status')
          .eq('result_status','pending').lt('kickoff_at',now).limit(2000),
        supabaseClient.from('daily_accumulators')
          .select('id,prediction_date,product_key,selections,result_status')
          .eq('audience','vip').eq('publication_status','published')
          .eq('result_status','pending').in('product_key',['vip_doubles','vip_rollover']).limit(1000)
      ]);
      if(picksError)throw picksError;
      if(vipError)throw vipError;
      const overdue=picks||[];
      const vipLegs=(vipAccumulators||[]).flatMap(a=>(Array.isArray(a.selections)?a.selections:[])
        .filter(leg=>leg.fixture_slug&&leg.kickoff_at&&Date.parse(leg.kickoff_at)<Date.now()
          &&!['won','lost','void'].includes(String(leg.result_status||'').toLowerCase()))
        .map(leg=>({...leg,_ticket_id:a.id,_product_key:a.product_key,_prediction_date:a.prediction_date})));
      const slugs=[...new Set([...overdue.map(p=>p.fixture_slug),...vipLegs.map(p=>p.fixture_slug)].filter(Boolean))];
      let fixtures=[],diagnostics=[];
      if(slugs.length){
        const [fixtureResult,diagnosticResult]=await Promise.all([
          supabaseClient.from('football_charts_matches').select('slug,league_code,match_date,home_team,away_team,status,result_status,home_score,away_score,result_fetched_at').in('slug',slugs).limit(2000),
          supabaseClient.from('football_charts_result_diagnostics').select('fixture_slug,reason,provider_candidates,checked_at').in('fixture_slug',slugs).limit(2000)
        ]);
        if(fixtureResult.error)throw fixtureResult.error;
        if(diagnosticResult.error)throw diagnosticResult.error;
        fixtures=fixtureResult.data||[];diagnostics=diagnosticResult.data||[];
      }
      const bySlug=new Map(fixtures.map(f=>[f.slug,f])),diagBySlug=new Map(diagnostics.map(d=>[d.fixture_slug,d]));
      const scored=fixtures.filter(f=>f.result_status==='finished'&&Number.isInteger(f.home_score)&&Number.isInteger(f.away_score));
      const missing=overdue.filter(p=>!p.fixture_slug||!bySlug.has(p.fixture_slug)).length
        +vipLegs.filter(p=>!bySlug.has(p.fixture_slug)).length;
      const waiting=fixtures.filter(f=>f.result_status!=='finished'||f.home_score===null||f.away_score===null);
      $('settleOverduePicks').textContent=String(overdue.length);
      $('settleOverdueFixtures').textContent=String(slugs.length);
      const vipLegCount=vipLegs.length;
      $('settleScoredFixtures').textContent=String(scored.length);
      $('settleMissingFixtures').textContent=String(missing);
      const oldest=overdue.map(p=>p.kickoff_at).filter(Boolean).sort()[0];
      const latest=fixtures.map(f=>f.result_fetched_at).filter(Boolean).sort().slice(-1)[0];
      const lines=[
        ['Overdue picks with imported scores',overdue.filter(p=>p.fixture_slug&&scored.some(f=>f.slug===p.fixture_slug)).length+' of '+overdue.length+' picks currently have a saved final score.',overdue.length===0||overdue.every(p=>p.fixture_slug&&scored.some(f=>f.slug===p.fixture_slug))],
        ['Overdue fixtures still awaiting results',waiting.length+' fixtures have no verified final score.',waiting.length===0],
        ['Fixture links',missing===0?'Every overdue pick links to a Football Charts fixture.':missing+' overdue picks have no matching cached fixture.',missing===0]
      ];
      $('settleMonitorRows').innerHTML=lines.map(x=>'<div class="ops-check"><b class="'+(x[2]?'good':'bad')+'">'+(x[2]?'✓':'!')+'</b><div><strong>'+esc(x[0])+'</strong><small>'+esc(x[1])+'</small></div><span class="ops-muted">'+(x[2]?'OK':'ACTION')+'</span></div>').join('');
      const scoredPending=fixtures.filter(f=>f.result_status==='finished'&&Number.isInteger(f.home_score)&&Number.isInteger(f.away_score)
        &&(overdue.some(p=>p.fixture_slug===f.slug)||vipLegs.some(p=>p.fixture_slug===f.slug)));
      const reviewFixtures=[...waiting,...scoredPending];
      const cards=reviewFixtures.map(f=>{
        const scoreReady=f.result_status==='finished'&&Number.isInteger(f.home_score)&&Number.isInteger(f.away_score);
        const diag=diagBySlug.get(f.slug),linked=overdue.filter(p=>p.fixture_slug===f.slug).length;
        const vipLinked=vipLegs.filter(p=>p.fixture_slug===f.slug).length;
        const searchUrl='https://www.google.com/search?q='+encodeURIComponent('"'+f.home_team+'" "'+f.away_team+'" '+f.match_date+' final score');
        const candidates=Array.isArray(diag?.provider_candidates)?diag.provider_candidates:[];
        const summary=candidates.find(x=>x.diagnostic_summary);
        const providerCandidates=candidates.filter(x=>!x.diagnostic_summary);
        const candidateText=providerCandidates.length?providerCandidates.map(x=>(x.home||'?')+' vs '+(x.away||'?')+' · '+(x.date||'date unknown')+(x.same_date?' · date match':' · date mismatch')+' · '+(x.score?x.score.join('–'):'no score')+(x.exact_teams?' · exact teams':'')+(x.exact_slug?' · exact slug':'')).join(' | '):'No matching provider fixture rows were recorded.';
        const diagnosticStats=summary?'Provider rows: '+summary.provider_result_count+' · same date: '+summary.same_date_result_count+' · exact slug: '+summary.exact_slug_count+' · exact teams: '+summary.exact_teams_count+' · partial team candidates: '+summary.partial_team_count:'';
        const reviewStatus=scoreReady?'Final score saved · settlement still pending':diagnosticLabel(diag?.reason);
        const scoreBlock=scoreReady?'<div class="blog-help"><strong>Saved final score: '+Number(f.home_score)+'–'+Number(f.away_score)+'</strong><br>Do not enter another score. The result is already imported; linked picks still need settlement.</div>':'<div class="blog-help"><a href="'+searchUrl+'" target="_blank" rel="noopener noreferrer">Research this fixture result ↗</a> · Confirm exact teams, competition and match date before entering a score.</div><div class="settle-score-entry"><label>Home <input type="number" min="0" step="1" inputmode="numeric" data-home-score="'+esc(f.slug)+'" placeholder="0"></label><label>Away <input type="number" min="0" step="1" inputmode="numeric" data-away-score="'+esc(f.slug)+'" placeholder="0"></label></div><label class="blog-help">Verified result source URL <input type="url" inputmode="url" data-result-source="'+esc(f.slug)+'" placeholder="https://…"></label><div class="settle-score-entry"><button type="button" class="today-btn" data-manual-score data-slug="'+esc(f.slug)+'" data-fixture="'+esc(f.home_team+' vs '+f.away_team)+'">Save verified score</button></div>';
        return '<div class="settle-fixture-card"><div class="settle-fixture-head"><div><strong>'+esc(f.home_team)+' vs '+esc(f.away_team)+'</strong><small>'+esc(f.match_date||'Date unavailable')+' · '+esc(f.league_code||'No league code')+' · '+linked+' standard picks · '+vipLinked+' VIP legs</small></div><span class="match-status">'+esc(reviewStatus)+'</span></div><div class="blog-help">'+esc(diagnosticStats)+'<br>'+esc(candidateText)+'<br>Checked: '+(diag?.checked_at?esc(dt(diag.checked_at)):'No diagnostic run recorded yet')+'</div>'+scoreBlock+'</div>';
      }).join('');
      $('settleFixtureDiagnostics').innerHTML=cards||'<div class="ops-muted">No overdue fixtures currently need result review or settlement follow-up.</div>';
      $('settleFixtureDiagnostics').querySelectorAll('[data-manual-score]').forEach(button=>button.addEventListener('click',()=>saveManualFixtureScore(button)));
      $('settleMonitorStatus').textContent='Checked '+new Date().toLocaleString('en-KE',{timeZone:TZ})+' EAT · '+vipLegCount+' overdue published VIP legs included · oldest overdue kickoff: '+(oldest?dt(oldest):'none')+' · latest saved result: '+(latest?dt(latest):'none')+'. Manual scores require a saved HTTPS source URL. Partial team-name matches are clues only and never auto-settle.';
    }catch(error){
      ids.forEach(id=>{if($(id))$(id).textContent='—';});
      $('settleMonitorRows').innerHTML='<div class="ops-check"><b class="bad">!</b><div><strong>Settlement monitor unavailable</strong><small>'+esc(error.message||error)+'</small></div></div>';
      $('settleMonitorStatus').textContent='Could not verify results pipeline state.';
    }
  }
  async function runOpsAlerts(){
    const checks=[];
    const date=today();
    const [fixtures,acc,vipAcc]=await Promise.all([
      supabaseClient.from('football_charts_matches').select('slug,kickoff_at,home_team,away_team').eq('match_date',date),
      supabaseClient.from('daily_accumulators').select('id,product_key,selections,publication_status').eq('prediction_date',date),
      supabaseClient.from('daily_accumulators').select('id,prediction_date,product_key,selections,result_status').eq('audience','vip').eq('publication_status','published').in('product_key',['vip_doubles','vip_rollover'])
    ]);
    let board=null,boardError=null;
    try{board=await fetchDailyPicksStatus();}catch(error){boardError=error;}
    if(fixtures.error||acc.error||vipAcc.error||boardError){
      $('opsAlerts').innerHTML='<div class="ops-check"><b class="bad">!</b><div><strong>Operational checks failed</strong><small>'+esc((fixtures.error||acc.error||vipAcc.error||boardError).message)+'</small></div></div>';
      return;
    }
    const ps=board.picks||[],fs=fixtures.data||[],as=acc.data||[],stats=board.stats||{};
    checks.push(['Public prediction board',ps.length>0,ps.length+' fresh picks shown; '+Number(stats.stored_snapshot_picks||0)+' stored; '+Number(stats.filtered_stale_snapshot_picks||0)+' withheld.']);
    checks.push(['Football Charts feed fresh',!board.feed?.stale,(board.feed?.age_hours==null?'Unknown':board.feed.age_hours+'h')+' old; maximum '+(board.feed?.max_age_hours||36)+'h.']);
    checks.push(['Model data within freshness limits',ps.length>0,Number(stats.selected||0)+' picks pass the model and underlying-data gates.']);
    checks.push(['Displayed picks have required fields',ps.every(p=>p.home_team&&p.away_team&&p.selection&&p.label),'Check teams, selections and labels.']);
    checks.push(['Displayed picks have kickoff times',ps.every(p=>p.kickoff_at),'Missing kickoff times need review.']);
    checks.push(['Football Charts fixture cache available',fs.length>0,fs.length+' cached fixtures for today.']);
    checks.push(['Free accumulator published',as.some(a=>['high_five','super_10'].includes(a.product_key)&&a.publication_status==='published'),'Odds Five / Odds Ten publication check.']);
    const vipRows=vipAcc.data||[];
    const vipSlugs=[...new Set(vipRows.flatMap(a=>(Array.isArray(a.selections)?a.selections:[]).map(l=>l.fixture_slug).filter(Boolean)))];
    let vipMatches=[];
    if(vipSlugs.length){
      const vm=await supabaseClient.from('football_charts_matches').select('slug,status,result_status,home_score,away_score,home_team,away_team').in('slug',vipSlugs).limit(2000);
      if(vm.error)throw vm.error;
      vipMatches=vm.data||[];
    }
    const vipMatchMap=new Map(vipMatches.map(m=>[m.slug,m]));
    const vipPending=vipRows.filter(a=>a.result_status==='pending');
    const vipFinishedUnwritten=vipPending.reduce((n,a)=>n+(Array.isArray(a.selections)?a.selections:[]).filter(l=>{
      const m=vipMatchMap.get(l.fixture_slug);
      return m?.result_status==='finished'&&m.home_score!==null&&m.away_score!==null&&!['won','lost','void'].includes(String(l.result_status||'').toLowerCase());
    }).length,0);
    const vipTicketMismatch=vipPending.filter(a=>{
      const legs=Array.isArray(a.selections)?a.selections:[];
      return legs.length>0&&legs.every(l=>['won','lost','void'].includes(String(l.result_status||'').toLowerCase()));
    }).length;
    const vipMissingLinks=vipPending.reduce((n,a)=>n+(Array.isArray(a.selections)?a.selections:[]).filter(l=>!l.fixture_slug).length,0);
    const vipOverdueWithoutFinal=vipRows.reduce((n,a)=>n+(Array.isArray(a.selections)?a.selections:[]).filter(l=>{
      const kickoff=Date.parse(l.kickoff_at||'');
      if(!Number.isFinite(kickoff)||kickoff>=Date.now()||['won','lost','void'].includes(String(l.result_status||'').toLowerCase()))return false;
      const m=vipMatchMap.get(l.fixture_slug);
      return !m||m.result_status!=='finished'||m.home_score===null||m.away_score===null;
    }).length,0);
    const vipStaleOverdue=vipRows.reduce((n,a)=>n+(Array.isArray(a.selections)?a.selections:[]).filter(l=>{
      const kickoff=Date.parse(l.kickoff_at||'');
      return Number.isFinite(kickoff)&&kickoff<Date.now()&&!['won','lost','void'].includes(String(l.result_status||'').toLowerCase())&&vipMatchMap.get(l.fixture_slug)?.status==='stale';
    }).length,0);
    checks.push(['VIP overdue results backlog',vipOverdueWithoutFinal===0,vipOverdueWithoutFinal+' overdue VIP legs lack verified final scores; '+vipStaleOverdue+' are attached to stale fixtures.']);
    checks.push(['VIP finished-leg reconciliation',vipFinishedUnwritten===0,vipFinishedUnwritten+' finished VIP legs still lack a saved leg result; '+vipPending.length+' VIP tickets remain pending.']);
    checks.push(['VIP ticket-level settlement',vipTicketMismatch===0,vipTicketMismatch+' pending VIP tickets already have every leg marked won/lost/void.']);
    checks.push(['VIP fixture references',vipMissingLinks===0,vipMissingLinks+' pending VIP legs have no fixture slug.']);
    let vipOutcomeMismatches=0,vipScoreMismatches=0,vipIdentityMismatches=0,vipTicketMismatches=0,vipSettledWithoutFinal=0;
    for(const ticket of vipRows){
      const legs=Array.isArray(ticket.selections)?ticket.selections:[];
      const states=[];
      for(const leg of legs){
        const state=String(leg.result_status||'pending').toLowerCase();states.push(state);
        const match=vipMatchMap.get(leg.fixture_slug);
        if(!match)continue;
        const settled=['won','lost','void'].includes(state);
        if(settled&&match.result_status!=='finished')vipOutcomeMismatches++;
        if(settled&&state!=='void'&&(match.home_score===null||match.away_score===null))vipSettledWithoutFinal++;
        if(settled&&state!=='void'&&match.home_score!==null&&match.away_score!==null){
          if(Number(leg.final_home_score)!==Number(match.home_score)||Number(leg.final_away_score)!==Number(match.away_score))vipScoreMismatches++;
          const norm=v=>String(v||'').trim().toLowerCase();
          if(norm(leg.home_team)!==norm(match.home_team)||norm(leg.away_team)!==norm(match.away_team))vipIdentityMismatches++;
          let expected=null;
          const market=String(leg.market_key||leg.market||'').toLowerCase(),selection=String(leg.selection||'').toUpperCase();
          if(market==='straight-wins'||market==='1x2'){
            const actual=Number(match.home_score)>Number(match.away_score)?'HOME':Number(match.away_score)>Number(match.home_score)?'AWAY':'DRAW';
            if(['HOME','AWAY','DRAW'].includes(selection))expected=selection===actual?'won':'lost';
          }else if(market==='over-1.5'&&selection==='OVER_1_5')expected=Number(match.home_score)+Number(match.away_score)>1?'won':'lost';
          if(expected&&state!==expected)vipOutcomeMismatches++;
        }
      }
      const hasLoss=states.includes('lost'),unresolved=states.some(s=>!['won','lost','void'].includes(s));
      const expectedTicket=hasLoss?'lost':unresolved?'pending':states.length&&states.every(s=>s==='void')?'void':'won';
      if(ticket.result_status!==expectedTicket)vipTicketMismatches++;
    }
    checks.push(['VIP historical selection outcomes',vipOutcomeMismatches===0,vipOutcomeMismatches+' settled legs disagree with fixture result/status or recomputed market outcome.']);
    checks.push(['VIP historical score reconciliation',vipScoreMismatches===0,vipScoreMismatches+' settled legs have stored scores different from the fixture feed; '+vipSettledWithoutFinal+' settled legs lack a final fixture score.']);
    checks.push(['VIP fixture identity',vipIdentityMismatches===0,vipIdentityMismatches+' settled legs have team names inconsistent with their linked fixture.']);
    checks.push(['VIP ticket-level result reconciliation',vipTicketMismatches===0,vipTicketMismatches+' ticket statuses disagree with the outcomes of their selections.']);
    $('opsAlerts').innerHTML=checks.map(c=>'<div class="ops-check"><b class="'+(c[1]?'good':'bad')+'">'+(c[1]?'✓':'!')+'</b><div><strong>'+esc(c[0])+'</strong><small>'+esc(c[2])+'</small></div><span class="ops-muted">'+(c[1]?'OK':'ACTION')+'</span></div>').join('');
    $('opsAlertStatus').textContent='Checks run at '+new Date().toLocaleTimeString('en-KE',{timeZone:TZ})+' EAT. These checks are on-demand; cron schedules separately handle publishing and settlement. Telegram delivery must be confirmed from the publisher response, not cron status alone.';
  }
  function bind(){
    $('opsFrom').value='2020-01-01';$('opsTo').value=today();$('intelDate').value=today();
    ['opsFrom','opsTo','opsMarket','opsStatus'].forEach(id=>$(id).addEventListener('change',loadResults));
    $('resultsRefresh').addEventListener('click',loadResults);$('resultSaveBtn').addEventListener('click',saveResult);$('bulkSettleBtn').addEventListener('click',bulkSettle);
    $('opsMarket').addEventListener('change',renderResults);$('opsStatus').addEventListener('change',renderResults);
    $('resultsSelectAll').addEventListener('change',e=>{document.querySelectorAll('[data-result-check]').forEach(el=>{el.checked=e.target.checked;el.dispatchEvent(new Event('change'));});});
    $('publishCheckBtn').addEventListener('click',runPublishingCheck);
    $('analyticsRefresh').addEventListener('click',loadAnalytics);
    $('intelRefresh').addEventListener('click',loadFixtureIntel);$('intelSearch').addEventListener('input',()=>{if(state.fixtures.length)loadFixtureIntel();});
    $('auditRefresh').addEventListener('click',loadAudit);
    $('siteContentLoad').addEventListener('click',loadSiteContent);$('siteContentSave').addEventListener('click',saveSiteContent);
    $('announcementSave').addEventListener('click',saveAnnouncement);
    $('opsAlertsRefresh').addEventListener('click',runOpsAlerts);$('resultsMonitorRefresh').addEventListener('click',loadSettlementMonitor);$('modelFreshnessRefresh').addEventListener('click',loadModelFreshnessMonitor);$('telegramDeliveryRefresh').addEventListener('click',loadTelegramDeliveryMonitor);
  }
  window.loadAdminOperations=async()=>{bind();await Promise.all([loadResults(),runPublishingCheck(),loadAnalytics(),loadFixtureIntel(),loadAudit(),loadSiteContent(),runOpsAlerts(),loadSettlementMonitor(),loadModelFreshnessMonitor(),loadTelegramDeliveryMonitor()]);};
})();