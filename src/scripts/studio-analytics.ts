import {briefing, shifts, journeys, heatmap, conversion, type Behavior} from './analytics-behavior';
import type { SupabaseClient } from '@supabase/supabase-js';
import { dayMillis, formatDate, isoDay, ratio, secondsLabel, type DateRange, type Report } from '../lib/analytics-report';
import { dailyReport, metricCards } from './analytics-daily';
import { action, bars, element, note, tableBlock, trendChart } from './analytics-charts';
import { articleTable } from './analytics-content';
import {findings,hours,library,loyalty,quality,weekdays,weekly} from './analytics-explorer';
import {focusArticle,highlights,publishing} from './analytics-publishing';
import {completion,type Insights,type Library} from '../lib/analytics-insights';
import {pageLabel,type ArticleRow,type Metric} from '../lib/analytics-report';

const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
export function setupAnalytics(client:SupabaseClient|null,openModeration:(id:string)=>Promise<void>) {
  const panel=byId('analytics-panel'), workspace=byId('workspace'), results=byId('analytics-results');
  const status=byId('analytics-status'), section=byId('analytics-section');
  const period=byId<HTMLSelectElement>('analytics-period'), form=byId<HTMLFormElement>('analytics-range');
  const from=byId<HTMLInputElement>('analytics-from'), through=byId<HTMLInputElement>('analytics-to');
  const tabs=Array.from(panel.querySelectorAll<HTMLButtonElement>('[role=tab]'));
  let selected='Overview', bucket='day', version=0, liveVersion=0, timer=0;
  let report:Report|null=null, disposeContent:(()=>void)|undefined, live:HTMLElement|null=null;
  function preset(days:number):DateRange {
    const now=Date.now();
    return {start:isoDay(now-(days-1)*dayMillis),end:isoDay(now)};
  }
  let range=preset(30);
  let lib:Library|null=null,extra:Insights|undefined,prior:Report|null=null,summary:Report|null=null;
  let behavior:Behavior|null=null;
  let daily:Report|null=null,week:DateRange;
  function navigate(name:string){
    const tab=byId<HTMLButtonElement>('analytics-tab-'+name);
    tab.focus();selectTab(tab);
    panel.scrollIntoView({block:'start'});
  }
  function stopLive() {
    window.clearInterval(timer); liveVersion++; live=null;
  }
  async function refreshLive() {
    if (!live || document.hidden || panel.hidden || workspace.hidden) return;
    const generation=++liveVersion;
    try {
      const response=await client?.rpc('rb_live_browsers');
      if (!response || response.error) throw new Error();
      if (generation===liveVersion && live) live.textContent=String(response.data);
    } catch { if (generation===liveVersion && live) live.textContent='Unavailable'; }
  }
  function render() {
    disposeContent?.(); disposeContent=undefined; stopLive(); results.replaceChildren();
    if (!report || !client) return;
    const r=report;
    const days=daily?.trend??r.trend;
    const unavailable=()=>note('Hourly, retention and detailed visit reports need the reader insights database update. Refresh if it is already installed.');
    const coverage=()=>note('Audience labels, campaigns and follow attribution are available from '+formatDate(r.since)+'.');
    if (selected==='Overview') {
      const destinations:Record<Metric,string>={views:'Daily',uniques:'Readers',average:'Content',rate:'Engagement',likes:'Engagement',comments:'Engagement',subscribers:'Growth'};
      const cards=metricCards(daily??r,key=>navigate(destinations[key]),extra);
      const presence=element('div',undefined,'analytics-live'); live=element('strong','…');
      presence.append(live,' active browsers in the last 5 minutes');
      const publications=new Map<string,string>();
      if(bucket==='day') for(const post of lib?.posts??[]){
        const date=isoDay(Date.parse(post.published_at));
        publications.set(date,[publications.get(date),post.title].filter(Boolean).join(', '));
      }
      const traffic=trendChart('Readership over time',r.trend,['views','uniques'],['Page views','Unique browsers'],publications);
      const grouping=element('label','Group by'), select=element('select');
      for (const [value,label] of [['day','Day'],['week','Week'],['month','Month']]) select.add(new Option(label,value));
      select.value=bucket; grouping.append(select);
      select.addEventListener('change',()=>{ bucket=select.value; void load(true); });
      traffic.querySelector('.analytics-section-head')!.append(grouping,action('Explore daily data',()=>{
        const daily=byId<HTMLButtonElement>('analytics-tab-Daily');
        daily.focus(); selectTab(daily);
      }));
      select.id='analytics-bucket';
      const engagement=trendChart('Engagement over time',r.trend,['likes','comments'],['Likes received','Comments submitted']);
      if (r.pending.count && r.pending.post) {
        const target=r.pending.post;
        const review=action(r.pending.count+' pending · Review comments',()=>void openModeration(target));
        engagement.querySelector('.analytics-section-head')!.append(review);
      }
      const definitions=element('details');
      definitions.append(element('summary','How to read these numbers'),note('Each visit counts as a view. Unique browsers estimate people and can count one person on multiple devices. Active time counts focused reading. A good read reaches 90% with at least 30 seconds active. Completion means reaching the end. Trend lines show daily values. Rates change in percentage points.'));
      results.append(presence,cards,definitions);
      results.append(behavior?briefing(behavior,navigate):note("Detailed behavior reports unavailable. Refresh to retry."));
      results.append(findings(daily??r,prior,lib,extra),traffic,engagement);
      if(summary) results.append(weekly(summary,week));
      void refreshLive(); timer=window.setInterval(()=>void refreshLive(),45000);
    } else if (selected==='Daily') {
      results.append(dailyReport(client,daily??r,lib?.posts??[]));
      if(behavior) results.append(shifts(behavior));
      results.append(extra?hours(extra):unavailable(),weekdays(days));
    } else if (selected==='Content') {
      const detail=element('div',undefined,'analytics-article-focus');
      function inspect(a:ArticleRow){
        if(!client) return;
        const card=focusArticle(client,a,lib,days,extra);
        detail.replaceChildren(card);card.focus({preventScroll:true});card.scrollIntoView({block:'start'});
      }
      const articles=articleTable(client,range,inspect); disposeContent=articles.dispose;
      results.append(detail);
      if(lib) results.append(highlights(lib,extra,inspect));
      const time=element('div'), group=element('div',undefined,'analytics-controls');
      const label=element('label','Rank pages by'), select=element('select');
      select.add(new Option('Total active time','total')); select.add(new Option('Average active time','average'));
      label.append(select); group.append(label);
      function rank() {
        const average=select.value==='average';
        const rows=(average ? r.time_average : r.time_total).map(p=>{
          const value=average?p.average:p.total; return {label:pageLabel(p),value,display:secondsLabel(value)};
        });
        time.replaceChildren(bars('Where readers spend time',rows,'Active seconds'));
        time.querySelector('.analytics-section-head')!.after(group);
      }
      select.addEventListener('change',()=>{ rank(); select.focus(); }); rank();
      const depth=bars('Scroll drop-off',r.depth.map(d=>({label:'Reached '+d.level+'%',value:d.reached,
        display:ratio(d.reached,r.funnel.views)+' · '+d.reached.toLocaleString()+' views'})),'Article views',r.funnel.views);
      depth.append(note('Share of article views that reached each point in the article body.'));
      results.append(articles.root);
      if (r.page_activity) {
        const destinations = ['Email','GitHub','LinkedIn','Telegram','Instagram','YouTube','Other'];
        const beforeTracking=behavior && range.end<behavior.page_since;
        const activity = tableBlock('Page activity',
          ['Page','Views',...destinations.map(name=>name+' clicks'),'Signups'],
          r.page_activity.map(page=>[page.label,page.views,...destinations.map(name=>page.clicks[name]??(beforeTracking && page.page!=='article'?'—':0)),beforeTracking && page.page!=='article'?'—':page.signups]));
        activity.append(note('Outbound clicks include profile, contact and sharing links. Signups count visits that led to a new subscription, grouped by visit date.'));
        if(behavior && range.start<=behavior.page_since) activity.append(note('Site-wide clicks and signup attribution started '+formatDate(behavior.page_since)+' UTC. Earlier measurements cover article bodies only.'));
        results.append(activity);
      }
      results.append(time,depth);
    } else if (selected==='Readers') {
      if(behavior) results.append(...journeys(behavior));
      const pair=element('div',undefined,'analytics-pair');
      const countries=new Intl.DisplayNames(undefined,{type:'region'});
      const regions=(r.breakdowns.countries ?? []).map(row=>({...row,label:/^[A-Z]{2}$/.test(row.label)? countries.of(row.label) ?? row.label : row.label}));
      pair.append(bars('Devices',r.breakdowns.devices ?? [],'Views'),bars('Browsers',r.breakdowns.browsers ?? [],'Views'));
      const audience=bars('New and returning browsers',[{label:'New',value:r.audience.new},{label:'Returning',value:r.audience.returning}],'Browsers');
      audience.append(note('Returning browsers were first seen before this reporting period.'));
      results.append(audience,...(extra?loyalty(extra):[unavailable()]),pair,bars('Countries',regions,'Views'),coverage());
      if(extra) results.append(hours(extra));
    } else if (selected==='Sources') {
      if(behavior) results.append(shifts(behavior,true));
      const values=(rows:{label:string;value:number}[]=[])=>rows.map(item=>[item.label,item.value]);
      const headings=['Article','Destination host','Link in article','Clicks'];
      const linkRows=(links:Report['links'])=>links.map(l=>[l.article,l.destination,l.link_number ?? '—',l.clicks]);
      const details=element('details');
      const allLinks=element('div');
      details.append(element('summary','All article links, including internal links'),allLinks);
      let loaded=false, loading=false;
      details.addEventListener('toggle',async ()=>{
        if (!details.open || loaded || loading || !client) return;
        loading=true; allLinks.replaceChildren(note('Loading links…'));
        try {
          const {data,error}=await client.rpc('rb_analytics_article_links',{p_start:range.start,p_end:range.end});
          if (error) throw error;
          if (details.isConnected) allLinks.replaceChildren(tableBlock('All article links',headings,linkRows(data)));
          loaded=true;
        } catch { allLinks.replaceChildren(note('Could not load links. Close and reopen to retry.')); }
        finally { loading=false; }
      });
      results.append(bars('Traffic channels',r.breakdowns.channels ?? [],'Views'),
        extra?quality(extra,'channel','Traffic quality'):unavailable(),
        note('Completion uses article views. Follow rate uses measured article visits. Quick visits have under 10 active seconds.'),
        tableBlock('Top referring hosts',['Source','Views'],values(r.breakdowns.hosts)),
        tableBlock('UTM campaigns',['Campaign','Views'],values(r.breakdowns.campaigns)),
        tableBlock('Top outbound links',headings,linkRows(r.links)),details,coverage());
    } else if(selected==='Engagement'){
      if(behavior) results.append(heatmap(behavior));
      const views=r.funnel.views;
      results.append(bars('Reading funnel',[{label:'Article opened',value:views,display:views.toLocaleString()},
        ...r.depth.map(d=>({label:'Reached '+d.level+'%',value:d.reached,display:d.reached+' · '+ratio(d.reached,views)}))],'Article views',views),
        note(ratio(completion(r),views)+' completion · '+ratio(r.funnel.confirmed,r.funnel.eligible)+' of measured article visits converted. A follow can happen before completion.'),
        trendChart('Likes and comments',days,['likes','comments'],['Likes','Comments']));
      if(extra){
        results.append(quality(extra,'total','Reading quality'),quality(extra,'device','Reading by device'),
          tableBlock('What readers opened next',['Article','Next article','Transitions'],extra.paths.map(p=>[p.origin,p.destination,p.transitions])),
          note('Consecutive different articles opened by the same browser within 30 minutes. These are inferred paths, not verified link clicks.'));
      } else results.append(unavailable());
      results.append(action('Explore link clicks',()=>navigate('Sources')));
    } else if(selected==='Publishing'){
      if(lib) results.append(...publishing(lib,days,extra));
      else results.append(note('Could not load published articles. Refresh to try again.'));
      if(extra) results.append(quality(extra,'section','Page types'));
    } else {
      if(behavior) results.append(conversion(behavior));
      const f=r.funnel, mail=r.newsletter;
      const funnel=tableBlock('Topic follow funnel',['Stage','Article visits','From previous step','From article view'],[
        ['Article view',f.eligible,'—',ratio(f.eligible,f.eligible)],
        ['Follow by email',f.signups,ratio(f.signups,f.eligible),ratio(f.signups,f.eligible)],
        ['Follow activated',f.confirmed,ratio(f.confirmed,f.signups),ratio(f.confirmed,f.eligible)],
      ]);
      funnel.append(note('Each measured article visit counts once per stage. A confirmation stays with the original visit, even if it happens later.'));
      const delivery=tableBlock('Email delivery',['Measure','Count'],[
        ['Provider-accepted sends in period',mail.accepted],['Queued or retrying now',mail.queued],
        ['Attempt limit reached · unsent now',mail.exhausted],['Active followers now',mail.total],
      ]);
      delivery.append(note('Accepted sends count messages the email provider accepted. Inbox delivery receipts are unavailable.'));
      results.append(metricCards(r).querySelector('[data-metric=subscribers]')!,funnel,delivery,coverage());
      if(extra) results.append(tableBlock('Daily follows',['Date','New followers'],extra.daily.slice().reverse().map(d=>[d.day,d.subscribers])));
    }
  }
  function updateDates() {
    const start=Date.parse(range.start), span=Date.parse(range.end)-start+dayMillis;
    byId('analytics-dates').textContent=formatDate(range.start)+' – '+formatDate(range.end)+' · UTC';
    status.textContent=(selected==='Daily' ? 'Select a date to compare days.' :
      'Compared with '+formatDate(isoDay(start-span))+' – '+formatDate(isoDay(start-dayMillis))+'.')+
      (range.end===isoDay(Date.now())?' Today is incomplete.':'');
  }
  async function load(restoreBucketFocus=false) {
    const generation=++version;
    disposeContent?.(); disposeContent=undefined; stopLive(); report=null;
    updateDates(); status.textContent='Loading analytics…'; section.setAttribute('aria-busy','true');
    results.replaceChildren(...[1,2].map(()=>element('div',undefined,'analytics-skeleton')));
    try {
      if(!client) throw new Error();
      const start=Date.parse(range.start),span=Date.parse(range.end)-start+dayMillis;
      const monday=Date.now()-(new Date().getUTCDay()+6)%7*dayMillis;
      week={start:isoDay(monday-7*dayMillis),end:isoDay(monday-dayMillis)};
      const fetchReport=async (dates:DateRange,group='day'):Promise<Report|null>=>{
        if(dates.start<'2000-01-01') return null;
        const {data,error}=await client.rpc('rb_analytics_report',{p_start:dates.start,p_end:dates.end,p_bucket:group});
        return error?null:data;
      };
      const regroup=restoreBucketFocus && daily;
      if(!regroup){
        const [main,articles,details,previous,weeklyData,patterns]=await Promise.all([
          fetchReport(range),library(client,range).catch(()=>null),
          client.rpc('rb_reader_insights',{p_start:range.start,p_end:range.end}),
          fetchReport({start:isoDay(start-span),end:isoDay(start-dayMillis)}),fetchReport(week),
          client.rpc('rb_behavior_report',{p_start:range.start,p_end:range.end})]);
        if (generation!==version) return;
        if (!main) throw new Error();
        behavior=patterns.data??null;
        daily=main;lib=articles;extra=details.data??undefined;prior=previous;summary=weeklyData;
      }
      const grouped=bucket==='day'?daily:await fetchReport(range,bucket);
      if (generation!==version) return;
      if (!grouped) throw new Error();
      report=grouped; updateDates(); render();
      if (restoreBucketFocus) document.getElementById('analytics-bucket')?.focus();
    } catch {
      if (generation!==version) return;
      results.replaceChildren(); status.textContent='Could not load analytics. Use Refresh to try again.';
    } finally { if (generation===version) section.setAttribute('aria-busy','false'); }
  }
  function selectTab(tab:HTMLButtonElement) {
    selected=tab.dataset.section!;
    for (const button of tabs) { button.tabIndex=button===tab?0:-1; button.setAttribute('aria-selected',String(button===tab)); }
    section.setAttribute('aria-labelledby',tab.id);
    if (report) { updateDates(); render(); }
  }
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>selectTab(tab));
    tab.addEventListener('keydown',event=>{
      const index=event.key==='ArrowRight'?(i+1)%tabs.length:event.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:
        event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
      if (index>=0) { event.preventDefault(); tabs[index].focus(); selectTab(tabs[index]); }
    });
  });
  function show(open:boolean) {
    version++; stopLive(); disposeContent?.(); disposeContent=undefined; report=null;
    panel.hidden=!open; byId('editor-pane').hidden=open; workspace.dataset.view=open?'analytics':'editor';
    byId('writing-view').setAttribute('aria-pressed',String(!open)); byId('analytics-view').setAttribute('aria-pressed',String(open));
    if (open) {
      if (period.value!=='custom') range=preset(Number(period.value));
      void load();
    } else { results.replaceChildren(); status.textContent=''; }
  }
  byId('analytics-view').addEventListener('click',()=>show(true));
  for (const id of ['writing-view','draft-list','new-draft']) byId(id).addEventListener('click',()=>show(false));
  byId('analytics-refresh').addEventListener('click',()=>{
    if(period.value!=='custom') range=preset(Number(period.value));
    void load();
  });
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) void refreshLive(); });
  period.addEventListener('change',()=>{
    form.hidden=period.value!=='custom';
    if (!form.hidden) {
      from.value=range.start; through.value=range.end; from.max=through.max=isoDay(Date.now());
      through.setCustomValidity(''); from.focus(); return;
    }
    range=preset(Number(period.value)); void load();
  });
  form.addEventListener('input',()=>through.setCustomValidity(''));
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const days=(Date.parse(through.value)-Date.parse(from.value))/dayMillis+1;
    if (!(days>=1 && days<=365)) { through.setCustomValidity('Choose a range of 1 to 365 days.'); through.reportValidity(); return; }
    range={start:from.value,end:through.value}; void load();
  });
  return ()=>show(false);
}
