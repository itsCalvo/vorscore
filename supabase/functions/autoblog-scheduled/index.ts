import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const PROJECT_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY")!;
const supabase = createClient(PROJECT_URL, SERVICE_KEY, { auth: { persistSession: false } });

const TOPICS = [
  ["How to interpret expected goals without overrating the metric","analysis"],
  ["Why a team's playing style matters more than its league position","analysis"],
  ["How pressing intensity changes the shape of a football match","analysis"],
  ["What shot quality reveals that shot counts cannot","analysis"],
  ["How to assess defensive strength beyond clean sheets","analysis"],
  ["Why transitions decide so many modern football matches","analysis"],
  ["How midfield control influences match outcomes","analysis"],
  ["What home advantage means in modern football","analysis"],
  ["How fixture congestion affects tactical performance","analysis"],
  ["Why recent form needs context before it becomes a prediction","analysis"],
  ["Understanding over and under goal markets responsibly","explainer"],
  ["How decimal odds translate into implied probability","explainer"],
  ["What both teams to score actually measures","explainer"],
  ["How Asian handicap lines work in football","explainer"],
  ["The difference between probability and certainty in football predictions","explainer"],
  ["How to read a football form table critically","explainer"],
  ["What possession statistics can and cannot tell you","explainer"],
  ["Understanding the relationship between odds and probability","explainer"],
  ["How to evaluate a football team's away performance","explainer"],
  ["Why head-to-head records can mislead football analysis","explainer"],
  ["Building a disciplined football prediction process","strategy"],
  ["Why fewer selections can improve an accumulator strategy","strategy"],
  ["How to keep a useful football predictions record","strategy"],
  ["Separating evidence from intuition when analysing matches","strategy"],
  ["How to manage risk when evaluating football markets","strategy"],
  ["Why prediction confidence should be calibrated","strategy"],
  ["How to avoid common football betting analysis biases","strategy"],
  ["A practical framework for comparing two football teams","strategy"],
  ["How to review losing predictions without changing the facts","strategy"],
  ["Why no football prediction should be treated as guaranteed","strategy"],
  ["How set pieces influence the balance of a football match","analysis"],
  ["What a team's goal difference says about performance","analysis"],
  ["How substitutions can change the tactical balance","analysis"],
  ["Why defensive errors and chance quality should be separated","analysis"],
  ["How to compare teams with very different styles","analysis"],
  ["What passing networks reveal about team structure","analysis"],
  ["How to assess attacking output beyond goals scored","analysis"],
  ["Why schedule strength matters when comparing form","analysis"],
  ["How weather and pitch conditions can influence football","analysis"],
  ["What a low block is and how teams try to break it","explainer"],
  ["Understanding the offside trap and defensive line","explainer"],
  ["How expected assists help explain chance creation","explainer"],
  ["What clean sheets reveal about defensive performance","explainer"],
  ["The role of the number six in modern football","explainer"],
  ["How counterattacking teams create high-value chances","explainer"],
  ["What pressing triggers are and why they matter","explainer"],
  ["How to analyse a team's first-half and second-half patterns","analysis"],
  ["Why finishing streaks can be difficult to sustain","analysis"],
  ["How to distinguish a tactical trend from a short-term result","strategy"],
  ["A checklist for analysing a football match before kickoff","strategy"]
] as const;

const cors = { "Content-Type": "application/json" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,90) || "vorscore-article";
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const cleanHtml = (s: string) => s.replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\s+/g," ").trim();

