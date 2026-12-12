-- Admin access required by the public-content management screens.
-- Keep these grants paired with RLS: grants permit the operation at table level,
-- while the designated-admin policies restrict which authenticated user can perform it.

grant update on public.daily_prediction_picks to authenticated;
grant insert, update, delete on public.daily_accumulators to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'daily_prediction_picks'
      and policyname = 'VorScore admin can manage daily prediction picks'
  ) then
    create policy "VorScore admin can manage daily prediction picks"
      on public.daily_prediction_picks
      for all to authenticated
      using ((select auth.uid()) = '0b3f0f59-4dea-42f0-bb64-13cab128f52d'::uuid)
      with check ((select auth.uid()) = '0b3f0f59-4dea-42f0-bb64-13cab128f52d'::uuid);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'blog_posts'
      and policyname = 'Designated VorScore admin can read all blog posts'
  ) then
    create policy "Designated VorScore admin can read all blog posts"
      on public.blog_posts
      for select to authenticated
      using ((select auth.uid()) = '0b3f0f59-4dea-42f0-bb64-13cab128f52d'::uuid);
  end if;
end
$$;
