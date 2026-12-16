(() => {
  const blogPanel = document.getElementById("blogPanel");
  if (!blogPanel || document.getElementById("autoblogPanel")) return;

  const panel = document.createElement("section");
  panel.className = "panel";
  panel.id = "autoblogPanel";
  panel.dataset.adminView = "blog";
  panel.innerHTML = `
    <div class="overview-head">
      <div><div class="eyebrow">AI CONTENT ENGINE</div><h2 style="margin:0">Autoblog Studio</h2>
      <p class="overview-note">Manual drafts plus five daily sports stories selected from a live desk that scans news feeds every 30 minutes. Every live news or transfer story is saved as a draft for mandatory human review; only eligible evergreen explainers can auto-publish after quality and image checks.</p></div>
      <span class="badge">5 ARTICLES / DAY · AUTOMATED</span>
    </div>
    <div class="grid">
      <div class="span2"><label for="autoblogTopic">Article topic</label><input id="autoblogTopic" type="text" maxlength="220" placeholder="e.g. Why fixture congestion changes how teams approach matches"></div>
      <div><label for="autoblogCategory">Article category</label><select id="autoblogCategory"><option value="explainer">Explainer</option><option value="analysis">Match analysis</option><option value="strategy">Strategy</option></select></div>
      <div class="span3"><label for="autoblogSources">Source notes (required for current news, transfers, match-specific claims)</label><textarea id="autoblogSources" rows="4" placeholder="Paste verified facts, source excerpts, dates and links. Leave empty only for evergreen guides."></textarea></div>
    </div>
    <div class="form-actions"><button class="btn-save" id="autoblogGenerate" type="button">✦ Generate article draft</button><button class="btn-cancel" id="autoblogClear" type="button">Clear</button></div>
    <div class="status-msg" id="autoblogStatus" aria-live="polite">Live desk scans every 30 minutes. Publishing slots: 07:00, 10:00, 13:00, 16:00 and 19:00 EAT. Live news is always held for human approval; manual generations remain drafts.</div>
    <div id="autoblogResult" style="display:none;margin-top:16px;padding:14px;border:1px solid var(--border);border-radius:12px;background:rgba(255,255,255,.025)"></div>
  `;
  blogPanel.parentNode.insertBefore(panel, blogPanel);

  const $ = id => document.getElementById(id);
  const setStatus = (message, ok = false) => {
    $("autoblogStatus").textContent = message;
    $("autoblogStatus").className = "status-msg " + (ok ? "ok" : "err");
  };

  $("autoblogGenerate").addEventListener("click", async () => {
    const topic = $("autoblogTopic").value.trim();
    const category = $("autoblogCategory").value;
    const source_notes = $("autoblogSources").value.trim();
    if (topic.length < 8) { setStatus("Enter a specific topic of at least 8 characters."); $("autoblogTopic").focus(); return; }
    const button = $("autoblogGenerate");
    button.disabled = true;
    button.textContent = "Generating with Gemini…";
    $("autoblogResult").style.display = "none";
    setStatus("Generating one article. This can take up to a minute; keep this page open.");
    try {
      const { data, error } = await supabaseClient.functions.invoke("autoblog-generate", {
        body: { topic, category, source_notes }
      });
      if (error) throw error;
      if (!data?.ok || !data.post) throw new Error(data?.error || "Article generation failed.");
      const post = data.post;
      $("autoblogResult").style.display = "block";
      $("autoblogResult").innerHTML = `
        <div class="eyebrow">DRAFT SAVED · ${Number(data.word_count || 0).toLocaleString()} WORDS</div>
        <strong style="display:block;font-size:16px;margin:5px 0">${String(post.title).replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]))}</strong>
        <p class="blog-help" style="margin:5px 0 12px">${String(post.excerpt).replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]))}</p>
        <button class="btn-cancel" id="autoblogEditDraft" type="button">Open draft in blog editor</button>
      `;
      $("autoblogEditDraft").addEventListener("click", () => {
        if (typeof window.editBlogPost === "function") window.editBlogPost(post);
        else {
          $("b_title").value = post.title || "";
          $("b_slug").value = post.slug || "";
          $("b_excerpt").value = post.excerpt || "";
          $("b_content").value = post.content || "";
          $("b_category").value = post.category || "explainer";
          $("b_cover_label").value = post.cover_label || "GUIDE";
          $("b_cover_tone").value = post.cover_tone || "navy";
          $("b_reading").value = post.reading_minutes || 5;
          $("b_status").value = "draft";
          $("blogPanel").scrollIntoView({behavior:"smooth"});
        }
      });
      setStatus("Article generated and saved safely as a draft. Review it before publishing.", true);
      if (typeof window.loadBlogPosts === "function") await window.loadBlogPosts();
    } catch (error) {
      let message = error?.message || "Generation failed.";
      const response = error?.context;
      if (response && typeof response.clone === "function") {
        try {
          const payload = await response.clone().json();
          message = payload?.error || payload?.message || message;
        } catch {
          try {
            const raw = await response.clone().text();
            if (raw) message = raw.slice(0, 700);
          } catch { /* retain the original error */ }
        }
      }
      setStatus(message + " (If this persists, send this exact message.)");
    } finally {
      button.disabled = false;
      button.textContent = "✦ Generate article draft";
    }
  });

  $("autoblogClear").addEventListener("click", () => {
    $("autoblogTopic").value = "";
    $("autoblogSources").value = "";
    $("autoblogResult").style.display = "none";
    setStatus("Ready for the next article topic.");
  });
})();

