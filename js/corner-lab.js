(()=> {
const $=id=>document.getElementById(id);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let auditRows=[];
const norm=k=>String(k??"").toLowerCase().replace(/[^a-z0-9]/g,"");
const numeric=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
const walk=(obj,fn,path="",depth=0)=>{if(!obj||typeof obj!=="object"||depth>7)return;if(Array.isArray(obj)){obj.forEach((v,i)=>walk(v,fn,path+"["+i+"]",depth+1));return;}for(const [k,v] of Object.entries(obj)){fn(k,v,path);if(v&&typeof v==="object")walk(v,fn,path?path+"."+k:k,depth+1);}};
function findCornerStats(obj){
 let home=null,away=null,paths=[];
 walk(obj,(key,value,path)=>{
  const k=norm(key),p=norm(path);
  if(k.includes("corner")&&value&&typeof value==="object"&&!Array.isArray(value)){
   const hv=value.home??value.home_team??value.homeTeam??value.team1??value.local;
   const av=value.away??value.away_team??value.awayTeam??value.team2??value.visitor;
   if(numeric(hv)!==null&&home===null){home=numeric(hv);paths.push(path+".home = "+home);}
   if(numeric(av)!==null&&away===null){away=numeric(av);paths.push(path+".away = "+away);}
  }
  const n=numeric(value);if(n===null)return;
  if(k.includes("corner")){
   paths.push(path+" = "+n);
   if(/(home|hometeam|local|team1)/.test(p)&&home===null)home=n;
   if(/(away|awayteam|visitor|team2)/.test(p)&&away===null)away=n;
  }
  if((k==="home"||k==="hometeam"||k==="local"||k==="team1")&&/(corner|statistics|stats)/.test(p)&&home===null)home=n;
  if((k==="away"||k==="awayteam"||k==="visitor"||k==="team2")&&/(corner|statistics|stats)/.test(p)&&away===null)away=n;
 });
 // Handle common nested stats.home.corners / stats.away.corners shapes.
 const stats=obj?.stats||obj?.statistics||obj?.team_stats||obj?.teamStats||{};
 for(const [side,target] of [["home","home"],["away","away"]]){
  const sideObj=stats?.[side]||obj?.[side]||{};
  const val=sideObj?.corners??sideObj?.corner_kicks??sideObj?.cornerKicks;
  if(numeric(val)!==null){if(target==="home")home=numeric(val);else away=numeric(val);}
 }
 return {home,away,paths};
}
function findDeep(obj,keys){let found=null;walk(obj,(k,v)=>{if(found!==null)return;if(keys.includes(norm(k))&&v!==null&&typeof v!=="object")found=v;});return found;}
function getMatchUrl(row){
 let found=null;
 walk(row,(k,v)=>{if(found||typeof v!=="string")return;const s=v.trim();if(/^https?:\/\/[^\s]+\/football\/[^\s]+\/matches\/[^\s]+$/i.test(s))found=s.replace(/\/$/,"");});
 if(found)return found;
 const direct=findDeep(row,["match_url","matchUrl","url","href","permalink"]);
 if(typeof direct==="string"&&direct.includes("/matches/"))return direct.replace(/\/$/,"");
 return null;
}
function rowsFrom(payload){if(Array.isArray(payload))return payload;if(!payload||typeof payload!=="object")return[];for(const k of ["matches","results","fixtures","data","items"]){if(Array.isArray(payload[k]))return payload[k];}for(const v of Object.values(payload)){if(Array.isArray(v)&&v.length&&typeof v[0]==="object")return v;}return[];}
function matchName(row){const home=findDeep(row,["home_team","homeTeam","home","team_home"]);const away=findDeep(row,["away_team","awayTeam","away","team_away"]);return {home:typeof home==="string"?home:(home?.name||"Home"),away:typeof away==="string"?away:(away?.name||"Away")};}
function dateOf(row){return findDeep(row,["kickoff_utc","date","match_date","kickoff","start_time"])||"—";}
function scoreOf(row){const h=findDeep(row,["home_score","homeScore","goals_home"]);const a=findDeep(row,["away_score","awayScore","goals_away"]);return h!==null&&a!==null?h+"–"+a:"—";}
async function fetchJson(url){const res=await fetch(url,{headers:{Accept:"application/json"}});if(!res.ok)throw new Error("HTTP "+res.status+" for "+url);return res.json();}
async function pool(items,limit,worker){let next=0;const out=new Array(items.length);await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;try{out[i]=await worker(items[i],i);}catch(e){out[i]={error:String(e.message||e)};}}}));return out;}
function render(rows){const body=$("results");if(!rows.length){body.innerHTML='<tr><td colspan="7" class="lab-empty">No match records could be inspected. Check the competition slug, season and source response.</td></tr>';return;}
body.innerHTML=rows.map(r=>'<tr><td>'+esc(r.home)+' <small>vs '+esc(r.away)+'</small></td><td>'+esc(r.date)+'</td><td>'+esc(r.score)+'</td><td class="lab-num">'+(r.homeCorners===null?'—':r.homeCorners)+'</td><td class="lab-num">'+(r.awayCorners===null?'—':r.awayCorners)+'</td><td class="lab-num">'+(r.total===null?'—':r.total)+'</td><td class="'+(r.total===null?'lab-miss':'lab-good')+'">'+(r.error?'Fetch failed':r.total===null?'Corner data incomplete':'Corners found')+'</td></tr>').join("");}
function quality(lines){$("quality").innerHTML=lines.map(x=>'<div class="quality-item">'+x+'</div>').join("");}
function csv(){const headers=["home_team","away_team","date","score","home_corners","away_corners","total_corners","match_url","status"];const quote=v=>'"'+String(v??"").replace(/"/g,'""')+'"';return [headers.join(","),...auditRows.map(r=>[r.home,r.away,r.date,r.score,r.homeCorners,r.awayCorners,r.total,r.url,r.error?"fetch_failed":r.total===null?"missing":"found"].map(quote).join(","))].join("\n");}
$("download").addEventListener("click",()=>{if(!auditRows.length)return;const blob=new Blob([csv()],{type:"text/csv;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="vorscore-corner-audit-"+($("season").value.trim().replace(/[^a-z0-9-]/gi,"-")||"season")+".csv";a.click();URL.revokeObjectURL(a.href);});
$("run").addEventListener("click",async()=>{
 const button=$("run");button.disabled=true;$("download").disabled=true;$("status").className="lab-status";$("status").textContent="Fetching season results…";$("results").innerHTML='<tr><td colspan="7" class="lab-empty">Loading match records…</td></tr>';
 $("mLoaded").textContent=$("mFound").textContent=$("mCoverage").textContent=$("mMissing").textContent="—";auditRows=[];
 const slug=$("competition").value.trim().replace(/^\/+|\/+$/g,""),season=$("season").value.trim();
 const url=$("customUrl").value.trim()||"https://cornerflick.com/football/leagues/"+encodeURIComponent(slug)+"/results/season.json";
 try{
  const payload=await fetchJson(url);$("raw").textContent=JSON.stringify(payload,null,2).slice(0,18000);
  const matches=rowsFrom(payload);if(!matches.length)throw new Error("Season response loaded, but no match array was detected. Inspect the raw response below.");
  const limit=Number($("sample").value)||20;const chosen=matches.slice(0,limit);
  $("status").textContent="Season loaded: "+matches.length+" records. Inspecting "+chosen.length+" individual match records…";
  const prepared=chosen.map(row=>({row,url:getMatchUrl(row),teams:matchName(row)}));
  const inspected=await pool(prepared,4,async item=>{
   if(!item.url)return {row:item.row,url:null,teams:item.teams,error:"No match URL found in season row"};
   const match=await fetchJson(item.url+"/data.json");const c=findCornerStats(match);const teams=matchName(match);
   return {row:item.row,url:item.url,home:teams.home==="Home"?item.teams.home:teams.home,away:teams.away==="Away"?item.teams.away:teams.away,date:dateOf(match)||dateOf(item.row),score:scoreOf(match)!=="—"?scoreOf(match):scoreOf(item.row),homeCorners:c.home,awayCorners:c.away,total:c.home!==null&&c.away!==null?c.home+c.away:null,paths:c.paths};
  });
  auditRows=inspected.map((r,i)=>{if(r.error)return {home:prepared[i].teams.home,away:prepared[i].teams.away,date:dateOf(prepared[i].row),score:scoreOf(prepared[i].row),url:r.url,homeCorners:null,awayCorners:null,total:null,error:r.error};return r;});
  const loaded=auditRows.filter(r=>!r.error).length,found=auditRows.filter(r=>r.total!==null).length,missing=auditRows.length-found,coverage=auditRows.length?found/auditRows.length*100:0;
  $("mLoaded").textContent=loaded+"/"+auditRows.length;$("mFound").textContent=found;$("mCoverage").textContent=coverage.toFixed(1)+"%";$("mMissing").textContent=missing;
  render(auditRows);$("download").disabled=!auditRows.length;
  const noLinks=prepared.filter(x=>!x.url).length;
  const fieldPaths=[...new Set(auditRows.flatMap(r=>r.paths||[]))].slice(0,8);
  quality(["<strong>Season reference:</strong> "+esc(season||"Not specified")+" (label only; Cornerflick season.json endpoint is used as published).","<strong>Season records:</strong> "+matches.length+" returned; "+chosen.length+" sampled.","<strong>Individual match requests:</strong> "+loaded+" succeeded; "+(auditRows.length-loaded)+" failed.","<strong>Corner coverage:</strong> "+found+" complete records out of "+auditRows.length+" sampled ("+coverage.toFixed(1)+"%).","<strong>Missing match URLs:</strong> "+noLinks+".","<strong>Detected corner fields:</strong> "+(fieldPaths.length?fieldPaths.map(esc).join(" · "):"No numeric corner fields detected in the inspected sample."),"<strong>Important:</strong> this is a sample, not a league-wide coverage estimate. Repeat across seasons and competitions before making a decision."]);
  $("status").className="lab-status "+(found?"success":"error");$("status").textContent="Inspection complete. "+found+" of "+auditRows.length+" sampled matches contain both home and away corner counts.";
 }catch(e){$("status").className="lab-status error";$("status").textContent="Test failed: "+String(e.message||e)+". The browser may block cross-origin requests; if so, we will move fetching behind a server-side function.";quality(["<strong>Test error:</strong> "+esc(e.message||e),"Check the competition slug and season, then inspect the raw response if one was returned."]);$("results").innerHTML='<tr><td colspan="7" class="lab-empty">No usable data returned.</td></tr>';}
 finally{button.disabled=false;}
});
$("year").textContent=new Date().getFullYear();
})();