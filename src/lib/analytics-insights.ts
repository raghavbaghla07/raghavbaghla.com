import type { ArticleRow, Report, Trend } from './analytics-report';

export type Quality={dimension:string;label:string;views:number;browsers:number;seconds:number;articles:number;finished:number;quick:number;eligible:number;follows:number};
export type Insights={
  quality:Quality[];frequency:number[];articles_per_browser:number|null;
  retention:{n:number;eligible:number;returned:number}[];
  paths:{origin:string;destination:string;transitions:number}[];
  hours:{zone:string;hour_of_day:number;views:number}[];today:number;yesterday:number;
  launch:{id:string;first_day:number;first_week:number;first_month:number}[];
  daily:{day:string;average:number|null;rate:number|null;subscribers:number}[];
  article_days:{day:string;post_id:string;views:number}[];
};
export type Post={id:string;title:string;published_at:string;body:string;article?:{tags?:string[];collection?:string}};
export type Library={posts:Post[];current:ArticleRow[];previous:ArticleRow[]};
export function signals({current,previous}:Library,detail?:Insights){
  const active=current.filter(a=>a.views);
  const prior=new Map(previous.map(a=>[a.id,a.views ?? 0]));
  const best=(rows:ArticleRow[],score:(a:ArticleRow)=>number)=>rows.slice().sort((a,b)=>score(b)-score(a))[0];
  const established=active.filter(a=>a.views!>=10);
  const average=active.reduce((n,a)=>n+a.views!,0)/active.length;
  const decline=(a:ArticleRow)=>(prior.get(a.id)??0)-a.views!;
  const consistent=new Map<string,Set<string>>();
  for (const d of detail?.article_days ?? []) {
    if (!consistent.has(d.post_id)) consistent.set(d.post_id,new Set());
    consistent.get(d.post_id)!.add(d.day.slice(0,7));
  }
  return [
    ['Most read',best(active,a=>a.views!)],
    ['Highest good-read rate',best(established,a=>a.rate??0)],
    ['Most follows per view',best(established.filter(a=>a.subscribers),a=>a.subscribers!/a.views!)],
    ['Hidden gem',best(established.filter(a=>a.views!<average && (a.rate??0)>=50),a=>a.rate!)],
    ['Losing momentum',best(current.filter(a=>decline(a)>=10 && decline(a)>=(prior.get(a.id)??0)*.25),decline)],
    ['Evergreen',best(active.filter(a=>(consistent.get(a.id)?.size??0)>=3),a=>a.views!)],
  ] as const;
}

export function anomaly(days:Trend[],today:string){
  const complete=days.filter(d=>d.day<today).slice(-8);
  if(complete.length<8) return;
  const last=complete.pop()!;
  const mean=complete.reduce((sum,d)=>sum+d.views,0)/7;
  const spread=Math.sqrt(complete.reduce((s,d)=>s+(d.views-mean)**2,0)/7);
  if(Math.abs(last.views-mean)>=Math.max(10,2*spread,mean*.5))
    return {last,mean:Math.round(mean)};
}

export function completion(r:Report) {
  return r.depth.find(d=>d.level===100)?.reached ?? 0;
}
export function weekdayPattern(days:Trend[],today:string){
  const groups=Array.from({length:7},(_,weekday)=>({weekday,views:0,count:0}));
  for (const day of days) if(day.day<today){
    const group=groups[new Date(day.day).getUTCDay()];
    group.views+=day.views; group.count++;
  }
  return groups.map(g=>({...g,average:g.count?Number((g.views/g.count).toFixed(1)):0}));
}
