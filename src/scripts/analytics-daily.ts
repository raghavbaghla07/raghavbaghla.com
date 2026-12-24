import type { SupabaseClient } from '@supabase/supabase-js';
import { changeLabel, dailyRows, dayMillis, displayMetric, formatDate, isoDay, metrics, ratio, secondsLabel, type Report } from '../lib/analytics-report';
import { action, bars, block, dataTable, download, element, note, sparkline, trendChart } from './analytics-charts';
import {calendar} from './analytics-explorer';
import type {Insights,Post} from '../lib/analytics-insights';
import {pageLabel,type Metric} from '../lib/analytics-report';

export function metricCards(report:Report,open?:(key:Metric)=>void,extra?:Insights) {
  const cards=element('div',undefined,'analytics-metrics');
  const {current,previous}=report.metrics;
  for (const [key,label] of metrics) {
    const card=open?action('',()=>open(key)):element('div');
    card.className='analytics-metric';
    card.dataset.metric=key;
    const now=current[key],before=previous[key],diff=now!==null&&before!==null?now-before:0;
    const change=key==='rate' && now!==null && before!==null?
      diff.toLocaleString(undefined,{signDisplay:'exceptZero',maximumFractionDigits:1})+' pts':changeLabel(now,before);
    card.append(element('span',label),element('strong',displayMetric(key,now)),
      element('small',change,diff>0?'gain':diff<0?'loss':''));
    card.title='Previous · '+displayMetric(key,before);
    if(!open) card.append(element('small','Previous · '+displayMetric(key,before)));
    if(open){
      const series=key==='average'||key==='rate'||key==='subscribers'?extra?.daily.map(d=>d[key]):report.trend.map(d=>d[key]);
      if(series && series.length>1) card.append(sparkline(series));
    }
    cards.append(card);
  }
  return cards;
}

function dayBreakdown(report:Report) {
  const pair=element('div',undefined,'analytics-pair');
  const pages=report.time_total.slice(0,5).map(p=>({label:pageLabel(p),value:p.total,display:secondsLabel(p.total)}));
  const channels=(report.breakdowns.channels ?? []).map(c=>({...c,
    display:c.value.toLocaleString()+' views · '+ratio(c.value,report.metrics.current.views ?? 0)}));
  pair.append(bars('Top pages by active time',pages,'Active seconds'),bars('Traffic channels',channels,'Views'));
  const {new:fresh,returning}=report.audience;
  const audience=note(fresh.toLocaleString()+' new browser'+(fresh===1?'':'s')+' · '+returning.toLocaleString()+' returning browser'+(returning===1?'':'s')+' · '+
    report.funnel.views.toLocaleString()+(report.funnel.views===1?' article view · ':' article views · ')+(report.depth.find(d=>d.level===90)?.reached ?? 0).toLocaleString()+' reached 90%');
  return [metricCards(report),audience,pair];
}

