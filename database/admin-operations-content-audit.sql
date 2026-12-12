create table if not exists public.site_content (
  content_key text primary key,
  content jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.site_content enable row level security;
drop policy if exists "Public can read published site content" on public.site_content;
create policy "Public can read published site content" on public.site_content for select to anon, authenticated using (is_published = true);
drop policy if exists "Admins manage site content" on public.site_content;
create policy "Admins manage site content" on public.site_content for all to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' and (auth.jwt() -> 'app_metadata' ->> 'admin') = 'true') with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' and (auth.jwt() -> 'app_metadata' ->> 'admin') = 'true');
grant select on public.site_content to anon, authenticated;
grant insert, update, delete on public.site_content to authenticated;

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  table_name text not null,
  record_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;
drop policy if exists "Admins read audit log" on public.admin_audit_log;
create policy "Admins read audit log" on public.admin_audit_log for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' and (auth.jwt() -> 'app_metadata' ->> 'admin') = 'true');
drop policy if exists "Admins write audit log" on public.admin_audit_log;
create policy "Admins write audit log" on public.admin_audit_log for insert to authenticated with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin' and (auth.jwt() -> 'app_metadata' ->> 'admin') = 'true');
grant select, insert on public.admin_audit_log to authenticated;

create or replace function public.capture_admin_audit() returns trigger language plpgsql set search_path = public as $$
declare row_id text;
begin
  if tg_op = 'DELETE' then
    row_id := coalesce(to_jsonb(old)->>'id', to_jsonb(old)->>'fixture_id');
    insert into public.admin_audit_log(actor_id,table_name,record_id,action,old_data) values(auth.uid(),tg_table_name,row_id,tg_op,to_jsonb(old));
    return old;
  elsif tg_op = 'UPDATE' then
    row_id := coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'fixture_id');
    insert into public.admin_audit_log(actor_id,table_name,record_id,action,old_data,new_data) values(auth.uid(),tg_table_name,row_id,tg_op,to_jsonb(old),to_jsonb(new));
    return new;
  else
    row_id := coalesce(to_jsonb(new)->>'id', to_jsonb(new)->>'fixture_id');
    insert into public.admin_audit_log(actor_id,table_name,record_id,action,new_data) values(auth.uid(),tg_table_name,row_id,tg_op,to_jsonb(new));
    return new;
  end if;
end; $$;
drop trigger if exists audit_daily_prediction_picks on public.daily_prediction_picks;
create trigger audit_daily_prediction_picks after insert or update or delete on public.daily_prediction_picks for each row execute function public.capture_admin_audit();
drop trigger if exists audit_daily_accumulators on public.daily_accumulators;
create trigger audit_daily_accumulators after insert or update or delete on public.daily_accumulators for each row execute function public.capture_admin_audit();
drop trigger if exists audit_blog_posts on public.blog_posts;
create trigger audit_blog_posts after insert or update or delete on public.blog_posts for each row execute function public.capture_admin_audit();
drop trigger if exists audit_homepage_featured_pick on public.homepage_featured_pick;
create trigger audit_homepage_featured_pick after insert or update or delete on public.homepage_featured_pick for each row execute function public.capture_admin_audit();
