begin;

-- Preserve the original visit contract and grants, extending only the page allowlist.
create or replace function public.rb_visit(p_id uuid,p_visitor uuid,p_page text,p_post uuid,p_seconds integer,p_depth integer,p_source text,p_click uuid,p_destination text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_page not in ('home','archive','article','books','notebook') or (p_page='article') <> (p_post is not null)
    or p_seconds not between 0 and 14400 or p_depth not between 0 and 100
    or length(p_source)>253 or (p_click is null) <> (p_destination is null)
    or (p_click is not null and (p_post is null or length(p_destination)>2048 or p_destination !~ '^(https?://|mailto:)'))
    then raise exception 'Invalid measurement'; end if;
  if p_post is not null and not exists(select 1 from public.rb_posts where id=p_post) then return; end if;
  insert into public.rb_visits as v(id,visitor,page,post_id,seconds,depth,source)
    values(p_id,p_visitor,p_page,p_post,p_seconds,p_depth,p_source)
    on conflict(id) do update set seconds=greatest(v.seconds,excluded.seconds),depth=greatest(v.depth,excluded.depth)
    where v.visitor=excluded.visitor and v.page=excluded.page and v.post_id is not distinct from excluded.post_id;
  if found and p_click is not null then
    insert into public.rb_link_clicks values(p_click,p_id,p_destination) on conflict do nothing;
  end if;
end $$;
create index if not exists rb_analytics_launch_visits on public.rb_visits(post_id,started) where post_id is not null;

-- Browser identifiers stay inside the owner-checked aggregate query.
create function public.rb_reader_insights(p_start date,p_end date) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb;
begin
  perform public.rb_analytics_bounds(p_start,p_end);
  with visits as (
    select *,public.rb_channel(source,medium) channel from public.rb_visits
    where started>=p_start and started<p_end+1
  ), quality as (
    select dimension,label,count(*) views,count(distinct visitor) browsers,round(avg(seconds)) seconds,
      count(post_id) articles,count(*) filter(where post_id is not null and depth=100) finished,
      count(*) filter(where seconds<10) quick,
      count(*) filter(where post_id is not null and measured) eligible,
      count(*) filter(where post_id is not null and measured and converted) follows
    from visits cross join lateral (values ('channel',channel),('device',coalesce(device,'Unknown')),
      ('section',case when post_id is null then page else 'article' end),('total','All')) d(dimension,label)
    group by 1,2
  ), browsers as (
    select visitor,count(distinct started::date) days,count(distinct post_id) articles,min(started) first_seen
    from visits group by visitor
  ), cohorts as (
    select b.*, (select min(h.started) from public.rb_visits h where h.visitor=b.visitor
      and h.started>=b.first_seen::date+1 and h.started<b.first_seen::date+91) revisit
    from browsers b where not exists(select 1 from public.rb_visits h where h.visitor=b.visitor and h.started<p_start)
  ), retention as (
    select n,count(first_seen) eligible,count(revisit) filter(where revisit<first_seen::date+n+1) returned
    from (values(7),(30),(90)) w(n) left join cohorts on first_seen::date+n<current_date group by n
  ), sequence as (
    select post_id,started,lead(post_id) over w following,lead(started) over w next_at
    from visits where post_id is not null window w as (partition by visitor order by started,id)
  ), paths as (
    select a.title origin,b.title destination,count(*) transitions
    from sequence s join public.rb_drafts a on a.id=s.post_id join public.rb_drafts b on b.id=s.following
    where s.following<>s.post_id and next_at<=started+interval '30 minutes'
    group by 1,2 order by 3 desc,1,2 limit 15
  ), launch as (
    select p.id,count(v.id) filter(where started<p.published_at+interval '24 hours') first_day,
      count(v.id) filter(where started<p.published_at+interval '7 days') first_week,count(v.id) first_month
    from public.rb_posts p left join public.rb_visits v on v.post_id=p.id and v.started>=p.published_at
      and v.started<p.published_at+interval '30 days' group by p.id,p.published_at
  ), hours as (
    select zone,extract(hour from started at time zone zone)::int hour_of_day,count(*) views
    from visits cross join (values('UTC'),('Asia/Kolkata')) z(zone) group by 1,2
  ), daily as (
    select started::date as day,round(avg(seconds)) average,
      round(100.0*count(*) filter(where post_id is not null and depth>=90 and seconds>=30)/nullif(count(post_id),0),1) rate
    from visits group by 1
  ), article_days as (
    select post_id,started::date as day,count(*) views from visits where post_id is not null group by 1,2
  )
  select jsonb_build_object(
    'quality',coalesce((select jsonb_agg(q order by views desc,label) from quality q),'[]'),
    'frequency',(select jsonb_build_array(count(*) filter(where days=1),count(*) filter(where days between 2 and 4),
      count(*) filter(where days>=5)) from browsers),
    'articles_per_browser',(select round(avg(articles),2) from browsers),
    'retention',(select jsonb_agg(r order by n) from retention r),
    'paths',coalesce((select jsonb_agg(p) from paths p),'[]'),
    'launch',coalesce((select jsonb_agg(l) from launch l),'[]'),
    'hours',coalesce((select jsonb_agg(h) from hours h),'[]'),
    'today',(select count(*) from public.rb_visits where started>=current_date and started<=now()),
    'yesterday',(select count(*) from public.rb_visits where started>=current_date-1 and started<=now()-interval '1 day'),
    'article_days',coalesce((select jsonb_agg(a order by day) from article_days a),'[]'),
    'daily',(select jsonb_agg(jsonb_build_object('day',d::date,'average',average,'rate',rate,
      'subscribers',coalesce((select sum(amount) from public.rb_analytics_daily where day=d::date and metric='confirmations'),0))
      order by d) from generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d
      left join daily on daily.day=d::date)
  ) into result;
  return result;
end $$;
revoke all on function public.rb_reader_insights(date,date) from public,anon,authenticated;
grant execute on function public.rb_reader_insights(date,date) to authenticated;
commit;