export function dailyReport(client:SupabaseClient,report:Report,posts:Post[]) {
  const days=dailyRows(report.trend);
  if (!days.length) return note('No dates in this period.');
  const today=isoDay(Date.now());
  const peak=Math.max(...days.map(d=>d.views));
  const best=days.find(d=>d.views===peak)!;
  const {root,header}=block('Day by day');
  const headings=['Date (UTC)','Views','View change','7-day avg. views','Unique browsers','Views / browser','Likes','Comments'];
  const rows=days.map(d=>[d.day,d.views,d.delta ?? '',d.rolling ?? '',d.uniques,d.perBrowser ?? '',d.likes,d.comments]).reverse();
  header.append(action('Export CSV',()=>download('Daily '+days[0].day+' to '+days[days.length-1].day,headings,rows)));
  const dateLabel=new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
  const {wrap,head}=dataTable('Daily activity',headings,rows);
  wrap.classList.add('analytics-days');
  const body=head.closest('table')!.tBodies[0];
  const detail=element('section',undefined,'analytics-day-detail');
  const controls=element('div',undefined,'analytics-controls');
  const picker=element('select');
  picker.setAttribute('aria-label','Report date (UTC)');
  const previous=action('← Previous',()=>show(index-1));
  const next=action('Next →',()=>show(index+1));
  controls.append(previous,picker,next);
  const compare=element('input'); compare.type='date';compare.min='2000-01-01';compare.max=today;
  const label=element('label','Compare with (UTC)');label.append(compare);
  controls.append(label,action('Previous day',()=>show(index)));
  compare.onchange=()=>{if(compare.value&&compare.validity.valid) void show(index,compare.value)};
  const comparison=note('');
  comparison.setAttribute('role','status');
  const content=element('div');
  detail.append(controls,comparison,content);
  let index=days.length-1, request=0;
  const rowAt=(i:number)=>body.rows[days.length-1-i];
  function inspect(i:number) {
    show(i);
    picker.focus({preventScroll:true});
    detail.scrollIntoView({block:'start'});
  }
  for (let i=days.length-1;i>=0;i--) {
    const d=days[i], row=rowAt(i);
    const label=dateLabel.format(new Date(d.day))+(d.day===today?' · Today':'');
    picker.add(new Option(formatDate(d.day),d.day));
    const button=action(label,()=>inspect(i));
    row.cells[0].replaceChildren(button);
    row.cells[1].style.setProperty('--share',(peak ? 100*d.views/peak : 0)+'%');
    row.cells[2].textContent=d.delta?.toLocaleString(undefined,{signDisplay:'exceptZero'}) ?? '—';
    row.cells[2].className=d.delta && d.delta>0?'gain':d.delta?'loss':'';
    for (const cell of Array.from(row.cells).slice(3)) if (!cell.textContent) cell.textContent='—';
  }
  picker.addEventListener('change',()=>show(days.length-1-picker.selectedIndex));
  async function show(i:number,baseline?:string) {
    const generation=++request;
    rowAt(index).removeAttribute('aria-current');
    index=i;
    rowAt(i).setAttribute('aria-current','date');
    const {day}=days[i];
    const prior=isoDay(Date.parse(day)-dayMillis);
    compare.value=baseline??prior;
    picker.value=day;
    previous.disabled=i===0; next.disabled=i===days.length-1;
    comparison.textContent='Loading '+formatDate(day)+'…';
    content.replaceChildren(element('div',undefined,'analytics-skeleton'));
    try {
      const fetchDay=(date:string)=>client.rpc('rb_analytics_report',{p_start:date,p_end:date,p_bucket:'day'});
      const [{data,error},other]=await Promise.all([days.length===1 ? {data:report,error:null} : fetchDay(day),
        baseline && baseline!==prior ? fetchDay(baseline) : null]);
      if (generation!==request) return;
      if (error || !data || other?.error) throw new Error();
      comparison.textContent=formatDate(day)+(day===today?' so far':'')+' vs. '+formatDate(baseline??prior)+' · UTC';
      content.replaceChildren(...dayBreakdown(other?{...data,metrics:{...data.metrics,previous:other.data.metrics.current}}:data));
    } catch {
      if (generation!==request) return;
      comparison.textContent='Could not load '+formatDate(day)+'.';
      content.replaceChildren(action('Retry',()=>show(i,baseline)));
    }
  }
  if (peak) header.append(action('Peak · '+formatDate(best.day)+' · '+peak.toLocaleString()+' views',()=>inspect(days.indexOf(best))));
  root.append(wrap,note('View change is the difference from the previous day. The average uses seven days within this range.'+
    (days.at(-1)?.day===today?' Today is still in progress.':'')),detail);
  const group=element('div',undefined,'analytics-stack');
  const avg=days.filter(d=>d.rolling!==null);
  if(avg.length) header.append(note('Latest 7-day average · '+avg.at(-1)!.rolling+' views'));
  group.append(calendar(days,posts,inspect),root);
  if(avg.length>1) group.append(trendChart('Views against the seven-day average',avg.map(d=>({...d,rolling:d.rolling!})),['views','rolling'],['Views','Trailing average']));
  void show(index);
  return group;
}
