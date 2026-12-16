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
      <p class="overview-note">Generate evidence-conscious football articles directly into the existing blog as private drafts.</p></div>
      <span class="badge draft">GEMINI · DRAFT ONLY</span>
    </div>
    <div class="grid">
      <div class="span2"><label for="autoblogTopic">Article topic</label><input id="autoblogTopic" type="text" maxlength="220" placeholder="e.g. Why fixture congestion changes how teams approach matches"></div>
      <div><label for="autoblogCategory">Article category</label><select id="autoblogCategory"><option value="explainer">Explainer</option><option value="analysis">Match analysis</option><option value="strategy">Strategy</option></select></div>
      <div class="span3"><label for="autoblogSources">Source notes (required for current news, transfers, match-specific claims)</label><textarea id="autoblogSources" rows="4" placeholder="Paste verified facts, source excerpts, dates and links. Leave empty only for evergreen guides."></textarea></div>
    </div>
    <div class="form-actions"><button class="btn-save" id="autoblogGenerate" type="button">✦ Generate article draft</button><button class="btn-cancel" id="autoblogClear" type="button">Clear</button></div>
    <div class="status-msg" id="autoblogStatus" aria-live="polite">One article per request. Generated content is saved as a draft and is never auto-published.</div>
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