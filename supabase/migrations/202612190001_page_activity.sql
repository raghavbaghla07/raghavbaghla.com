begin;

-- Separate controls from numbered essay links, including on article pages.
-- The existing link reports continue to read only rb_link_clicks.
create table public.rb_site_clicks (
  id uuid primary key,
  visit uuid not null references public.rb_visits on delete cascade,
  destination text not null check (destination in ('Email','GitHub','LinkedIn','Telegram','Instagram','YouTube'))
);
create index rb_site_click_visit on public.rb_site_clicks(visit);
alter table public.rb_site_clicks enable row level security;
revoke all on public.rb_site_clicks from public,anon,authenticated;

-- Replace functions in place so their owners, signatures and grants survive.
create or replace function public.rb_visit(p_id uuid,p_visitor uuid,p_page text,p_post uuid,p_seconds integer,p_depth integer,p_source text,p_click uuid,p_destination text)
returns void language plpgsql security definer set search_path='' as $$
declare site_link boolean := p_destination in ('Email','GitHub','LinkedIn','Telegram','Instagram','YouTube');
begin
  if p_page is null or (p_page not in ('home','archive','article','books','notebook',
      'projects','about','newsletter','resources','study','score-calculator','revision-sheet')
      and p_page !~ '^(resource|note):[a-z0-9-]{1,60}$') or (p_page='article') <> (p_post is not null)
    or p_seconds not between 0 and 14400 or p_depth not between 0 and 100
    or length(p_source)>253 or (p_click is null) <> (p_destination is null)
    or (p_click is not null and (length(p_destination)>2048 or (not site_link and p_destination !~ '^(https?://|mailto:)')))
    then raise exception 'Invalid measurement'; end if;
  if p_post is not null and not exists(select 1 from public.rb_posts where id=p_post) then return; end if;
  insert into public.rb_visits as v(id,visitor,page,post_id,seconds,depth,source)
    values(p_id,p_visitor,p_page,p_post,p_seconds,p_depth,p_source)
    on conflict(id) do update set seconds=greatest(v.seconds,excluded.seconds),depth=greatest(v.depth,excluded.depth)
    where v.visitor=excluded.visitor and v.page=excluded.page and v.post_id is not distinct from excluded.post_id;
  if found and p_click is not null then
    if site_link then
      insert into public.rb_site_clicks(id,visit,destination) values(p_click,p_id,p_destination) on conflict do nothing;
    else
      insert into public.rb_link_clicks(id,visit,destination) values(p_click,p_id,p_destination) on conflict do nothing;
    end if;
  end if;
end $$;

-- Attribute only a newly activated subscription to its matching recent visit.

