import type {SupabaseClient} from '@supabase/supabase-js';
import {anomaly,completion,weekdayPattern,type Insights,type Library,type Post} from '../lib/analytics-insights';
import {changeLabel,dayMillis,displayMetric,formatDate,isoDay,metrics,ratio,secondsLabel,type ArticleRow,type DateRange,type Report,type Trend} from '../lib/analytics-report';
import {action,bars,block,element,note,tableBlock} from './analytics-charts';

export async function library(client:SupabaseClient,range:DateRange):Promise<Library> {
  const start=Date.parse(range.start),span=Date.parse(range.end)-start+dayMillis;
  async function articles(first:string,last:string){
    const rows:ArticleRow[]=[];
    if(last<'2000-01-01') return rows;
    for(;;){
      const {data,error}=await client.rpc('rb_analytics_content',{p_start:first<'2000-01-01'?'2000-01-01':first,p_end:last,
        p_search:'',p_sort:'views',p_desc:true,p_offset:rows.length});
      if(error) throw error;
      rows.push(...data.rows);
      if(!data.rows.length || rows.length>=data.total) return rows;
    }
  }
  async function published(){
    const posts:Post[]=[];
    for(;;){
      const {data,error}=await client.from('rb_posts').select('id,title,published_at,body,tags:article->tags,collection:article->>collection').order('id').range(posts.length,posts.length+99);
      if(error) throw error;
      posts.push(...data.map(p=>({...p,article:{tags:Array.isArray(p.tags)?p.tags.filter(t=>typeof t==='string'):[],collection:p.collection??undefined}})));
      if(data.length<100) return posts;
    }
  }
  const [current,previous,posts]=await Promise.all([articles(range.start,range.end),articles(isoDay(start-span),isoDay(start-dayMillis)),published()]);
  return {current,previous,posts};
}

export function findings(r:Report,prior:Report|null,lib:Library|null,extra?:Insights){
  const {root}=block('What changed');
  const list=element('ul',undefined,'analytics-findings');
  const add=(title:string,body:string)=>{
    const item=element('li');
    item.append(element('strong',title),note(body));list.append(item);
  };
  const m=r.metrics.current,p=r.metrics.previous;
  const spike=anomaly(r.trend,isoDay(Date.now()));
  if(spike) add('Unusual traffic on '+formatDate(spike.last.day),spike.last.views+' views compared with a daily average of '+spike.mean+' over the previous week.');
  const peak=r.trend.reduce((best,d)=>d.views>best.views?d:best,r.trend[0]);
  if(peak?.views && r.trend.length>1 && peak.day!==spike?.last.day)
    add('Busiest day · '+formatDate(peak.day),peak.views+' views from '+peak.uniques+' browsers. That day accounted for '+ratio(peak.views,m.views??0)+' of traffic.');
  const channels=r.breakdowns.channels??[];
  const changes=channels.map(c=>({...c,delta:c.value-(prior?.breakdowns.channels?.find(b=>b.label===c.label)?.value??0)}));
  const top=changes.sort((a,b)=>b.delta-a.delta)[0];
  if(prior && p.views && top?.delta>0) add(top.label+' gained the most traffic',top.delta+' more views than the previous period. It accounted for '+ratio(top.value,m.views??0)+' of current traffic.');
  else if(channels.length) add(channels[0].label+' led traffic',channels[0].value+' views · '+ratio(channels[0].value,m.views??0)+' of all views.');
  const winner=lib?.current.filter(a=>a.subscribers).sort((a,b)=>b.subscribers!-a.subscribers!)[0];
  if(winner) add('Top source of follows',winner.title+' accounted for '+winner.subscribers+' of '+m.subscribers+' new follows.');
  const rising=lib?.current.find(a=>a.views!>=10 && lib.previous.some(b=>b.id===a.id && b.views!*2<=a.views!) &&
    lib.posts.some(post=>post.id===a.id && post.published_at.slice(0,10)<r.trend[0]?.day));
  if(rising) add('An older article picked up traffic',rising.title+' received '+rising.views+' views, up from '+lib?.previous.find(b=>b.id===rising.id)?.views+'.');
  const devices=extra?.quality.filter(q=>q.dimension==='device' && q.articles>=20).sort((a,b)=>b.finished/b.articles-a.finished/a.articles);
  if(devices && devices.length>1 && devices[0].finished/devices[0].articles-devices.at(-1)!.finished/devices.at(-1)!.articles>=.1)
    add('Completion varies by device',[devices[0],devices.at(-1)!].map(q=>q.label+' · '+ratio(q.finished,q.articles)).join(' vs. '));
  if(r.funnel.views) add('Reading depth',ratio(completion(r),r.funnel.views)+' reached the end. '+ratio(r.audience.returning,r.audience.new+r.audience.returning)+' of browsers had visited before this period.');
  if(!list.children.length) root.append(note('No activity yet. Try a longer reporting period.'));
  if(m.views || p.views) root.append(note(p.views?(m.views??0).toLocaleString()+' views compared with '+p.views.toLocaleString()+' previously.':'No views were recorded in the previous period. Growth rates need a baseline.'));
  root.append(list);
  return root;
}

