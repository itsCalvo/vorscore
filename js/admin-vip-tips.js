(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const TZ='Africa/Nairobi';
  const NO_PICKS="Today our experts couldn't find better rollover teams. We try again tomorrow.";
  const state={date:null,matches:[],double:[],rollover:[],doubleRule:'',rolloverRule:'',saved:{},dirty:{vip_doubles:false,vip_rollover:false},feedAge:null};
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const obj=v=>{if(v&&typeof v==='object'&&!Array.isArray(v))return v;if(typeof v==='string'){try{const x=JSON.parse(v);return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}catch(_){}}return {};};
  const ageHours=v=>{const n=Date.parse(v||'');return Number.isFinite(n)?Math.max(0,(Date.now()-n)/3600000):null;};
  const ageDays=(v,date)=>{const n=Date.parse(String(v||'')+'T00:00:00Z'),d=Date.parse(date+'T00:00:00Z');return Number.isFinite(n)?Math.floor((d-n)/86400000):null;};
  const probability=(m,k)=>{const n=Number(obj(m.calibrated)[k]??obj(m.raw)[k]);return Number.isFinite(n)&&n>=0&&n<=1?n:null;};
  function eligible(row,date,now){
    if(!['scheduled','upcoming'].includes(String(row.status||'').toLowerCase())||!row.kickoff_at||Date.parse(row.kickoff_at)<=now.getTime())return null;
    const name=String(row.selected_model||''),model=obj(obj(row.model_predictions)[name]);
    if(!name||!Object.keys(model).length||row.model_ready!==true||row.model_stale!==false)return null;
    if(obj(model.gates).probabilities!==true||obj(model.data_status).stale!==false)return null;
    const computed=row.model_computed_at||model.computed_at,computedAge=ageHours(computed);
    const through=row.model_data_through||model.data_through,dataAge=ageDays(through,date);
    if(computedAge===null||computedAge>168||dataAge===null||dataAge>7)return null;
    const home=probability(model,'home'),away=probability(model,'away'),draw=probability(model,'draw'),over=probability(model,'over_1.5');
    if([home,away,draw,over].some(x=>x===null))return null;
    return {fixture_id:row.slug,fixture_slug:row.slug,match_date:row.match_date,kickoff_at:row.kickoff_at,league:row.league_name||row.league_code||'Football',country:row.country||'',home_team:row.home_team,away_team:row.away_team,model:name,model_version:model.model||name,model_computed_at:computed,model_data_through:through,home_probability:home,away_probability:away,draw_probability:draw,over15_probability:over,is_home_top:home>away&&home>draw,home_confidence:Math.round(home*100),over15_confidence:Math.round(over*100)};
  }
  function legFrom(m,kind){
    const home=kind==='HOME',prob=home?m.home_probability:m.over15_probability,confidence=home?m.home_confidence:m.over15_confidence;
    return {fixture_id:m.fixture_id,fixture_slug:m.fixture_slug,match_date:m.match_date,kickoff_at:m.kickoff_at,league:m.league,country:m.country,home_team:m.home_team,away_team:m.away_team,market:home?'1X2':'GOALS',market_key:home?'straight-wins':'over-1.5',market_label:home?'1X2 · Home Win':'Over 1.5 Goals',selection:home?'HOME':'OVER_1_5',label:home?'Home win':'Over 1.5 goals',confidence,probability:prob,model:m.model,model_version:m.model_version,model_computed_at:m.model_computed_at,model_data_through:m.model_data_through,result_status:'pending'};
  }
  function rank(a,b,key){return b[key]-a[key]||String(a.kickoff_at).localeCompare(String(b.kickoff_at));}
  function buildDouble(matches){
    const homes=matches.filter(m=>m.is_home_top).sort((a,b)=>rank(a,b,'home_probability')).slice(0,2);
    const overs=matches.slice().sort((a,b)=>rank(a,b,'over15_probability'));
    return {picks:homes.length===2&&overs.length?[...homes.map(m=>legFrom(m,'HOME')),legFrom(overs[0],'OVER_1_5')]:[],rule:'Top 2 HOME probabilities + top Over 1.5 probability'};
  }
  function buildRollover(matches){
    const ranked=matches.slice().sort((a,b)=>rank(a,b,'over15_probability'));
    const high=ranked.filter(m=>m.over15_confidence>=80),middle=ranked.filter(m=>m.over15_confidence>=70&&m.over15_confidence<80),lower=ranked.filter(m=>m.over15_confidence>=60&&m.over15_confidence<70);
    let chosen=[],rule='';
    if(high.length>=3){chosen=high.slice(0,3);rule='80%+ tier · top 3';}
    else if(high.length){chosen=high.slice(0,3);chosen=chosen.concat(middle.filter(m=>m.over15_confidence>=75).slice(0,3-chosen.length));rule='80%+ tier topped up only with 75%+ selections';}
    else if(middle.length){chosen=middle.slice(0,2);rule='Fallback · top 2 from 70%–79%';}
    else if(lower.length){chosen=lower.slice(0,1);rule='Last resort · top 1 from 60%–69%';}
    else rule=NO_PICKS;
    return {picks:chosen.map(m=>legFrom(m,'OVER_1_5')),rule};
  }
  function kickoff(v){return v?new Date(v).toLocaleString('en-KE',{timeZone:TZ,weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})+' EAT':'Kickoff TBC';}
  function setStatus(text,ok=false){$('vipBuilderStatus').textContent=text;$('vipBuilderStatus').style.color=ok?'var(--green)':'var(--text-dim)';}
  function fixtureOptions(selected){
    const found=state.matches.some(m=>m.fixture_slug===selected);
    let options=state.matches.map(m=>'<option value="'+esc(m.fixture_slug)+'" '+(m.fixture_slug===selected?'selected':'')+'>'+esc(m.home_team+' vs '+m.away_team+' · '+kickoff(m.kickoff_at))+'</option>').join('');
    const current=(state.double.concat(state.rollover)).find(x=>x.fixture_slug===selected);
    if(!found&&current)options='<option value="'+esc(selected)+'" selected>'+esc(current.home_team+' vs '+current.away_team+' · saved selection')+'</option>'+options;
    return options;
  }
  function renderProduct(product){
    const isDouble=product==='vip_doubles',legs=isDouble?state.double:state.rollover;
    const preview=$(isDouble?'vipDoublePreview':'vipRolloverPreview'),count=$(isDouble?'vipDoubleCount':'vipRolloverCount');
    count.textContent=legs.length+' pick'+(legs.length===1?'':'s');
    if(!legs.length){preview.innerHTML='<div class="admin-acc-empty">'+(isDouble?'No Double selections. Generate or add fixtures manually.':NO_PICKS)+'</div>';}
    else{
      preview.innerHTML='<div class="table-scroll"><table class="vip-edit-table"><thead><tr><th>Fixture</th><th>Market</th><th>Confidence</th><th></th></tr></thead><tbody>'+
        legs.map((p,i)=>'<tr><td><select data-vip-fixture="'+product+'" data-index="'+i+'" aria-label="Change fixture">'+fixtureOptions(p.fixture_slug)+'</select><small>'+esc(p.league||'Football')+' · '+esc(kickoff(p.kickoff_at))+'</small></td><td><select data-vip-market="'+product+'" data-index="'+i+'" aria-label="Change market">'+(isDouble?'<option value="HOME" '+(p.selection==='HOME'?'selected':'')+'>Home win</option><option value="OVER_1_5" '+(p.selection==='OVER_1_5'?'selected':'')+'>Over 1.5</option>':'<option value="OVER_1_5" selected>Over 1.5</option>')+'</select></td><td class="vip-conf">'+esc(p.confidence)+'%</td><td><button type="button" class="vip-remove" data-vip-remove="'+product+'" data-index="'+i+'">Remove</button></td></tr>').join('')+
        '</tbody></table></div>';
    }
    const dirty=state.dirty[product],saved=state.saved[product];
    const save=$(isDouble?'vipSaveDouble':'vipSaveRollover'),post=$(isDouble?'vipPublishDoubleBtn':'vipPublishRolloverBtn');
    save.disabled=!dirty||!valid(product,legs);save.textContent=saved?.publication_status==='published'?'Save edited picks':'Save draft';
    post.disabled=dirty||!saved||saved.result_status!=='pending';post.textContent=saved?.publication_status==='published'?'Post updated tips':'Post to VIP Telegram';
    $(isDouble?'vipDoubleRule':'vipRolloverRule').textContent=(isDouble?state.doubleRule:state.rolloverRule)|| (isDouble?'Exactly 3 selections · 2 HOME + 1 Over 1.5':'1–3 Over 1.5 selections');
  }
  function renderAll(){renderProduct('vip_doubles');renderProduct('vip_rollover');}
  function valid(product,legs){
    if(product==='vip_doubles')return legs.length===3&&legs.filter(x=>x.selection==='HOME'&&x.market_key==='straight-wins').length===2&&legs.filter(x=>x.selection==='OVER_1_5'&&x.market_key==='over-1.5').length===1;
    return legs.length>=1&&legs.length<=3&&legs.every(x=>x.selection==='OVER_1_5'&&x.market_key==='over-1.5');
  }
  async function loadFixtures(date){
    const now=new Date();
    const {data,error}=await supabaseClient.from('football_charts_matches').select('slug,match_date,kickoff_at,status,league_code,country,league_name,home_team,away_team,selected_model,model_predictions,model_computed_at,model_data_through,model_stale,model_ready').eq('match_date',date).gte('kickoff_at',now.toISOString()).in('status',['scheduled','upcoming']).order('kickoff_at',{ascending:true}).limit(1000);
    if(error)throw error;
    const {data:latest,error:feedError}=await supabaseClient.from('football_charts_matches').select('fetched_at').order('fetched_at',{ascending:false}).limit(1).maybeSingle();
    if(feedError)throw feedError;
    state.feedAge=ageHours(latest?.fetched_at);
    state.matches=(data||[]).map(r=>eligible(r,date,now)).filter(x=>x&&x.home_team&&x.away_team);
    const options='<option value="">Choose an eligible fixture</option>'+state.matches.map(m=>'<option value="'+esc(m.fixture_slug)+'">'+esc(m.home_team+' vs '+m.away_team+' · '+kickoff(m.kickoff_at))+'</option>').join('');
    $('vipManualDoubleFixture').innerHTML=options;$('vipManualRolloverFixture').innerHTML=options;
  }
  async function loadSavedRows(){
    const {data,error}=await supabaseClient.from('daily_accumulators').select('id,prediction_date,product_key,audience,title,selections,publication_status,result_status,notes,combined_odds,target_odds,published_at').eq('prediction_date',state.date).in('product_key',['vip_doubles','vip_rollover']);
    if(error)throw error;
    state.saved={};
    (data||[]).forEach(row=>{
      state.saved[row.product_key]=row;
      const picks=Array.isArray(row.selections)?row.selections:[];
      if(row.product_key==='vip_doubles'){state.double=picks;state.doubleRule='Saved record · '+String(row.publication_status).toUpperCase();}
      if(row.product_key==='vip_rollover'){state.rollover=picks;state.rolloverRule='Saved record · '+String(row.publication_status).toUpperCase();}
      state.dirty[row.product_key]=false;
    });
    renderAll();
  }
  function markDirty(product,rule){
    state.dirty[product]=true;
    if(rule){if(product==='vip_doubles')state.doubleRule=rule;else state.rolloverRule=rule;}
    renderProduct(product);
  }
  function addPick(product,slug,kind){
    const match=state.matches.find(m=>m.fixture_slug===slug);
    if(!match){setStatus('Choose a fixture that passed the current model-quality checks.');return;}
    const leg=legFrom(match,kind);
    const legs=product==='vip_doubles'?state.double:state.rollover;
    if(legs.some(x=>x.fixture_slug===slug&&x.selection===kind)){setStatus('That fixture and market are already in this product.');return;}
    if(legs.length>=(product==='vip_doubles'?3:3)){setStatus('This product has reached its selection limit. Remove a pick before adding another.');return;}
    legs.push(leg);markDirty(product,'Manually edited selection set');setStatus('Selection added. Save changes before posting.',true);
  }
  function handlePreviewChange(event){
    const fixture=event.target.closest('[data-vip-fixture]'),market=event.target.closest('[data-vip-market]'),remove=event.target.closest('[data-vip-remove]');
    if(!fixture&&!market&&!remove)return;
    const product=(fixture||market||remove).dataset.vipFixture||(fixture||market||remove).dataset.vipMarket||(fixture||market||remove).dataset.vipRemove;
    const legs=product==='vip_doubles'?state.double:state.rollover,index=Number((fixture||market||remove).dataset.index);
    if(remove){legs.splice(index,1);markDirty(product,'Selection manually edited');return;}
    const current=legs[index];if(!current)return;
    const slug=fixture?fixture.value:current.fixture_slug,kind=market?market.value:current.selection;
    if(legs.some((x,i)=>i!==index&&x.fixture_slug===slug&&x.selection===kind)){setStatus('That fixture and market already exists in this product.');renderProduct(product);return;}
    const match=state.matches.find(x=>x.fixture_slug===slug);
    if(!match){setStatus('That fixture is no longer eligible. Refresh the model feed.');return;}
    legs[index]=legFrom(match,kind);markDirty(product,'Selection manually edited');
  }
  async function generate(){
    const date=$('vipTipsDate').value||today(),button=$('vipGenerateBtn');
    button.disabled=true;button.textContent='Evaluating model fixtures…';
    try{
      if(date<today())throw new Error('Historical dates cannot be generated. Choose today or a future date.');
      state.date=date;state.double=[];state.rollover=[];state.dirty={vip_doubles:false,vip_rollover:false};
      await loadFixtures(date);
      await loadSavedRows();
      if(state.feedAge===null||state.feedAge>168)throw new Error('Football-Charts feed is stale or unavailable. Refresh the fixture/model feed before generating.');
      if(!state.matches.length)throw new Error('No upcoming fixtures passed the model freshness and quality checks. No selections were fabricated.');
      const d=buildDouble(state.matches),r=buildRollover(state.matches);
      state.double=d.picks;state.rollover=r.picks;state.doubleRule=d.rule;state.rolloverRule=r.rule;
      state.dirty={vip_doubles:true,vip_rollover:true};
      renderAll();
      setStatus('Generated from '+state.matches.length+' eligible fixtures · feed age '+state.feedAge.toFixed(1)+'h · '+date+' EAT. Review/edit, save, then post.',true);
    }catch(e){state.double=[];state.rollover=[];renderAll();setStatus(e.message||String(e));}
    finally{button.disabled=false;button.textContent='Generate from formula';}
  }
  async function saveProduct(product){
    const legs=product==='vip_doubles'?state.double:state.rollover,existing=state.saved[product];
    if(!valid(product,legs)){setStatus(product==='vip_doubles'?'VIP Double needs exactly two HOME wins and one Over 1.5 selection.':'Rollover needs 1–3 Over 1.5 selections.');return;}
    if(existing && existing.result_status!=='pending'){setStatus('Settled records cannot be edited.');return;}
    const title=product==='vip_doubles'?'VIP Double':'VIP Rollover';
    const payload={prediction_date:state.date,product_key:product,audience:'vip',title,selections:legs,combined_odds:null,target_odds:existing?.target_odds??2.00,publication_status:existing?.publication_status==='published'?'published':'draft',result_status:'pending',notes:'[ADMIN-EDITED] Reviewed and edited in VIP Tips Studio. Model confidence only; bookmaker odds are not attached.',published_at:existing?.published_at||null,settled_at:null};
    const button=$(product==='vip_doubles'?'vipSaveDouble':'vipSaveRollover');button.disabled=true;button.textContent='Saving…';
    try{
      const {error}=await supabaseClient.from('daily_accumulators').upsert(payload,{onConflict:'prediction_date,product_key'});
      if(error)throw error;
      state.dirty[product]=false;await loadSavedRows();setStatus(title+' saved. It is not sent to Telegram until you press Post.',true);
    }catch(e){setStatus('Save failed: '+(e.message||e));}
    finally{button.disabled=false;renderProduct(product);}
  }
  async function postProducts(products){
    if(products.some(p=>state.dirty[p])){setStatus('Save your edited selections before posting.');return;}
    if(products.some(p=>!state.saved[p])){setStatus('Save a draft for each selected product before posting.');return;}
    const buttonIds=products.map(p=>p==='vip_doubles'?'vipPublishDoubleBtn':'vipPublishRolloverBtn');
    const buttons=buttonIds.map(id=>$(id));const all=$('vipPublishAllBtn');
    [...buttons,all].forEach(b=>{if(b){b.disabled=true;b.dataset.oldText=b.textContent;b.textContent='Posting…';}});
    try{
      const {data:{session},error:sessionError}=await supabaseClient.auth.getSession();
      if(sessionError||!session?.access_token)throw new Error('Admin session expired. Sign in again.');
      const response=await fetch(SUPABASE_URL+'/functions/v1/vip-admin-publish',{method:'POST',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({date:state.date,products})});
      const data=await response.json().catch(()=>({}));
      const posted=(data?.results||[]).some(x=>x.status==='posted');
      if(posted)await loadSavedRows();
      if(!response.ok||!data?.ok)throw new Error((data?.results||[]).map(x=>x.status==='posted'?(x.product+': posted'):x.product+': '+x.error).join(' · ')||data?.error||'VIP Telegram posting failed.');
      setStatus(data.results.map(x=>(x.product==='vip_doubles'?'VIP Double':'VIP Rollover')+': '+x.status+' ('+x.selections+' picks)').join(' · '),true);
    }catch(e){setStatus(e.message||String(e));}
    finally{[...buttons,all].forEach(b=>{if(b){b.disabled=false;b.textContent=b.dataset.oldText||'Post to VIP Telegram';}});renderAll();}
  }
  async function loadAdminVipTips(){
    if(!$('vipTipsBuilder'))return;
    state.date=$('vipTipsDate').value||today();$('vipTipsDate').value=state.date;
    state.double=[];state.rollover=[];state.saved={};state.dirty={vip_doubles:false,vip_rollover:false};
    try{
      await loadFixtures(state.date);
      await loadSavedRows();
      const savedCount=Object.keys(state.saved).length;
      setStatus(savedCount?'Loaded '+savedCount+' saved VIP product record(s) for '+state.date+'. Edit, save and post when ready.':'No saved VIP tips for '+state.date+'. Generate from the formula or manually select fixtures.',true);
    }catch(e){setStatus('Could not load VIP workspace: '+(e.message||e));}
  }
  $('vipGenerateBtn').addEventListener('click',generate);
  $('vipSaveDouble').addEventListener('click',()=>saveProduct('vip_doubles'));
  $('vipSaveRollover').addEventListener('click',()=>saveProduct('vip_rollover'));
  $('vipPublishDoubleBtn').addEventListener('click',()=>postProducts(['vip_doubles']));
  $('vipPublishRolloverBtn').addEventListener('click',()=>postProducts(['vip_rollover']));
  $('vipPublishAllBtn').addEventListener('click',()=>{
    const products=['vip_doubles','vip_rollover'].filter(p=>state.saved[p]&&!state.dirty[p]);
    if(!products.length){setStatus('Save at least one VIP product before posting.');return;}
    if(!confirm('Post '+products.map(p=>p==='vip_doubles'?'VIP Double':'VIP Rollover').join(' and ')+' to the private VIP Telegram channel now?'))return;
    postProducts(products);
  });
  $('vipAddDoublePick').addEventListener('click',()=>{const slug=$('vipManualDoubleFixture').value,kind=$('vipManualDoubleMarket').value;if(!slug){setStatus('Choose a fixture first.');return;}addPick('vip_doubles',slug,kind);});
  $('vipAddRolloverPick').addEventListener('click',()=>{const slug=$('vipManualRolloverFixture').value;if(!slug){setStatus('Choose a fixture first.');return;}addPick('vip_rollover',slug,'OVER_1_5');});
  $('vipDoublePreview').addEventListener('change',handlePreviewChange);$('vipDoublePreview').addEventListener('click',handlePreviewChange);
  $('vipRolloverPreview').addEventListener('change',handlePreviewChange);$('vipRolloverPreview').addEventListener('click',handlePreviewChange);
  $('vipTipsDate').value=today();
  $('vipTipsDate').addEventListener('change',loadAdminVipTips);
  window.loadAdminVipTips=loadAdminVipTips;
})();