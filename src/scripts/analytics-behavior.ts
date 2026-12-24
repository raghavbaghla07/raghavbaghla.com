import { action, bars, block, element, note, tableBlock, trendChart } from './analytics-charts';
import { formatDate, isoDay, ratio } from '../lib/analytics-report';

type Day = {
  day:string; views:number; previous:number; baseline:number; spike:boolean;
  browsers:number; returning_count:number;
  driver:{host:string;views:number;previous:number}|null;
  surge:{host:string;views:number;baseline:number}|null;
};
export type Behavior = {
  page_since:string;
  days:Day[];
  pages:{label:string;entries:number;views:number;onward:number;exits:number}[];
  moves:{origin:string;destination:string;transitions:number}[];
  heat:{label:string;views:number;reached:number[]}[];
  funnel:[number,number,number];
};

function driver(d:Day) {
  const s=d.driver;
  return s ? s.host+' · '+s.previous+' → '+s.views : 'No net change';
}
function signed(n:number){return (n>0?'+':'')+n;}

export function briefing(b:Behavior, navigate:(tab:string)=>void) {
  const today=isoDay(Date.now());
  const d=b.days.filter(day=>day.day<today).at(-1);
  const {root,header}=block(d?'Daily brief · '+formatDate(d.day):'Today so far');
  root.classList.add('behavior-brief');
  header.append(action('Explore days',()=>navigate('Daily')));
  const latest=d??b.days.at(-1);
  if(!latest) return root;
  root.append(element('strong',latest.views+' views · '+latest.browsers+' browsers · '+latest.returning_count+' returning'));
  if(!d) root.append(note('Today is incomplete. Day-over-day comparisons resume at midnight UTC.'));
  else {
    root.append(note(signed(d.views-d.previous)+' views versus the day before. Seven-day average: '+d.baseline+'.'));
    if(d.driver) root.append(note('Largest source change in the same direction: '+driver(d)+'.'));
  }
  const list=element('div',undefined,'behavior-actions');
  const add=(title:string,copy:string,tab:string)=>{
    const item=element('div');
    item.append(element('strong',title),note(copy),action('Open '+tab,()=>navigate(tab)));
    list.append(item);
  };
  const spike=b.days.filter(x=>x.spike).sort((a,c)=>c.views-a.views)[0];
  if(spike?.surge) add('Check the traffic spike',formatDate(spike.day)+' had '+spike.views+' views. '+spike.surge.host+' rose from '+spike.surge.baseline+' per day to '+spike.surge.views+'. Check what you shared that day.','Sources');
  const exit=b.pages.filter(p=>p.exits>=10&&p.exits>=p.views*.5).sort((a,c)=>c.exits-a.exits)[0];
  if(exit) add('Test a next step',exit.label+' was the last tracked page on '+exit.exits+' of '+exit.views+' views. Try a related link and compare onward views next week.','Readers');
  const drop=b.heat.filter(h=>h.views>=10).flatMap(h=>h.reached.map((n,i)=>({h,i,lost:(i?h.reached[i-1]:h.views)-n}))).sort((a,c)=>c.lost-a.lost)[0];
  if(drop?.lost>=3) add('Review a reading drop',drop.h.label+' lost '+drop.lost+' views between '+drop.i*10+'% and '+(drop.i+1)*10+'% scroll depth. Check that section on mobile.','Engagement');
  const [,readers,followers]=b.funnel;
  if(readers>=10&&!followers) add('Review the subscription prompt',readers+' browsers opened an article and none had an attributed signup afterward. Check the prompt and attribution coverage.','Growth');
  if(list.children.length) root.append(list);
  else root.append(note('There is too little evidence for a specific recommendation in this range.'));
  return root;
}

export function shifts(b:Behavior,spikes=false) {
  const days=b.days.filter(d=>d.day<isoDay(Date.now())&&(!spikes||d.spike)).reverse();
  const report=tableBlock(spikes?'Traffic spikes':'What changed each day',
    spikes?['Date','Views','Prior 7-day avg.','Largest source increase','Avg. → views']:['Date','Views','Change','Prior 7-day avg.','Largest source change'],
    days.map(d=>spikes?[d.day,d.views,d.baseline,d.surge?.host??'—',d.surge?d.surge.baseline+' → '+d.surge.views:'—']:
      [d.day,d.views,signed(d.views-d.previous),d.baseline,driver(d)]));
  report.append(note((spikes?'Spikes exceed the prior week’s daily mean by at least 10 views, 50% and two standard deviations. ':'Compared with the preceding UTC day. ')+
    'Only complete days. Referrers describe observed changes, not proven causes. Direct means no referrer. Days without records count as zero.'));
  return report;
}

export function journeys(b:Behavior) {
  const stops=tableBlock('Where visits start and end',['Page','Entries','Views','Continued','Exits','Exit share'],
    b.pages.map(p=>[p.label,p.entries,p.views,p.onward,p.exits,ratio(p.exits,p.views)]));
  stops.append(note('Top 100 pages. A new journey starts after 30 minutes between tracked page opens in one browser. Recent visits may still be open. Untracked pages and multiple tabs can affect inferred exits.'));
  const moves=tableBlock('Next page',['From','To','Transitions'],b.moves.map(m=>[m.origin,m.destination,m.transitions]));
  moves.append(note('Top 50 consecutive page pairs within 30 minutes, including reloads. Counted by the first page’s date.'));
  const trend=trendChart('Daily reader loyalty',b.days.map(d=>({day:d.day,fresh:d.browsers-d.returning_count,repeat:d.returning_count})),
    ['fresh','repeat'],['First seen','Returning']);
  trend.append(note('Returning means seen on an earlier UTC day, including earlier in this range. Each browser counts once per day.'));
  return [trend,stops,moves];
}

export function heatmap(b:Behavior) {
  const heat=tableBlock('Article scroll heatmap',['Article','Views',...Array.from({length:10},(_,i)=>(i+1)*10+'%')],
    b.heat.map(h=>[h.label,h.views,...h.reached.map(n=>ratio(n,h.views))]));
  heat.classList.add('depth-heat');
  heat.querySelectorAll('tbody tr').forEach((row,i)=>{
    const h=b.heat[i];
    row.querySelectorAll('td').forEach((cell,j)=>{
      if(j<2)return;
      const n=h.reached[j-2],lost=(j===2?h.views:h.reached[j-3])-n;
      cell.style.backgroundColor='hsl(166 56% '+(10+20*n/h.views)+'%)';
      cell.title=n+' of '+h.views+' views reached '+(j-1)*10+'% · '+lost+' lost since previous step';
      cell.setAttribute('aria-label',cell.title);
    });
  });
  heat.append(note('Brighter cells mean more views reached that depth. Hover for counts. Scrolling measures exposure, not reading time or intent.'));
  return heat;
}

export function conversion(b:Behavior) {
  const [visitors,readers,followers]=b.funnel;
  const chart=bars('Visitor to subscriber',['Visitors','Opened an article','Attributed signup'].map((label,i)=>({
    label,value:b.funnel[i],display:b.funnel[i]+' · '+ratio(b.funnel[i],visitors)
  })),'Browsers',visitors);
  chart.append(note(ratio(readers,visitors)+' opened an article. '+ratio(followers,readers)+' of those readers subscribed on that visit or a later visit in this period. Counts distinct browsers. Unattributed signups are excluded.'));
  return chart;
}