create or replace function public.rb_follow_afterthoughts(p_email text,p_sender text,p_visit uuid,p_visitor uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  requested timestamptz := clock_timestamp();
  request_count integer;
  attributed_visit uuid;
begin
  delete from public.rb_email_signup_limits where window_start < requested - interval '1 day';
  delete from public.rb_email_subscriptions where confirmed_at is null and requested_at < requested - interval '2 days';
  insert into public.rb_email_signup_limits as limits values(p_sender,requested,1)
    on conflict(sender) do update set
      requests=case when limits.window_start < requested - interval '1 hour' then 1 else limits.requests+1 end,
      window_start=case when limits.window_start < requested - interval '1 hour' then requested else limits.window_start end
    returning requests into request_count;
  if request_count > 8 then return false; end if;

  insert into public.rb_email_subscriptions(email,requested_at)
    values(p_email,requested) on conflict(email) do nothing;
  perform 1 from public.rb_email_subscriptions where email=p_email and confirmed_at is null for update;
  if not found then return true; end if;

  update public.rb_visits set signed_up=true
    where id=p_visit and visitor=p_visitor and (post_id is not null or page in ('archive','newsletter'))
      and started >= requested - interval '1 day'
    returning id into attributed_visit;
  -- Updating the activation timestamp also records the existing analytics event.
  update public.rb_email_subscriptions
    set confirmed_at=requested,requested_at=requested,confirmation=null,origin_visit=attributed_visit
    where email=p_email;
  return true;
end $$;

-- Aggregate clicks independently of visits. Keep the growth funnel article-only.
create or replace function public.rb_analytics_report(p_start date,p_end date,p_bucket text) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb; previous_start date;
begin
  perform public.rb_analytics_bounds(p_start,p_end);
  if p_bucket is null or p_bucket not in ('day','week','month') then raise exception 'Invalid interval'; end if;
  previous_start:=p_start-(p_end-p_start+1);
  with periods as (
    select 'current' as name,p_start as first,p_end+1 as stop union all select 'previous',previous_start,p_start
  ), visits as (
    select * from public.rb_visits where started>=p_start and started<p_end+1
  ), metrics as (
    select name,jsonb_build_object('views',count(v.id),'uniques',count(distinct visitor),'average',round(avg(seconds)),
      'rate',round(100.0*count(*) filter(where post_id is not null and depth>=90 and seconds>=30)/nullif(count(post_id),0),2),
      'likes',(select coalesce(sum(amount),0) from public.rb_analytics_daily where metric='likes' and day>=first and day<stop),
      'subscribers',(select coalesce(sum(amount),0) from public.rb_analytics_daily where metric='confirmations' and day>=first and day<stop),
      'comments',(select count(*) from public.rb_comments where created_at>=first and created_at<stop)) as values
    from periods left join public.rb_visits v on started>=first and started<stop group by name,first,stop
  ), buckets as (
    select day::date from generate_series(date_trunc(p_bucket,p_start::timestamp),p_end::timestamp,('1 '||p_bucket)::interval) day
  ), traffic as (
    select date_trunc(p_bucket,started)::date as day,count(*) views,count(distinct visitor) uniques from visits group by 1
  ), engagement as (
    select date_trunc(p_bucket,day::timestamp)::date as day,sum(amount) likes from public.rb_analytics_daily
    where metric='likes' and day between p_start and p_end group by 1
  ), comments as (
    select date_trunc(p_bucket,created_at)::date as day,count(*) comments from public.rb_comments
    where created_at>=p_start and created_at<p_end+1 group by 1
  ), trend as (
    select b.day,coalesce(views,0) views,coalesce(uniques,0) uniques,coalesce(likes,0) likes,coalesce(comments,0) comments
    from buckets b left join traffic using(day) left join engagement using(day) left join comments using(day)
  ), audience as (
    select distinct visitor from visits
  ), returning_count as (
    select count(*) filter(where exists(select 1 from public.rb_visits h where h.visitor=a.visitor and h.started<p_start)) as prior,
      count(*) total from audience a
  ), dimensions as (
    select dimension,label,count(*) as views from visits cross join lateral (values
      ('countries',coalesce(country,'Unknown')),('devices',coalesce(device,'Unknown')),('browsers',coalesce(browser,'Unknown')),
      ('channels',public.rb_channel(source,medium)),('hosts',source),('campaigns',campaign)
    ) as labels(dimension,label) where label is not null group by dimension,label
  ), ranked as (
    select *,row_number() over(partition by dimension order by views desc,label) rank from dimensions
  ), breakdowns as (
    select dimension,jsonb_agg(jsonb_build_object('label',label,'value',views) order by rank) as rows
    from ranked where rank<=case dimension when 'countries' then 250 else 50 end group by dimension
  ), pages as (
    select v.page,v.post_id,coalesce(d.title,case v.page when 'home' then 'Homepage' when 'books' then 'Bookshelf'
      when 'notebook' then 'Notebook' when 'archive' then 'Writing archive'
      when 'newsletter' then 'Subscribe' when 'score-calculator' then 'Study · Score calculator'
      when 'revision-sheet' then 'Resources · Revision sheet'
      else initcap(replace(replace(replace(v.page,'resource:','Resources · '),'note:','Notebook · '),'-',' ')) end) label,
      sum(seconds) total,round(avg(seconds)) average from visits v left join public.rb_drafts d on d.id=v.post_id
    group by v.page,v.post_id,d.title
  ), outbound as (
    select v.page,v.post_id,c.destination from visits v join public.rb_site_clicks c on c.visit=v.id
    union all
    select v.page,v.post_id,case regexp_replace(c.destination,'^https://(www[.])?', '')
      when 'mailto:' then 'Email' when 'github.com' then 'GitHub' when 'linkedin.com' then 'LinkedIn'
      when 't.me' then 'Telegram' when 'telegram.me' then 'Telegram' when 'instagram.com' then 'Instagram'
      when 'youtube.com' then 'YouTube' when 'youtu.be' then 'YouTube' else 'Other' end
    from visits v join public.rb_link_clicks c on c.visit=v.id
    where c.destination not in ('https://raghavbaghla.com','https://www.raghavbaghla.com','Other link')
  ), destination_counts as (
    select page,post_id,destination,count(*) clicks from outbound group by 1,2,3
  ), page_counts as (
    select page,post_id,count(*) views,count(*) filter(where converted) signups from visits group by 1,2
  ), activity as (
    select p.label,p.page,p.post_id,v.views,v.signups,
      coalesce(jsonb_object_agg(c.destination,c.clicks) filter(where c.destination is not null),'{}') clicks
    from pages p join page_counts v on v.page=p.page and v.post_id is not distinct from p.post_id
    left join destination_counts c on c.page=p.page and c.post_id is not distinct from p.post_id
    group by p.label,p.page,p.post_id,v.views,v.signups
  ), links as (
    select d.title as article,c.destination,c.link_number,count(*) clicks from visits v join public.rb_link_clicks c on c.visit=v.id
    join public.rb_drafts d on d.id=v.post_id
    where c.destination not in ('https://raghavbaghla.com','https://www.raghavbaghla.com')
    group by d.id,c.destination,c.link_number order by clicks desc,article,c.destination,c.link_number,d.id limit 100
  ), pending as (
    select c.post_id,count(*) amount from public.rb_comments c join public.rb_posts p on p.id=c.post_id
    where c.status='pending' group by c.post_id
  )
  select jsonb_build_object(
    'page_activity',coalesce((select jsonb_agg(a order by views desc,label,post_id) from activity a),'[]'),
    'metrics',(select jsonb_object_agg(name,values) from metrics),
    'trend',(select jsonb_agg(t order by day) from trend t),
    'breakdowns',coalesce((select jsonb_object_agg(dimension,rows) from breakdowns),'{}'),
    'audience',(select jsonb_build_object('new',total-prior,'returning',prior) from returning_count),
    'time_total',coalesce((select jsonb_agg(t order by total desc,label,post_id) from
      (select * from pages order by total desc,label,post_id limit 12) t),'[]'),
    'time_average',coalesce((select jsonb_agg(t order by average desc,label,post_id) from
      (select * from pages order by average desc,label,post_id limit 12) t),'[]'),
    'depth',(select jsonb_agg(jsonb_build_object('level',level,'reached',reached) order by level) from
      (select level,(select count(*) from visits where post_id is not null and depth>=level) reached
       from unnest(array[25,50,75,90,100]) level) t),
    'links',coalesce((select jsonb_agg(l order by clicks desc,article,destination,link_number) from links l),'[]'),
    'pending',jsonb_build_object('count',(select coalesce(sum(amount),0) from pending),
      'post',(select post_id from pending order by amount desc,post_id limit 1)),
    'funnel',(select jsonb_build_object('views',count(post_id),'eligible',count(post_id) filter(where measured),
      'signups',count(post_id) filter(where signed_up),'confirmed',count(post_id) filter(where converted)) from visits),
    'newsletter',jsonb_build_object('total',(select count(*) from public.rb_email_subscriptions where confirmed_at is not null),
      'accepted',(select coalesce(sum(amount),0) from public.rb_analytics_daily where metric='sent' and day between p_start and p_end),
      'queued',(select count(*) from public.rb_article_emails where sent_at is null and attempts<7),
      'exhausted',(select count(*) from public.rb_article_emails where sent_at is null and attempts>=7)),
    'since',(select since::date from public.rb_analytics_coverage)
  ) into result;
  return result;
end $$;

commit;
