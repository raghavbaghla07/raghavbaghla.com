import {articleStats} from '../lib/article';
import {signals,type Insights,type Library,type Post} from '../lib/analytics-insights';
import {dayMillis,displayMetric,formatDate,isoDay,ratio,secondsLabel,type ArticleRow,type Trend} from '../lib/analytics-report';
import {action,bars,block,element,note,tableBlock} from './analytics-charts';
import {weekdays} from './analytics-explorer';
import {publishingHeatmap} from './publishing-heatmap';
import type {SupabaseClient} from '@supabase/supabase-js';

function postDay(post:Post){return isoDay(Date.parse(post.published_at))}
function launchWindow(post:Post,extra:Insights){
  const launch=extra.launch.find(l=>l.id===post.id);
  if(!launch) return note('No launch history available.');
  const elapsed=(Date.now()-Date.parse(post.published_at))/dayMillis;
  return tableBlock('Views since publication',['Window','Cumulative views','Status'],
    [1,7,30].map((n,i)=>[n===1?'First 24 hours':'First '+n+' days',[launch.first_day,launch.first_week,launch.first_month][i],elapsed<n?'In progress':'Complete']));
}
// The older report only has calendar dates. Never label those as elapsed 24-hour windows.
function calendarLaunch(client:SupabaseClient,post:Post){
  const target=element('div');
  async function load(){
    target.replaceChildren(note('Loading launch dates…'));
    try{
      const start=postDay(post),today=isoDay(Date.now());
      const rows=await Promise.all([1,7,30].map(async n=>{
        const end=isoDay(Date.parse(start)+(n-1)*dayMillis);
        const {data,error}=await client.rpc('rb_analytics_content',{p_start:start,p_end:end>today?today:end,
          p_search:post.title.slice(0,150),p_sort:'views',p_desc:true,p_offset:0});
        if(error) throw error;
        const row=data.rows.find((r:ArticleRow)=>r.id===post.id);
        return [n===1?'Publication day':'First '+n+' dates',row?.views??'—',end>=today?'In progress':'Complete'];
      }));
      const table=tableBlock('Launch by calendar day',['UTC window','Cumulative views','Status'],rows);
      table.append(note('Includes the publication date. Exact elapsed windows require the reader insights database update.'));
      target.replaceChildren(table);
    }catch{target.replaceChildren(action('Retry launch report',load))}
  }
  void load();return target;
}
export function focusArticle(client:SupabaseClient,a:ArticleRow,lib:Library|null,days:Trend[],extra?:Insights){
  const {root,header}=block(a.title);
  const post=lib?.posts.find(p=>p.id===a.id), prior=lib?.previous.find(p=>p.id===a.id);
  const dismiss=action('Close report',()=>root.remove());
  header.append(dismiss);
  const stats=post && articleStats(post.body);
  if(post && stats) root.append(note('Published '+formatDate(postDay(post))+' · '+stats.words+' words · '+stats.minutes+' min estimated read'));
  root.append(tableBlock('Article comparison',['Metric','Selected period','Previous period'],
    (['views','uniques','average','rate','d100','subscribers','likes','comments'] as const).map((k,i)=>[
      ['Views','Browsers','Average active time','Good reads','Completion','Follows','Likes','Comments'][i],displayMetric(k,a[k]),displayMetric(k,prior?.[k]??null)])),
    bars('Reading depth',(['d25','d50','d75','d90','d100'] as const).map(k=>({label:'Reached '+k.slice(1)+'%',value:a[k]??0,display:displayMetric(k,a[k])})),'Percent',100));
  if(extra){
    const counts=new Map(extra.article_days.filter(d=>d.post_id===a.id).map(d=>[d.day,d.views]));
    const series=days.map(d=>({...d,views:counts.get(d.day)??0}));
    root.append(bars('Article views by day',series.filter(d=>d.views).map(d=>({label:formatDate(d.day),value:d.views})),'Views'));
    if(post) root.append(launchWindow(post,extra));
  } else if(post) root.append(calendarLaunch(client,post));
  root.tabIndex=-1;
  return root;
}

export function highlights(lib:Library,extra:Insights|undefined,inspect:(a:ArticleRow)=>void){
  const {root}=block('Articles to watch');
  const list=element('div',undefined,'analytics-findings');
  const grouped=new Map<ArticleRow,string[]>();
  for(const [title,a] of signals(lib,extra)){
    if(!a) continue;
    grouped.set(a,[...grouped.get(a)??[],title]);
  }
  for(const [a,titles] of grouped){
    const title=titles.join(' · ');
    const item=action('',()=>inspect(a));
    item.append(element('small',title),element('strong',a.title),note(a.views+' views · '+displayMetric('rate',a.rate)+' good reads · '+a.subscribers+' follows'));
    list.append(item);
  }
  root.append(list,note(list.children.length?'Rates require 10 views. Hidden gems have below-average traffic and at least 50% good reads. Declines require 10 fewer views and a 25% drop. Evergreen articles had views in at least three calendar months.':'No article views in this period.'));
  return root;
}