// Editorial calendar, quality checks and one-click review workflow.
(() => {
  const host = document.getElementById('autoblogPanel');
  if (!host || document.getElementById('autoblogCalendar')) return;
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'autoblogCalendar';
  panel.dataset.adminView = 'blog';
  panel.innerHTML = `
    <div class="overview-head"><div><div class="eyebrow">EDITORIAL CONTROL</div><h2 style="margin:0">Content calendar</h2>
    <p class="overview-note">Review drafts, upcoming scheduled posts and published articles. Every live story requires human approval after checking at least two independent publisher domains, factual claims, freshness and image relevance. Single-source stories and stories without a suitable image are not eligible for live coverage.</p></div>
    <button class="btn-cancel" id="autoblogRefresh" type="button">Refresh</button></div>
    <div class="grid" id="autoblogStats"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
      <select id="autoblogFilter" aria-label="Filter content"><option value="all">All content</option><option value="draft">Drafts</option><option value="scheduled">Scheduled</option><option value="published">Published</option></select>
      <input id="autoblogSearch" type="search" placeholder="Search title or category" aria-label="Search articles" style="flex:1;min-width:180px">
    </div>
    <div class="blog-table-wrap"><table><thead><tr><th>Article</th><th>Status</th><th>Schedule / publish date</th><th>SEO</th><th>Actions</th></tr></thead><tbody id="autoblogCalendarRows"><tr><td colspan="5">Loading content…</td></tr></tbody></table></div>
    <p class="blog-help">Editorial policy: all live news, transfers and match reports stay in drafts until an editor approves them. Check at least two independent publisher domains, source freshness, claims and image relevance before publishing. Evergreen auto-publishing requires 600+ words, four or more section headings, a valid excerpt and a relevant, attributed, openly licensed image. Duplicate-topic checks run before saving.</p>
  `;
  host.parentNode.insertBefore(panel, host.nextSibling);
  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  let posts = [];
  async function refresh() {
    const tbody = document.getElementById('autoblogCalendarRows');
    tbody.innerHTML = '<tr><td colspan="5">Loading…</td></tr>';
    const { data, error } = await supabaseClient.from('blog_posts').select('*').order('created_at',{ascending:false}).limit(150);
    if (error) { tbody.innerHTML = '<tr><td colspan="5">'+esc(error.message)+'</td></tr>'; return; }
    posts = data || [];
    const count = status => posts.filter(p => p.status === status).length;
    document.getElementById('autoblogStats').innerHTML = [
      ['Drafts',count('draft')],['Scheduled',count('scheduled')],['Published',count('published')]
    ].map(([label,value])=>'<div class="metric-card"><div class="metric-label">'+label+'</div><div class="metric-value">'+value+'</div></div>').join('');
    render();
  }
  function render() {
    const filter = document.getElementById('autoblogFilter').value;
    const query = document.getElementById('autoblogSearch').value.trim().toLowerCase();
    const rows = posts.filter(p=>(filter==='all'||p.status===filter)&&(!query||(p.title+' '+p.category+' '+p.slug).toLowerCase().includes(query)));
    document.getElementById('autoblogCalendarRows').innerHTML = rows.map(p=>{
      const date = p.status==='scheduled' ? p.scheduled_at : p.published_at;
      const dateText = date ? new Date(date).toLocaleString('en-GB',{timeZone:'Africa/Nairobi'})+' EAT' : '—';
      const seo = Boolean(p.seo_title && p.seo_description);
      const quality = (String(p.content||'').trim().split(/\s+/).filter(Boolean).length>=250) && String(p.excerpt||'').length>=35;
      return '<tr><td><strong>'+esc(p.title)+'</strong><div class="post-slug">/'+esc(p.slug)+'</div></td><td><span class="badge '+esc(p.status)+'">'+esc(p.status)+'</span></td><td>'+esc(dateText)+'</td><td>'+(seo?'Ready':'Needs metadata')+' · '+(quality?'Content OK':'Check content')+'</td><td class="row-actions"><button class="icon-link" type="button" data-edit="'+esc(p.id)+'">Edit</button>'+(p.status==='draft'?'<button class="icon-link" type="button" data-publish="'+esc(p.id)+'">Publish</button>':'')+(p.status==='scheduled'?'<button class="icon-link" type="button" data-unschedule="'+esc(p.id)+'">Unschedule</button>':'')+'</td></tr>';
    }).join('') || '<tr><td colspan="5">No articles match this filter.</td></tr>';
    document.getElementById('autoblogCalendarRows').querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>{const p=posts.find(x=>x.id===b.dataset.edit);if(p&&typeof window.editBlogPost==='function')window.editBlogPost(p);}));
    document.getElementById('autoblogCalendarRows').querySelectorAll('[data-publish]').forEach(b=>b.addEventListener('click',async()=>{const p=posts.find(x=>x.id===b.dataset.publish);if(!p)return;const words=String(p.content||'').trim().split(/\s+/).filter(Boolean).length;const checks=[];if(words<250)checks.push('at least 250 words');if(String(p.excerpt||'').trim().length<35)checks.push('a useful excerpt (at least 35 characters)');if(p.cover_image_url&&!/^https:\/\//i.test(p.cover_image_url))checks.push('an HTTPS cover image URL');if(checks.length){alert('Publishing blocked. Fix: '+checks.join(', ')+'.');return;}const cleanTitle=String(p.title||'Football analysis').replace(/\s+/g,' ').trim();const seoTitle=String(p.seo_title||cleanTitle).trim().slice(0,60);const seoDescription=String(p.seo_description||p.excerpt||'').replace(/\s+/g,' ').trim().slice(0,160);if(!seoTitle||seoDescription.length<35){alert('Could not create valid SEO metadata. Add a title and a useful excerpt, then try again.');return;}if(!confirm('Publish “'+p.title+'” now? Missing SEO metadata will be filled from the article title and excerpt. You are confirming the final editorial review.'))return;const {error}=await supabaseClient.from('blog_posts').update({seo_title:seoTitle,seo_description:seoDescription,status:'published',published_at:new Date().toISOString(),scheduled_at:null,updated_at:new Date().toISOString()}).eq('id',p.id);if(error)alert(error.message);else await refresh();}));
    document.getElementById('autoblogCalendarRows').querySelectorAll('[data-unschedule]').forEach(b=>b.addEventListener('click',async()=>{const p=posts.find(x=>x.id===b.dataset.unschedule);if(!p||!confirm('Move this scheduled article back to drafts?'))return;const {error}=await supabaseClient.from('blog_posts').update({status:'draft',scheduled_at:null,updated_at:new Date().toISOString()}).eq('id',p.id);if(error)alert(error.message);else await refresh();}));
  }
  document.getElementById('autoblogRefresh').addEventListener('click',refresh);
  document.getElementById('autoblogFilter').addEventListener('change',render);
  document.getElementById('autoblogSearch').addEventListener('input',render);
  refresh();
})();