async function findReusableImage(topic: string) {
  const sportProfiles = [
    { match:/\b(nba|basketball|mavericks|warriors|lakers|celtics|knicks|bucks|nuggets|kyrie irving|anthony davis)\b/i, searches:["basketball game action","NBA basketball player"], evidence:/basketball|nba|basketball court|basketball player|basketball game/i, exclude:/soccer|football pitch|rugby|cricket|tennis|formula 1/i },
    { match:/\b(cricket|cricketer|test match|odi|t20|ipl)\b/i, searches:["cricket match action","cricket stadium"], evidence:/cricket|cricketer|cricket pitch|cricket stadium/i, exclude:/soccer|football|basketball|rugby|tennis|formula 1/i },
    { match:/\b(tennis|atp|wta|wimbledon|roland garros)\b/i, searches:["tennis match action","tennis court"], evidence:/tennis|tennis player|tennis court|wimbledon|atp|wta/i, exclude:/soccer|football|basketball|rugby|cricket|formula 1/i },
    { match:/\b(formula 1|formula one|f1|grand prix)\b/i, searches:["Formula 1 race action","F1 racing car"], evidence:/formula 1|formula one|f1|grand prix|racing car|race car/i, exclude:/soccer|football|basketball|rugby|cricket|tennis/i },
    { match:/\b(rugby|six nations|rugby union|rugby league)\b/i, searches:["rugby match action","rugby stadium"], evidence:/rugby|rugby union|rugby league/i, exclude:/soccer|football|basketball|cricket|tennis|formula 1/i },
    { match:/\b(football|soccer|premier league|champions league|la liga|serie a|bundesliga|ligue 1|arsenal|chelsea|liverpool|manchester|real madrid|barcelona|psg|bayern|wcl|fa cup|transfer)\b/i, searches:["soccer match action","association football stadium","women's soccer match"], evidence:/soccer|association football|footballer|football pitch|soccer field|soccer player|soccer match|premier league|champions league/i, exclude:/american football|gridiron|nfl|turkey bowl|college football|football bowl|rugby|basketball|cricket|tennis|formula 1/i }
  ];
  const profile=sportProfiles.find(x=>x.match.test(topic)) || {searches:["sports action"],evidence:/sport|athlete|stadium|match/i,exclude:/american football|gridiron|nfl/};
  const searches = [topic.slice(0,180), ...profile.searches];
  const filters = [
    { category:"photograph", size:"large", aspect_ratio:"wide" }
  ];
  const entityTerms=storyTokens(topic).filter(x=>x.length>=4);
  for (const search of searches) {
    for (const filter of filters) {
      const query = new URL("https://api.openverse.org/v1/images/");
      query.search = new URLSearchParams({
        q: search,
        license: "cc0,by,by-sa,pdm",
        license_type: "commercial",
        page_size: "20",
        mature: "false",
        filter_dead: "true",
        ...filter
      }).toString();
      try {
        const response = await fetch(query, {
          headers: { "Accept":"application/json", "User-Agent":"VorScoreAutoblog/1.0" },
          signal: AbortSignal.timeout(12000)
        });
        if (!response.ok) { console.warn("Openverse image search returned",response.status); continue; }
        const payload = await response.json();
        const results = Array.isArray(payload?.results) ? payload.results : [];
        results.sort((a:any,b:any)=>(Date.parse(b.indexed_on||"")||0)-(Date.parse(a.indexed_on||"")||0));
        console.log("Openverse image results",search,filter,results.length);
        for (const item of results) {
          const license = String(item.license || "").toLowerCase();
          const imageUrl = String(item.url || "");
          if (!/^https:\/\//i.test(imageUrl) || !["cc0","by","by-sa","pdm"].includes(license) || item.mature === true) continue;
          const tags=Array.isArray(item.tags)?item.tags.map((t:any)=>String(t.name||"")).join(" "):"";
          const titleText=String(item.title||"");
          const imageText=(titleText+" "+tags).toLowerCase();
          if (profile.exclude.test(imageText)) continue;
          if(!profile.evidence.test(imageText))continue;
          if(/american football|gridiron|nfl|turkey bowl|college football|football bowl/i.test(imageText))continue;
          const entityMatch=entityTerms.some(term=>imageText.includes(term));
          const artist = cleanHtml(String(item.creator || "Creator not listed"));
          const licenseLabel = license.toUpperCase() + (item.license_version ? " " + item.license_version : "");
          const source = String(item.foreign_landing_url || item.detail_url || "");
          const baseAttribution=cleanHtml(String(item.attribution || ('"' + (titleText || "Soccer photograph") + '" by ' + artist + " · " + licenseLabel)));
          const attribution=(entityMatch?"Story-related photo — ":"Illustrative sports photo — ")+baseAttribution;
          return { url:imageUrl, source:/^https:\/\//i.test(source)?source:"https://openverse.org/", license:licenseLabel, artist, attribution, entityMatch };
        }
      } catch (error) { console.warn("Openverse image lookup failed",error); }
    }
  }
  return null;
}
function storyTokens(value: string) {
  const stop = new Set(["about","after","against","and","are","for","from","has","have","how","into","its","new","news","not","of","on","over","said","says","season","sport","sports","that","the","their","this","to","today","with"]);
  return [...new Set((value.toLowerCase().match(/[a-z0-9]{3,}/g)||[]).filter(x=>!stop.has(x)))];
}
function storySimilarity(a: string, b: string) {
  const aa=storyTokens(a), bb=storyTokens(b);
  if(!aa.length||!bb.length)return 0;
  return aa.filter(x=>bb.includes(x)).length/Math.min(aa.length,bb.length);
}
async function findTrendingStory() {
  const cutoff=new Date(Date.now()-36*60*60*1000).toISOString();
  const {data,error}=await supabase.from("autoblog_story_candidates").select("*").eq("status","pending").gte("published_at",cutoff).order("trend_score",{ascending:false}).limit(100);
  if(error)throw new Error("Could not load live story candidates: "+error.message);
  const clusters:any[]=[];
  for(const item of data||[]){
    let group=clusters.find(g=>storySimilarity(g.seed.title,item.title)>=0.42);
    if(!group){group={seed:item,items:[]};clusters.push(group);}
    group.items.push(item);
  }
  const ranked=clusters.map(g=>{
    // Count actual publisher hosts, not RSS feed URLs.
    const sources=new Set(g.items.map((x:any)=>{try{return new URL(String(x.url||"")).hostname.replace(/^www\./,"").toLowerCase();}catch{return "";}}).filter(Boolean));
    const latest=Math.max(...g.items.map((x:any)=>Date.parse(x.published_at||"")||0));
    const recency=Math.max(0,18-Math.floor((Date.now()-latest)/3600000));
    return {...g,sourceCount:sources.size,latest,score:Math.max(...g.items.map((x:any)=>Number(x.trend_score)||0))+Math.min(24,Math.max(0,sources.size-1)*12)+recency};
  }).sort((a,b)=>b.score-a.score);
  // Only use live stories corroborated by at least two independent publisher domains.
  const chosen=ranked.find(g=>g.sourceCount>=2);
  if(!chosen)return null;
  const items=chosen.items.sort((a:any,b:any)=>(Number(b.trend_score)||0)-(Number(a.trend_score)||0)).slice(0,6);
  const lead=items[0], title=lead.title;
  const storyType=/transfer|rumou?r|bid|contract|interest|talks|signing/i.test(title)?"transfers":/gossip|controversy|row|fallout|reaction|storm|clash|admits|reveals|rumour mill/i.test(title)?"gossip":"news";
  return {title,summary:lead.summary||"",sourceCount:chosen.sourceCount,trendScore:Math.min(100,chosen.score),latest:chosen.latest,storyType,items,
    sourceLinks:items.map((x:any)=>({title:x.title,url:x.url,source:x.source_name||x.source_domain,published_at:x.published_at}))};
}
async function generate(topic: string, category: string, recentTitles: string[], story: any = null) {
  const system = story
    ? `You are the breaking sports editor for VorScore. Write an engaging, search-friendly report about this developing sports story using ONLY supplied source material. Never invent facts, dates, scores, statistics, quotes, injuries, transfers, fees, contract terms or reactions. Distinguish confirmed facts from reports and speculation. Attribute claims to the exact outlet that reported them. If sources disagree, explain the disagreement. For transfer gossip, use "reported", "linked", "understood" and "not confirmed"; never present a rumour as a completed deal. Do not turn private-life gossip into content. Explain what is known, what remains unclear and why it matters to fans. Return JSON with title, excerpt, content, category, cover_label, reading_minutes, seo_title, seo_description. Write 350-450 words, at least four ## headings, no HTML or tables. Keep the report concise when source material is limited; do not pad or invent details. Include source names in prose where relevant. Avoid recent titles: ${recentTitles.join(" | ")}.`
    : `You are the senior football editor for VorScore. Write an original, useful evergreen football article. No live news, invented scores, fixtures, stats, quotes, injuries, transfers, dates or unverifiable factual claims. Avoid making up named examples or numbers. Explain concepts accurately and proportionally. Avoid absolute or unsupported claims such as zero predictive value, always, never, or guaranteed. Distinguish interpretation from established evidence; without reliable source material, do not present empirical research or statistical conclusions as fact. State uncertainty and avoid irresponsible betting encouragement. Return only JSON with title, excerpt, content, category, cover_label, reading_minutes, seo_title, seo_description. Content must be 800-950 words with at least four distinct ## Markdown headings, substantive sections, useful practical analysis and a concise conclusion. Excerpt 25-40 words. SEO title <=60 characters; SEO description 120-160 characters. No HTML or tables. The article must be distinct from these recent titles: ${recentTitles.join(" | ")}.`;
  const sourceBrief = story ? story.items.map((x:any,i:number)=>`SOURCE ${i+1}: ${x.source_name||x.source_domain} | ${x.published_at} | ${x.title} | ${x.summary} | URL: ${x.url}`).join("\n") : "";
  const user = story
    ? `LIVE STORY: ${story.title}\nSTORY TYPE: ${story.storyType}\nCOVERAGE: ${story.sourceCount} independent source domains\nTREND SCORE: ${story.trendScore}/100 (internal recency/coverage heuristic, not Google search volume)\nSOURCE MATERIAL:\n${sourceBrief}\nWrite a balanced current article based only on this evidence. Return valid JSON only.`
    : `TOPIC: ${topic}\nCATEGORY: ${category}\nWrite a complete article with a fresh angle. Return valid JSON only.`;
  let activeUser = user;
  let repairDraft = "";
  const models = ["gemini-3.5-flash-lite","gemini-3.1-flash-lite"];
  let last = "Gemini generation failed";
  for (const model of models) {
    for (let attempt=0; attempt<(model===models[0]?2:1); attempt++) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method:"POST", headers:{"Content-Type":"application/json","x-goog-api-key":GEMINI_KEY},
          body:JSON.stringify({
            systemInstruction:{parts:[{text:system}]},
            contents:[{role:"user",parts:[{text:activeUser}]}],
            generationConfig:{temperature:0.6,maxOutputTokens:8192,responseMimeType:"application/json"}
          }), signal:AbortSignal.timeout(45000)
        });
        const raw = await response.text();
        if (!response.ok) {
          let detail=raw.slice(0,300); try { detail=JSON.parse(raw)?.error?.message || detail; } catch {}
          last = `Gemini ${response.status}: ${detail}`;
          if (![429,500,502,503,504].includes(response.status)) throw new Error(last);
          if (attempt===0 && model===models[0]) await new Promise(r=>setTimeout(r,1500));
          continue;
        }
        const payload=JSON.parse(raw);
        const text=(payload?.candidates?.[0]?.content?.parts||[]).map((p:any)=>p.text||"").join("").trim();
        const article=JSON.parse(text);
        const content=String(article.content||"").trim();
        repairDraft=content;
        const count=words(content);
        const headings=(content.match(/^##\s+.+$/gm)||[]).length;
        const minimumWords=story?300:600;
        const minimumChars=story?1500:3000;
        if (!article.title || String(article.excerpt||"").length<80 || count<minimumWords || count>1100 || headings<4 || content.length<minimumChars) {
          throw new Error(`Quality gate failed: ${count} words, ${headings} headings, ${content.length} characters, excerpt ${String(article.excerpt||"").length} characters.`);
        }
        return {article,wordCount:count,model};
      } catch (e) {
        last=e instanceof Error?e.message:"Unknown generation error";
        if (last.startsWith("Gemini ")) throw e;
        if (last.startsWith("Quality gate failed") && repairDraft && attempt===0) {
          const repairRange = story ? "320-450" : "650-900";
          activeUser = user + "\n\nREPAIR REQUIRED: Your previous draft failed the length/structure check. Rewrite it to " + repairRange + " words, with at least four clearly labelled ## sections and a proper conclusion. Do not add unsupported facts or pad with repetition. Improve the previous draft below while preserving source accuracy:\n" + repairDraft;
        }
        if (attempt===0 && model===models[0]) await new Promise(r=>setTimeout(r,1000));
      }
    }
  }
  throw new Error(last);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ok:false,error:"POST required"},405);
  if (!PROJECT_URL || !SERVICE_KEY || !GEMINI_KEY) return json({ok:false,error:"Missing Supabase or Gemini function secrets"},500);
  const supplied = req.headers.get("x-cron-secret") || "";
  const {data:authorized,error:authError} = await supabase.rpc("verify_vorscore_cron_secret",{candidate:supplied});
  if (authError || authorized !== true) return json({ok:false,error:"Unauthorized cron request"},401);

  let body:any={}; try { body=await req.json(); } catch {}
  const slot=Number(body.slot);
  if (!Number.isInteger(slot) || slot<1 || slot>5) return json({ok:false,error:"slot must be an integer from 1 to 5"},400);
  const localDate = new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  let claim:any=null;
  const inserted=await supabase.from("autoblog_runs").insert({run_date:localDate,slot,status:"running"}).select("id").single();
  claim=inserted.data;
  let retrying=false;
  if(inserted.error?.code==="23505"){
    const prior=await supabase.from("autoblog_runs").select("id,status,started_at").eq("run_date",localDate).eq("slot",slot).maybeSingle();
    if(prior.error)return json({ok:false,error:"Could not inspect previous automation attempt."},500);
    const staleRunning=prior.data?.status==="running"&&Date.now()-(Date.parse(prior.data.started_at||"")||Date.now())>30*60*1000;
    if(prior.data&&(prior.data.status==="failed"||staleRunning)){
      let reclaim=supabase.from("autoblog_runs").update({
        status:"running",topic:null,post_id:null,image_url:null,error:null,
        started_at:new Date().toISOString(),finished_at:null
      }).eq("id",prior.data.id).eq("status",prior.data.status);
      if(staleRunning)reclaim=reclaim.eq("started_at",prior.data.started_at);
      const retried=await reclaim.select("id").maybeSingle();
      if(retried.error)return json({ok:false,error:"Could not reclaim failed automation slot."},500);
      claim=retried.data;retrying=Boolean(claim);
    }
    if(!claim)return json({ok:true,skipped:true,reason:"This daily slot has already completed or is currently running",date:localDate,slot});
  }else if(inserted.error||!claim){
    return json({ok:false,error:"Could not claim automation slot: "+(inserted.error?.message||"unknown")},500);
  }

  const topicIndex = ((Math.floor(Date.parse(localDate+"T00:00:00Z")/86400000)*5 + slot - 1) % TOPICS.length);
  let [topic,category]=TOPICS[topicIndex];
  let liveStory:any=null;
  try {
    const {data:recent}=await supabase.from("blog_posts").select("title").gte("created_at",new Date(Date.now()-45*86400000).toISOString()).order("created_at",{ascending:false}).limit(80);
    const recentTitles=(recent||[]).map((p:any)=>String(p.title||"")).filter(Boolean);
    liveStory=await findTrendingStory();
    if(liveStory){topic=liveStory.title;category=liveStory.storyType;}
    const {article,wordCount,model}=await generate(topic,category,recentTitles,liveStory);
    const image=await findReusableImage(topic);
    const title=String(article.title).trim().slice(0,180);
    const duplicate=recentTitles.find((existingTitle:string)=>storySimilarity(title,existingTitle)>=0.76);
    if(duplicate) throw new Error("Duplicate-topic safeguard: generated article substantially overlaps an existing recent article: "+duplicate);
    const excerpt=String(article.excerpt).trim().slice(0,420);
    const base=slugify(title);
    const {data:existing,error:lookupError}=await supabase.from("blog_posts").select("slug").like("slug",base+"%").limit(100);
    if (lookupError) throw new Error("Could not check article URL uniqueness");
    const used=new Set((existing||[]).map((r:any)=>r.slug));
    let slug=base,suffix=2; while(used.has(slug)) slug=base+"-"+suffix++;
    // Images are optional: blog.js renders a branded cover when no licensed image is available.
    // Evergreen articles publish after passing generation, structure, length and duplicate checks.
    // Live news auto-publishes only when at least two independent publisher domains corroborate it
    // and the underlying coverage is still within the candidate freshness window.
    const liveSourceDomains = new Set((liveStory?.sourceLinks || []).map((item:any) => {
      try { return new URL(String(item.url || "")).hostname.replace(/^www\./, "").toLowerCase(); }
      catch { return ""; }
    }).filter(Boolean));
    const supportedSportsStory = !/\b(american football|college football|nfl|quarterback|transfer portal|ncaa)\b/i.test(topic);
    const liveStoryPublishEligible = Boolean(
      liveStory &&
      supportedSportsStory &&
      liveSourceDomains.size >= 2 &&
      (liveStory.sourceLinks || []).length >= 2 &&
      Date.now() - Number(liveStory.latest || 0) <= 36 * 60 * 60 * 1000
    );
    const published = liveStory ? liveStoryPublishEligible : true;
    const now=new Date().toISOString();
    const post:any={
      title,slug,excerpt,content:String(article.content).trim(),
      seo_title:String(article.seo_title||title).trim().slice(0,60),
      seo_description:String(article.seo_description||excerpt).trim().slice(0,160),
      category,story_type:liveStory?liveStory.storyType:"evergreen",story_updated_at:liveStory?new Date(liveStory.latest||Date.now()).toISOString():null,source_links:liveStory?liveStory.sourceLinks:[],trend_score:liveStory?liveStory.trendScore:0,
      cover_label:String(article.cover_label||(liveStory?"LATEST":"GUIDE")).toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,12)||"GUIDE",
      cover_tone:category==="analysis"?"teal":category==="strategy"?"gold":"navy",
      reading_minutes:Math.max(3,Math.min(8,Math.round(wordCount/220)||5)),
      cover_image_url:image?.url||null,
      image_source_url:image?.source||null,image_license:image?.license||null,
      image_artist:image?.artist||null,image_attribution:image?.attribution||null,
      status:published?"published":"draft",
      published_at:published?now:null,scheduled_at:null,updated_at:now
    };
    const {data:saved,error:saveError}=await supabase.from("blog_posts").insert(post).select("id,title,slug,status,cover_image_url").single();
    if(saveError) throw new Error("Article save failed: "+saveError.message);
    await supabase.from("autoblog_runs").update({
      status:published?"published":"draft",topic,post_id:saved.id,image_url:image?.url||null,
      error:published?null:(liveStory?"Live story held because its independent-source or freshness checks did not pass.":null),
      finished_at:new Date().toISOString()
    }).eq("id",claim.id);
    if(liveStory){await supabase.from("autoblog_story_candidates").update({status:"used",used_at:new Date().toISOString()}).in("id",liveStory.items.map((x:any)=>x.id));}
    return json({ok:true,date:localDate,slot,retrying,topic,story_type:liveStory?.storyType||"evergreen",source_count:liveStory?.sourceCount||0,trend_score:liveStory?.trendScore||0,word_count:wordCount,model,post:saved,image:image?{source:image.source,license:image.license,artist:image.artist}:null,published});
  } catch(error) {
    const message=error instanceof Error?error.message:"Autoblog run failed";
    if(liveStory){await supabase.from("autoblog_story_candidates").update({status:"rejected"}).in("id",liveStory.items.map((x:any)=>x.id));}
    await supabase.from("autoblog_runs").update({status:"failed",topic,error:message.slice(0,1000),finished_at:new Date().toISOString()}).eq("id",claim.id);
    return json({ok:false,date:localDate,slot,topic,error:message.slice(0,700)},500);
  }
});