export function publishing(lib:Library,days:Trend[],extra?:Insights){
  const {root,header}=block('Publishing rhythm');
  const current=new Map(lib.current.map(a=>[a.id,a]));
  const published=lib.posts.filter(p=>postDay(p)>=days[0].day && postDay(p)<=days[days.length-1].day);
  const active=lib.posts.filter(p=>current.get(p.id)?.views);
  const sum=(posts:Post[])=>posts.reduce((v,p)=>v+(current.get(p.id)?.views??0),0);
  header.append(note(published.length+' published · '+(published.length?(sum(published)/published.length).toFixed(1):'—')+' views per new article in this period'));
  const heatmap=publishingHeatmap(lib.posts,{start:days[0].day,end:days[days.length-1].day});
  function grouped(title:string,labels:(p:Post)=>string[]){
    const groups=new Map<string,Post[]>();
    for(const p of lib.posts) for(const label of new Set(labels(p))){
      if(!groups.has(label)) groups.set(label,[]);
      groups.get(label)!.push(p);
    }
    return tableBlock(title,['Group','Posts','Views','Views / post','Avg. active','Completion','Follows'],
      [...groups].sort((a,b)=>sum(b[1])-sum(a[1])).map(([label,posts])=>{
        const views=sum(posts);
        const total=(key:'average'|'d100'|'subscribers')=>posts.reduce((n,p)=>{
          const a=current.get(p.id);return n+(a?.[key]??0)*(key==='subscribers'?1:a?.views??0);
        },0);
        return [label,posts.length,views,(views/posts.length).toFixed(1),views?secondsLabel(Math.round(total('average')/views)):'—',ratio(total('d100')/100,views),total('subscribers')];
      }));
  }
  const sections=grouped('Articles by section',p=>[p.article?.tags?.includes('Books')?'Bookshelf':p.article?.collection==='learning'?'Notebook':p.article?.collection==='products'?'Things I Use':'Writing']);
  const tags=grouped('Topics',p=>p.article?.tags?.length?p.article.tags:['Untagged']);
  tags.append(note('A post can appear in several topics. Averages use article views as weights.'));
  const length=grouped('Reading length',p=>{
    const minutes=articleStats(p.body).minutes;
    return [minutes<=3?'Short · up to 3 min':minutes<=7?'Medium · 4–7 min':'Long · 8+ min'];
  });
  const before=tableBlock('Site traffic around publication',['Article','Published (UTC)','7 days before','7 days from launch'],
    published.map(p=>{
      const i=days.findIndex(d=>d.day===postDay(p));
      const total=(set:Trend[])=>set.length===7 && set[6].day<isoDay(Date.now())?set.reduce((n,d)=>n+d.views,0):'—';
      return [p.title,postDay(p),total(days.slice(Math.max(0,i-7),i)),total(days.slice(i,i+7))];
    }));
  before.append(note('Full UTC days inside this range. Other events, including overlapping launches, may affect traffic.'));
  root.append(note(active.length+' published articles received views. '+sum(active)+' total views across those articles.'));
  const panels=[heatmap,root,sections,tags,length,before,weekdays(days)];
  if(extra){
    const launch=new Map(extra.launch.map(l=>[l.id,l.first_day]));
    const timing=new Map<string,number[]>();
    for(const post of published){
      const d=new Date(post.published_at);
      if(Date.now()-d.getTime()<dayMillis || !launch.has(post.id)) continue;
      for(const key of [d.toLocaleDateString(undefined,{weekday:'long',timeZone:'UTC'}),String(d.getUTCHours()).padStart(2,'0')+':00 UTC']){
        if(!timing.has(key)) timing.set(key,[]);
        timing.get(key)!.push(launch.get(post.id)!);
      }
    }
    const scores=[...timing].filter(([,v])=>v.length>=3).map(([label,v])=>({label:label+' · '+v.length+' posts',value:Number((v.reduce((a,b)=>a+b,0)/v.length).toFixed(1))})).sort((a,b)=>b.value-a.value);
    const chart=bars('Average first-day views by publishing time',scores,'Views');
    chart.append(note('Only weekdays and hours with at least three complete launches are shown.'));
    panels.push(chart);
  }
  return panels;
}
