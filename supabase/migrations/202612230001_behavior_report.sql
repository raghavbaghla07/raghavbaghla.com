begin;

alter table public.rb_analytics_coverage add column page_since timestamptz not null default now();

-- Aggregate only. Existing visit data and all previous report signatures stay intact.
create index if not exists rb_visit_browser_order on public.rb_visits(visitor,started,id);

create function public.rb_behavior_report(p_start date,p_end date) returns jsonb
language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb;
begin
  perform public.rb_analytics_bounds(p_start,p_end);
  with history as (
    select v.*,coalesce(d.title,case v.page
      when 'home' then 'Homepage' when 'archive' then 'Writing archive'
      when 'books' then 'Bookshelf' when 'newsletter' then 'Subscribe'
      else initcap(replace(replace(replace(v.page,'resource:','Resources · '),'note:','Notebook · '),'-',' ')) end) label
    from public.rb_visits v left join public.rb_drafts d on d.id=v.post_id
    where started>=p_start-7 and started<p_end+1+interval '30 minutes'
  ), visits as (
    select * from history where started>=p_start and started<p_end+1
  ), ordered as (
    select *,lag(started) over w prev_time, lead(started) over w next_time,lead(label) over w next_page
    from history where started>=p_start-interval '30 minutes'
    window w as (partition by visitor order by started,id)
  ), paths as (
    select *,prev_time is null or started-prev_time>interval '30 minutes' as landing,
      next_time-started<=interval '30 minutes' as continued
    from ordered where started>=p_start and started<p_end+1
  ), stops as (
    select label,count(*) views,count(*) filter(where landing) entries,
      count(*) filter(where continued) onward,
      count(*) filter(where continued is not true and started<=now()-interval '30 minutes') exits
    from paths group by label order by views desc,label limit 100
  ), moves as (
    select label origin,next_page destination,count(*) transitions from paths where continued
    group by 1,2 order by 3 desc,1,2 limit 50
  ), firsts as (
    select visitor,min(started) filter(where post_id is not null) opened,
      max(started) filter(where converted) last_signup
    from visits group by visitor
  ), audience as (
    select f.*,(select min(h.started)::date from public.rb_visits h where h.visitor=f.visitor) first_day,
      f.last_signup>=f.opened subscribed
    from firsts f
  ), loyalty as (
    select v.started::date as day,count(distinct v.visitor) browsers,
      count(distinct v.visitor) filter(where a.first_day<v.started::date) returning_count
    from visits v join audience a using(visitor) group by 1
  ), days as (
    select d::date as day from generate_series((p_start-7)::timestamp,p_end::timestamp,interval '1 day') d
  ), totals as (
    select d.day,count(h.id) views from days d left join history h on h.started::date=d.day group by 1
  ), sources as (
    select started::date as day,case when source in ('raghavbaghla.com','www.raghavbaghla.com') then 'Internal'
      else source end host,count(*) views from history where started<p_end+1 group by 1,2
  ), windows as (
    select t.*,lag(views) over (order by day) previous,avg(views) over w baseline,stddev_pop(views) over w spread
    from totals t window w as (order by day rows between 7 preceding and 1 preceding)
  ), drivers as (
    select d.day,s.host,coalesce(sum(s.views) filter(where s.day=d.day),0) views,
      coalesce(sum(s.views) filter(where s.day=d.day-1),0) previous,
      coalesce(sum(s.views) filter(where s.day<d.day),0)/7.0 baseline
    from days d join sources s on s.day between d.day-7 and d.day
    where d.day>=p_start group by 1,2
  ), changes as (
    select w.day,w.views,w.previous,round(w.baseline,1) baseline,
      w.day<current_date and w.views-w.baseline>=greatest(10,2*w.spread,w.baseline*.5) spike,
      coalesce(l.browsers,0) browsers,coalesce(l.returning_count,0) returning_count,
      (select jsonb_build_object('host',host,'views',d.views,'previous',d.previous) from drivers d
        where d.day=w.day and (d.views-d.previous)*(w.views-w.previous)>0
        order by abs(d.views-d.previous) desc,host limit 1) driver,
      (select jsonb_build_object('host',host,'views',d.views,'baseline',round(d.baseline,1)) from drivers d
        where d.day=w.day and d.views>d.baseline order by d.views-d.baseline desc,host limit 1) surge
    from windows w left join loyalty l using(day) where w.day>=p_start
  ), depth_rows as (
    select post_id,label,step,count(*) views,count(*) filter(where depth>=step) reached
    from visits cross join generate_series(10,100,10) step where post_id is not null group by 1,2,3
  ), heat as (
    select label,post_id,max(views) views,jsonb_agg(reached order by step) reached
    from depth_rows group by 1,2 order by views desc,label,post_id
  )
  select jsonb_build_object(
    'page_since',(select page_since::date from public.rb_analytics_coverage),
    'pages',coalesce((select jsonb_agg(s) from stops s),'[]'),
    'moves',coalesce((select jsonb_agg(m) from moves m),'[]'),
    'days',(select jsonb_agg(c order by day) from changes c),
    'heat',coalesce((select jsonb_agg(h) from heat h),'[]'),
    'funnel',(select jsonb_build_array(count(*),count(opened),count(*) filter(where subscribed)) from audience)
  ) into result;
  return result;
end $$;
revoke all on function public.rb_behavior_report(date,date) from public,anon,authenticated;
grant execute on function public.rb_behavior_report(date,date) to authenticated;

commit;
