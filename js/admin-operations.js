(() => {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const TZ='Africa/Nairobi';
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const state={results:[],fixtures:[],analytics:[],selected:new Set()};
  const markets=[['straight-wins','Straight Wins'],['over-1.5','Over 1.5'],['under-1.5','Under 1.5'],['btts','BTTS'],['over-2.5','Over 2.5'],['under-2.5','Under 2.5'],['over-3.5','Over 3.5'],['under-3.5','Under 3.5']];
  const msg=(id,text,ok=false)=>{if($(id)){$(id).textContent=text;$(id).className='status-msg '+(ok?'ok':'err');}};
  const dt=v=>v?new Date(v).toLocaleString('en-KE',{timeZone:TZ,dateStyle:'medium',timeStyle:'short'}):'Kickoff TBC';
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
    msg('resultEditMsg','Result saved and archive updated.',true);$('resultEditor').hidden=true;await loadResults();
  }
  async function bulkSettle(){
    const ids=[...state.selected];if(!ids.length){msg('bulkResultMsg','Select at least one pick first.');return;}
    const status=$('bulkResultStatus').value;if((status==='won'||status==='lost')&&ids.some(id=>{const row=state.results.find(r=>r.id===id);return row?.final_home_score===null||row?.final_home_score===undefined||row?.final_away_score===null||row?.final_away_score===undefined;})){msg('bulkResultMsg','Bulk Won/Lost requires final scores on every selected pick. Set scores individually first, or bulk-set Void.');return;}if(!confirm('Set '+ids.length+' selected predictions to '+status.toUpperCase()+'?'))return;
    const {error}=await supabaseClient.from('daily_prediction_picks').update({result_status:status,settled_at:status==='pending'?null:new Date().toISOString()}).in('id',ids);
    if(error){msg('bulkResultMsg','Bulk update failed: '+error.message);return;}
    msg('bulkResultMsg',ids.length+' picks updated. Add scores individually where applicable.',true);await loadResults();
  }
  async function runPublishingCheck(){
    $('publishChecks').innerHTML='<div class="ops-muted">Checking public board…</div>';
    try{
      const response=await fetch(SUPABASE_URL+'/functions/v1/daily-picks',{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:'{}'});
      const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||'Daily board endpoint failed.');
      const picks=(data.groups||[]).flatMap(g=>g.picks||[]),seen=new Set(),duplicates=[];
      picks.forEach(p=>{const k=[p.kickoff_at,p.home_team,p.away_team,p.market_key].join('|').toLowerCase();if(seen.has(k))duplicates.push(p.home_team+' vs '+p.away_team);seen.add(k);});
      const checks=[
        ['Public feed responds',true,'Daily-picks service returned a valid board.'],
        ['Board contains selections',picks.length>0,picks.length+' picks returned.'],
        ['No duplicate fixture-market rows',duplicates.length===0,duplicates.length?duplicates.join(', '):'No duplicates detected.'],
        ['Required pick fields complete',picks.every(p=>p.home_team&&p.away_team&&p.selection&&p.label),'Teams, selection and label checked.'],
        ['Confidence values valid',picks.every(p=>p.confidence!==null&&p.confidence!==undefined&&Number.isFinite(Number(p.confidence))&&Number(p.confidence)>=0&&Number(p.confidence)<=100),'All confidence values must be 0–100.'],
        ['Kickoff timestamps present',picks.every(p=>!!p.kickoff_at),'Missing kickoff timestamps should be corrected.']
      ];
      $('publishChecks').innerHTML=checks.map(c=>'<div class="ops-check"><b class="'+(c[1]?'good':'bad')+'">'+(c[1]?'✓':'!')+'</b><div><strong>'+esc(c[0])+'</strong><small>'+esc(c[2])+'</small></div><span class="ops-muted">'+(c[1]?'PASS':'REVIEW')+'</span></div>').join('');
      $('publishSummary').textContent=checks.every(c=>c[1])?'All checks passed. This is a validation preview; it does not publish or modify records.':'Review failed checks before treating the board as ready.';
    }catch(e){$('publishChecks').innerHTML='<div class="ops-check"><b class="bad">!</b><div><strong>Board validation failed</strong><small>'+esc(e.message||e)+'</small></div></div>';$('publishSummary').textContent='Unable to validate public board.';}
  }
  async function loadAnalytics(){
    $('analyticsStatus').textContent='Loading performance ledger…';
    const {data,error}=await supabaseClient.from('daily_prediction_picks').select('prediction_date,league,market_key,confidence,result_status').limit(5000);
    if(error){$('analyticsStatus').textContent='Analytics unavailable: '+error.message;return;}
    const rows=data||[],settled=rows.filter(r=>['won','lost'].includes(r.result_status)),wins=settled.filter(r=>r.result_status==='won').length;
    $('anaPicks').textContent=rows.length;$('anaSettled').textContent=settled.length;$('anaHitRate').textContent=settled.length?(wins/settled.length*100).toFixed(1)+'%':'—';
    const marketsMap={};rows.forEach(r=>{const k=r.market_key||'unknown';(marketsMap[k]??={total:0,w:0,l:0,p:0}).total++;if(r.result_status==='won')marketsMap[k].w++;else if(r.result_status==='lost')marketsMap[k].l++;else marketsMap[k].p++;});
    $('marketAnalytics').innerHTML=Object.entries(marketsMap).sort((a,b)=>(b[1].w+b[1].l)-(a[1].w+a[1].l)).map(([k,v])=>{const n=v.w+v.l,rate=n?v.w/n*100:0;return '<div class="ops-bar-row"><div><strong>'+esc(markets.find(m=>m[0]===k)?.[1]||k)+'</strong><small>'+v.w+' wins · '+v.l+' losses · '+v.p+' pending/void</small></div><div class="ops-bar"><i style="width:'+rate+'%"></i></div><b>'+ (n?rate.toFixed(1)+'%':'—')+'</b></div>';}).join('')||'No prediction history yet.';
    const leagueMap={};rows.forEach(r=>{const k=r.league||'Unspecified';(leagueMap[k]??={w:0,l:0}).w+=r.result_status==='won'?1:0;if(r.result_status==='lost')leagueMap[k].l++;});
    $('leagueAnalytics').innerHTML=Object.entries(leagueMap).sort((a,b)=>(b[1].w+b[1].l)-(a[1].w+a[1].l)).slice(0,12).map(([k,v])=>'<div class="ops-list-row"><span>'+esc(k)+'</span><b>'+(v.w+v.l?(v.w/(v.w+v.l)*100).toFixed(1)+'%':'Not enough settled data')+'</b></div>').join('')||'No league data.';
    const bins=[['0–49%',0,49],['50–59%',50,59],['60–69%',60,69],['70–79%',70,79],['80–89%',80,89],['90–100%',90,100]];
    $('confidenceAnalytics').innerHTML=bins.map(([label,min,max])=>{const group=settled.filter(r=>Number(r.confidence)>=min&&Number(r.confidence)<=max),w=group.filter(r=>r.result_status==='won').length;return '<div class="ops-list-row"><span>'+label+' · '+group.length+' settled</span><b>'+(group.length?(w/group.length*100).toFixed(1)+'% hit rate':'—')+'</b></div>';}).join('');
    $('analyticsStatus').textContent='Calculated from '+rows.length+' saved public prediction rows. Hit rate excludes void and pending picks.';
  }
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
  async function runOpsAlerts(){
    const checks=[];
    const date=today();
    const [picks,fixtures,acc]=await Promise.all([
      supabaseClient.from('daily_prediction_picks').select('id,home_team,away_team,selection,label,confidence,kickoff_at').eq('prediction_date',date),
      supabaseClient.from('fixtures').select('fixture_id,kickoff,home_team,away_team').eq('fixture_date',date),
      supabaseClient.from('daily_accumulators').select('id,product_key,selections,publication_status').eq('prediction_date',date)
    ]);
    if(picks.error||fixtures.error||acc.error){$('opsAlerts').innerHTML='<div class="ops-check"><b class="bad">!</b><div><strong>Operational checks failed</strong><small>'+esc((picks.error||fixtures.error||acc.error).message)+'</small></div></div>';return;}
    const ps=picks.data||[],fs=fixtures.data||[],as=acc.data||[];
    checks.push(['Public prediction board',ps.length>0,ps.length+' picks saved for today.']);
    checks.push(['All picks have required fields',ps.every(p=>p.home_team&&p.away_team&&p.selection&&p.label), 'Check teams, selections and labels.']);
    checks.push(['All picks have kickoff times',ps.every(p=>p.kickoff_at),'Missing kickoff times need review.']);
    checks.push(['Fixture cache available',fs.length>0,fs.length+' cached fixtures for today.']);
    checks.push(['Free accumulator published',as.some(a=>['high_five','super_10'].includes(a.product_key)&&a.publication_status==='published'), 'Odds Five / Odds Ten publication check.']);
    $('opsAlerts').innerHTML=checks.map(c=>'<div class="ops-check"><b class="'+(c[1]?'good':'bad')+'">'+(c[1]?'✓':'!')+'</b><div><strong>'+esc(c[0])+'</strong><small>'+esc(c[2])+'</small></div><span class="ops-muted">'+(c[1]?'OK':'ACTION')+'</span></div>').join('');
    $('opsAlertStatus').textContent='Checks run at '+new Date().toLocaleTimeString('en-KE',{timeZone:TZ})+' EAT. This runs when you request it; no background scheduler or push channel is configured.';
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
    $('opsAlertsRefresh').addEventListener('click',runOpsAlerts);
  }
  window.loadAdminOperations=async()=>{bind();await Promise.all([loadResults(),runPublishingCheck(),loadAnalytics(),loadFixtureIntel(),loadAudit(),loadSiteContent(),runOpsAlerts()]);};
})();