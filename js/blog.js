(function initBlogPage(){
  let blogPosts = [];
  let activeTopic = 'all';

  const sampleBlogPosts = [
    { title:'How to read football odds before you place a bet', slug:'how-to-read-football-odds', excerpt:'Turn decimal odds into a clearer view of probability, value, and risk.', content:'', category:'explainer', cover_label:'1X2', cover_tone:'gold', reading_minutes:6, published_at:'2026-08-06' },
    { title:'What recent form really tells you about a match', slug:'what-recent-form-really-tells-you', excerpt:'Separate useful signals from noisy streaks when comparing two teams.', content:'', category:'analysis', cover_label:'FORM', cover_tone:'teal', reading_minutes:5, published_at:'2026-08-04' },
    { title:'Banker picks vs accumulators: which fits your approach?', slug:'banker-picks-vs-accumulators', excerpt:'A practical look at confidence, payout, and why fewer picks can be stronger.', content:'', category:'strategy', cover_label:'EDGE', cover_tone:'navy', reading_minutes:4, published_at:'2026-08-02' },
    { title:'Over 2.5 goals explained without the jargon', slug:'over-2-5-goals-explained', excerpt:'Understand goal lines, match context, and the questions to ask before kickoff.', content:'', category:'explainer', cover_label:'2.5', cover_tone:'teal', reading_minutes:5, published_at:'2026-07-30' },
    { title:'Does home advantage still matter?', slug:'does-home-advantage-still-matter', excerpt:'How venue, travel, and crowd pressure can shape a prediction.', content:'', category:'analysis', cover_label:'HOME', cover_tone:'gold', reading_minutes:7, published_at:'2026-07-27' },
    { title:'Build a prediction routine you can actually stick to', slug:'build-a-prediction-routine', excerpt:'Set limits, track results honestly, and make your process more consistent.', content:'', category:'strategy', cover_label:'PLAN', cover_tone:'navy', reading_minutes:3, published_at:'2026-07-24' },
  ];

  function categoryLabel(category){
    const labels = {news:'Latest News',transfers:'Transfers & Rumours',gossip:'Gossip & Controversy',analysis:'Analysis',strategy:'Strategy',explainer:'Explainer',slip_of_day:'Slip Of The Day'};
    return labels[category] || String(category || 'Sports').replace(/(^|_)(\w)/g, (_, separator, letter) => (separator ? ' ' : '') + letter.toUpperCase());
  }

  function articleCard(post){
    const searchText = `${post.title} ${post.excerpt} ${post.category}`.toLowerCase();
    const isLive = post.story_type && post.story_type !== 'evergreen';
    const coverLabel = isLive ? (post.story_type === 'transfers' ? 'TRANSFER WATCH' : post.story_type === 'gossip' ? 'SPORTS TALK' : 'LIVE STORY') : (post.cover_label || 'GUIDE');
    const freshness = post.story_updated_at ? ' · Updated ' + new Date(post.story_updated_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'}) : '';
    return `<article class="article-card" data-topic="${VorScore.escapeHtml(post.category)}" data-search="${VorScore.escapeHtml(searchText)}">
      <div class="article-art ${VorScore.escapeHtml(post.cover_tone || 'navy')}" ${post.cover_image_url && /^https:\/\//i.test(post.cover_image_url) ? `style="background-image:linear-gradient(180deg,rgba(8,15,28,.12),rgba(8,15,28,.78)),url('${VorScore.escapeHtml(post.cover_image_url)}');background-size:cover;background-position:center"` : ''}><span>${VorScore.escapeHtml(coverLabel)}</span></div>
      <div class="article-body"><div class="article-meta">${VorScore.escapeHtml(categoryLabel(post.category))}${freshness} · ${VorScore.escapeHtml(post.reading_minutes || 5)} min read</div><h2>${VorScore.escapeHtml(post.title)}</h2><p>${VorScore.escapeHtml(post.excerpt)}</p><a class="read-link" href="#articleReader" data-slug="${VorScore.escapeHtml(post.slug)}">Read story →</a></div>
    </article>`;
  }

  function openArticle(slug){
    const post = blogPosts.find(item => item.slug === slug);
    if(!post) return;
    document.getElementById('readerMeta').textContent = `${categoryLabel(post.category)} · ${post.reading_minutes || 5} min read`;
    document.getElementById('readerTitle').textContent = post.title;
    const contentEl = document.getElementById('readerContent');
    const safe = value => VorScore.escapeHtml(value);
    contentEl.innerHTML = (post.content || post.excerpt).split(/\n\s*\n/).map(block => {
      const line = block.trim();
      if (!line) return '';
      if (/^(#{1,3}\s+|[A-Z][^.!?]{4,85}$)/.test(line)) return '<h3>'+safe(line.replace(/^#{1,3}\s+/,''))+'</h3>';
      return '<p>'+safe(line).replace(/\n/g,'<br>')+'</p>';
    }).join('');
    let sourcePanel = document.getElementById('readerSources');
    if (!sourcePanel) {
      sourcePanel = document.createElement('section');
      sourcePanel.id = 'readerSources';
      sourcePanel.style.cssText = 'margin:22px 0;padding:16px;border:1px solid rgba(130,150,175,.25);border-radius:14px;background:rgba(130,150,175,.06)';
      contentEl.insertAdjacentElement('afterend', sourcePanel);
    }
    const sourceList = Array.isArray(post.source_links) ? post.source_links.filter(item => item && /^https:\/\//i.test(item.url || '')) : [];
    if (sourceList.length) {
      const heading = document.createElement('h3'); heading.textContent = 'Sources & further reading';
      const list = document.createElement('ul'); list.style.cssText = 'padding-left:20px;margin:10px 0 0';
      sourceList.forEach(item => {
        const li = document.createElement('li'), a = document.createElement('a');
        a.href = item.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = (item.source ? item.source + ': ' : '') + (item.title || 'Original report');
        li.appendChild(a); list.appendChild(li);
      });
      sourcePanel.replaceChildren(heading,list); sourcePanel.hidden = false;
    } else { sourcePanel.replaceChildren(); sourcePanel.hidden = true; }

    let conversionPanel = document.getElementById('readerConversion');
    if (!conversionPanel) {
      conversionPanel = document.createElement('section');
      conversionPanel.id = 'readerConversion';
      conversionPanel.style.cssText = 'margin:24px 0 8px;padding:22px;border-radius:16px;background:#17263a;border:1px solid rgba(240,180,60,.3);color:#f4f6fa';
      sourcePanel.insertAdjacentElement('afterend', conversionPanel);
    }
    conversionPanel.innerHTML = '<p style="margin:0 0 6px;color:#f0b43c;font-weight:800;letter-spacing:.08em;font-size:11px">STAY AHEAD OF THE GAME</p><h3 style="margin:0 0 8px">Get the next story before it gets buried.</h3><p style="margin:0 0 14px;color:#c3ccda">Join the free VorScore Telegram channel for breaking football stories, match updates and free picks. Ready for more? VIP unlocks full bankers, curated slips and locked predictions.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><a href="https://t.me/+ID9q-oPgahM3ZTNk" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#f0b43c;color:#171006;padding:11px 15px;border-radius:9px;font-weight:800;text-decoration:none">Join free Telegram channel →</a><a href="subscribe.html" style="display:inline-block;border:1px solid rgba(240,180,60,.55);color:#f5d58c;padding:11px 15px;border-radius:9px;font-weight:800;text-decoration:none">Unlock VIP picks</a></div>';

    const seoTitle = post.seo_title || post.title;
    const seoDescription = post.seo_description || post.excerpt;
    document.title = seoTitle + ' | VorScore Tips';
    const description = document.querySelector('meta[name="description"]');
    if (description) description.setAttribute('content', seoDescription);
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement('link'); canonical.rel='canonical'; document.head.appendChild(canonical); }
    canonical.href = new URL('blog.html#'+encodeURIComponent(post.slug), window.location.href).href;
    const reader = document.getElementById('articleReader');
    let readerCover = document.getElementById('readerCover');
    if (!readerCover) {
      readerCover = document.createElement('img');
      readerCover.id = 'readerCover';
      readerCover.alt = '';
      readerCover.style.cssText = 'display:none;width:100%;max-height:360px;object-fit:cover;border-radius:16px;margin:18px 0 8px';
      document.getElementById('readerTitle').insertAdjacentElement('afterend', readerCover);
    }
    let imageCredit = document.getElementById('readerImageAttribution');
    if (!imageCredit) {
      imageCredit = document.createElement('p');
      imageCredit.id = 'readerImageAttribution';
      imageCredit.style.cssText = 'display:none;font-size:12px;opacity:.72;margin:0 0 18px';
      readerCover.insertAdjacentElement('afterend', imageCredit);
    }
    if (post.cover_image_url && /^https:\/\//i.test(post.cover_image_url)) {
      readerCover.src = post.cover_image_url;
      readerCover.alt = post.title + ' cover image';
      readerCover.style.display = 'block';
      imageCredit.textContent = post.image_attribution ? 'Image: ' + post.image_attribution : 'Image source: Wikimedia Commons';
      imageCredit.style.display = 'block';
      if (post.image_source_url && /^https:\/\//i.test(post.image_source_url)) {
        const sourceLink = document.createElement('a');
        sourceLink.href = post.image_source_url;
        sourceLink.target = '_blank';
        sourceLink.rel = 'noopener noreferrer';
        sourceLink.textContent = ' View source';
        imageCredit.appendChild(sourceLink);
      }
    } else {
      readerCover.removeAttribute('src');
      readerCover.style.display = 'none';
      imageCredit.textContent = '';
      imageCredit.style.display = 'none';
    }
    reader.hidden = false;
    reader.scrollIntoView({ behavior:'smooth', block:'start' });
  }

  async function loadBlogPosts(){
    if(supabaseClient){
      const { data, error } = await supabaseClient.from('blog_posts').select('*').eq('status', 'published').order('published_at', { ascending:false });
      if(!error && data && data.length){
        const liveTitles = new Set(data.map(post => post.title));
        blogPosts = [...data, ...sampleBlogPosts.filter(post => !liveTitles.has(post.title))]
          .sort((first, second) => new Date(second.published_at) - new Date(first.published_at));
      }
    }
    if(!blogPosts.length) blogPosts = sampleBlogPosts;
    const latest = blogPosts.slice(0, 6);
    const archived = blogPosts.slice(6);
    document.getElementById('articleGrid').innerHTML = latest.map(articleCard).join('') || '<p class="blog-empty">No guides published yet.</p>';
    document.getElementById('archiveGrid').innerHTML = archived.map(articleCard).join('');
    document.getElementById('archivesHeading').hidden = archived.length === 0;
  }

  function filterArticles(){
    const query = document.getElementById('articleSearch').value.trim().toLowerCase();
    let visibleCount = 0;
    document.querySelectorAll('.article-card').forEach(card => {
      const matchesTopic = activeTopic === 'all' || card.dataset.topic === activeTopic;
      const matchesSearch = !query || card.dataset.search.includes(query);
      const visible = matchesTopic && matchesSearch;
      card.style.display = visible ? '' : 'none';
      if(visible) visibleCount++;
    });
    document.getElementById('blogEmpty').hidden = visibleCount > 0;
  }

  document.querySelectorAll('.topic-btn').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.topic-btn').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      activeTopic = button.dataset.topic;
      filterArticles();
    });
  });
  document.getElementById('articleSearch').addEventListener('input', filterArticles);
  document.getElementById('articleGrid').addEventListener('click', event => {
    const link = event.target.closest('[data-slug]');
    if(!link) return;
    event.preventDefault();
    openArticle(link.dataset.slug);
  });
  document.getElementById('archiveGrid').addEventListener('click', event => {
    const link = event.target.closest('[data-slug]');
    if(!link) return;
    event.preventDefault();
    openArticle(link.dataset.slug);
  });
  document.getElementById('readerClose').addEventListener('click', () => { document.getElementById('articleReader').hidden = true; });

  loadBlogPosts();
})();