export function weekly(r:Report,range:DateRange){
  const report=tableBlock('Weekly report · '+formatDate(range.start)+' – '+formatDate(range.end),
    ['Metric','Last full week','Week before','Change'],metrics.map(([key,label])=>[label,displayMetric(key,r.metrics.current[key]),
      displayMetric(key,r.metrics.previous[key]),changeLabel(r.metrics.current[key],r.metrics.previous[key])]));
  report.append(note('Updates each Monday in UTC. Independent of the selected reporting period.'));
  return report;
}

export function calendar(days:Trend[],posts:Post[],choose:(index:number)=>void){
  const {root,header}=block('Daily traffic');
  const grid=element('div',undefined,'analytics-calendar');
  const info=note(''); info.setAttribute('aria-live','polite');
  const counts=days.map(d=>posts.filter(p=>p.published_at.slice(0,10)===d.day));
  const values=days.map(d=>d.views);
  const max=Math.max(1,...values);
  header.append(note('Lighter cells mean more views. A dot marks publication.'));
  const weeks=Math.ceil((days.length+(new Date(days[0].day).getUTCDay()+6)%7)/7);
  grid.style.setProperty('--weeks',String(weeks));
  for (const day of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']) grid.append(element('span',day));
  const fmt=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',timeZone:'UTC'});
  days.forEach((d,i)=>{
    const text=fmt.format(new Date(d.day))+' · '+d.views+' views · '+d.uniques+' browsers'+counts[i].map(p=>' · '+p.title).join('');
    const boundary=i===0||d.day.endsWith('-01');
    const cell=action(boundary?fmt.format(new Date(d.day)):String(Number(d.day.slice(-2))),()=>{info.textContent=text;choose(i)});
    cell.title=text;cell.setAttribute('aria-label',text);
    cell.addEventListener('pointerenter',()=>info.textContent=text);
    cell.addEventListener('focus',()=>info.textContent=text);
    cell.style.gridRow=String((new Date(d.day).getUTCDay()+6)%7+1);
    cell.style.setProperty('--heat',String(Math.sqrt(values[i]/max)));
    if(counts[i].length) cell.classList.add('published');
    if(Math.sqrt(values[i]/max)>.48) cell.classList.add('bright');
    grid.append(cell);
  });
  const wrap=element('div',undefined,'analytics-scroll');
  wrap.append(grid);root.append(wrap,info); info.textContent='Select a day for details.';
  return root;
}

export function quality(extra:Insights,dimension:string,title:string){
  return tableBlock(title,['Group','Browsers','Views','Avg. active','Under 10s','Completion','Follow rate'],
    extra.quality.filter(q=>q.dimension===dimension).map(q=>[q.label,q.browsers,q.views,secondsLabel(q.seconds),
      ratio(q.quick,q.views),ratio(q.finished,q.articles),ratio(q.follows,q.eligible)]));
}
export function hours(extra:Insights){
  const {root,header}=block('When readers visit');
  const zone=element('select');zone.setAttribute('aria-label','Hour display time zone');
  zone.add(new Option('UTC','UTC'));zone.add(new Option('IST','Asia/Kolkata'));
  const graph=element('div',undefined,'analytics-hours');
  const legend=note('');
  function draw(){
    const values=Array.from({length:24},(_,i)=>extra.hours.find(h=>h.zone===zone.value && h.hour_of_day===i)?.views??0);
    const peak=Math.max(...values);
    graph.replaceChildren(...values.map((v,i)=>{
      const label=String(i).padStart(2,'0')+':00 · '+v+' views';
      const col=action(String(i),()=>legend.textContent=label);
      col.title=label; col.setAttribute('aria-label',label);
      col.style.setProperty('--height',(peak?100*v/peak:0)+'%');
      col.onfocus=col.onpointerenter=()=>legend.textContent=label;
      return col;
    }));
    legend.textContent=peak?'Peak hour · '+String(values.indexOf(peak)).padStart(2,'0')+':00 · '+peak+' views':'No visits in this period.';
  }
  zone.onchange=draw;draw();header.append(zone);
  root.append(graph,legend,note('Hours use the selected time zone. Reporting dates stay in UTC.'));
  if(extra.today || extra.yesterday) root.append(note('Today so far · '+extra.today+' views vs. '+extra.yesterday+' yesterday at the same UTC time.'));
  return root;
}
export function loyalty(extra:Insights){
  const freq=bars('Days active per browser',['One day','2–4 days','5+ days'].map((label,i)=>({label,value:extra.frequency[i]})),'Browsers');
  freq.append(note('Distinct articles per browser · '+(extra.articles_per_browser??'—')));
  const cohort=tableBlock('New readers who came back',['Within','Eligible browsers','Returned','Return rate'],
    extra.retention.map(r=>[r.n+' days',r.eligible,r.returned,ratio(r.returned,r.eligible)]));
  cohort.append(note('First seen in the selected period and observed for the full window. A return must be on a later UTC day.'));
  return [freq,cohort];
}
export function weekdays(days:Trend[]){
  const groups=weekdayPattern(days,isoDay(Date.now()));
  const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const ranked=groups.sort((a,b)=>b.average-a.average);
  const chart=bars('Average views by weekday',ranked.filter(g=>g.count).map(g=>({label:names[g.weekday],value:g.average,display:g.average+' · '+g.count+' days'})),'Views per day');
  chart.append(note(groups.every(g=>g.count>=4)&&ranked[0].average>ranked[1].average?
    names[ranked[0].weekday]+' had the highest daily average.':'A weekday recommendation needs four full weeks and a clear leader.'));
  return chart;
}
