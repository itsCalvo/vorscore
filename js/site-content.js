(() => {
  const $=id=>document.getElementById(id);
  const safeUrl=value=>{try{const u=new URL(value,location.href);return ['http:','https:','mailto:'].includes(u.protocol)?u.href:'#';}catch(_){return '#';}};
  async function load(){
    if(!window.supabase||typeof SUPABASE_URL==='undefined'||typeof SUPABASE_ANON_KEY==='undefined'||!supabaseClient)return;
    const {data,error}=await supabaseClient.from('site_content').select('content_key,content,is_published').in('content_key',['subscribe_page','announcement']);
    if(error)return;
    const records=Object.fromEntries((data||[]).filter(x=>x.is_published).map(x=>[x.content_key,x.content||{}]));
    const page=records.subscribe_page;
    if(page&&document.body.dataset.page==='subscribe'){
      const set=(selector,value)=>{const el=$(selector);if(el&&value)el.textContent=value;};
      set('subscribeKicker',page.hero_kicker);set('subscribeTitle',page.hero_title);set('subscribeBody',page.hero_body);
      set('bankersLabel',page.bankers_label);set('bankersValue',page.bankers_value);set('slipLabel',page.slip_label);set('slipValue',page.slip_value);
      set('archiveLabel',page.archive_label);
      const cta=document.querySelector('.hero-cta');if(cta){if(page.cta_label)cta.childNodes[0].textContent=page.cta_label+' ';if(page.cta_url)cta.href=safeUrl(page.cta_url);}
      if(page.contact_email){document.querySelectorAll('a[href^="mailto:"]').forEach(a=>{a.href='mailto:'+page.contact_email; a.textContent=page.contact_email;});}
    }
    const announcement=records.announcement;
    if(announcement?.enabled&&announcement.title&&document.querySelector('main')&&!document.getElementById('vorscoreAnnouncement')){
      const banner=document.createElement('aside');banner.id='vorscoreAnnouncement';banner.setAttribute('role','status');
      banner.style.cssText='margin:16px auto;padding:14px 18px;max-width:1200px;border:1px solid rgba(240,180,60,.4);border-radius:12px;background:#17263a;color:#eef2f6;display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap';
      const copy=document.createElement('div'),title=document.createElement('strong'),body=document.createElement('p');
      title.textContent=announcement.title;body.textContent=announcement.body||'';body.style.cssText='margin:4px 0 0;color:#aeb9c8;font-size:13px';
      copy.append(title,body);banner.append(copy);
      if(announcement.url&&announcement.button){const link=document.createElement('a');link.href=safeUrl(announcement.url);link.textContent=announcement.button;link.style.cssText='color:#171006;background:#f0b43c;padding:9px 13px;border-radius:8px;font-weight:700;text-decoration:none';banner.append(link);}
      document.querySelector('main').prepend(banner);
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load);else load();
})();