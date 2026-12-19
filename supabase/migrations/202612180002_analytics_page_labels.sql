begin;

-- Preserve the report signature and owner checks, changing only the page labels.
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
      when 'notebook' then 'Notebook' when 'archive' then 'Writing archive' else 'Unknown' end) label,
      sum(seconds) total,round(avg(seconds)) average from visits v left join public.rb_drafts d on d.id=v.post_id
    group by v.page,v.post_id,d.title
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
      'signups',count(*) filter(where signed_up),'confirmed',count(*) filter(where converted)) from visits),
    'newsletter',jsonb_build_object('total',(select count(*) from public.rb_email_subscriptions where confirmed_at is not null),
      'accepted',(select coalesce(sum(amount),0) from public.rb_analytics_daily where metric='sent' and day between p_start and p_end),
      'queued',(select count(*) from public.rb_article_emails where sent_at is null and attempts<7),
      'exhausted',(select count(*) from public.rb_article_emails where sent_at is null and attempts>=7)),
    'since',(select since::date from public.rb_analytics_coverage)
  ) into result;
  return result;
end $$;

commit;
