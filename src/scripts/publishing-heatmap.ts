import {dayMillis,formatDate,isoDay,publishingActivity,type DateRange} from '../lib/analytics-report';
import type {Post} from '../lib/analytics-insights';
import {action,block,element,note} from './analytics-charts';

export function publishingHeatmap(posts:Post[],selected:DateRange){
  const {root,header}=block('Publishing activity');
  const period=element('select');
  period.setAttribute('aria-label','Publishing calendar period');
  const today=isoDay(Date.now()),year=Number(today.slice(0,4));
  period.add(new Option('Last 365 days','rolling'));
  period.add(new Option('Reporting period','selected'));
  const firstYear=posts.reduce((first,p)=>Math.min(first,new Date(p.published_at).getUTCFullYear()),year);
  for(let y=year;y>=firstYear;y--) period.add(new Option(String(y),String(y)));
  header.append(period);
  const stats=element('div',undefined,'pub-stats');
  const scroll=element('div',undefined,'pub-scroll');
  const grid=element('div',undefined,'pub-grid');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label','Articles published by day. Use arrow keys to explore dates.');
  scroll.append(grid);
  const footer=element('div',undefined,'pub-footer'),legend=element('div',undefined,'pub-legend');
  legend.append('Less');
  for(let n=0;n<=4;n++){
    const swatch=element('i');swatch.dataset.level=String(n);swatch.title=n===4?'4+ articles':n+' published';
    legend.append(swatch);
  }
  legend.append('More');
  const dates=note(''),detail=note('');
  detail.setAttribute('aria-live','polite');
  footer.append(dates,legend);
  root.append(stats,scroll,footer,detail);
  const month=new Intl.DateTimeFormat(undefined,{month:'short',timeZone:'UTC'});
  function draw(){
    const range=period.value==='selected'?selected:period.value==='rolling'?
      {start:isoDay(Date.parse(today)-364*dayMillis),end:today}:
      {start:period.value+'-01-01',end:Number(period.value)===year?today:period.value+'-12-31'};
    const {days,total,active,longest}=publishingActivity(posts,range);
    dates.textContent=formatDate(range.start)+' – '+formatDate(range.end)+' · UTC';
    stats.replaceChildren();
    for(const [n,label] of [[total,'Articles'],[active,'Active days'],[longest,'Longest streak']] as const){
      const stat=element('span');
      stat.append(label,element('strong',n.toLocaleString()+(label==='Longest streak'?(n===1?' day':' days'):'')));
      stats.append(stat);
    }
    grid.replaceChildren();
    const labels=element('div',undefined,'pub-weekdays');
    ['Mon','Wed','Fri','Sun'].forEach((label,i)=>{
      const name=element('span',label);
      name.style.gridRow=String(2+i*2);
      labels.append(name);
    });
    grid.append(labels);
    let chosen=days.findLastIndex(d=>d.articles.length>0);
    if(chosen<0) chosen=days.length-1;
    const buttons:HTMLButtonElement[]=[];
    function select(i:number){
      buttons[chosen].tabIndex=-1;
      buttons[chosen].removeAttribute('aria-current');
      chosen=i;
      buttons[i].tabIndex=0;
      buttons[i].setAttribute('aria-current','date');
      detail.textContent=buttons[i].title;
    }
    let cells=element('div'),weeks=0,months=0;
    days.forEach(({day,articles},i)=>{
      if(!i || day.endsWith('-01')){
        const date=new Date(day);
        const offset=(date.getUTCDay()+6)%7;
        const remaining=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()-date.getUTCDate()+1;
        const columns=Math.max(3,Math.ceil((offset+Math.min(remaining,days.length-i))/7));
        weeks+=columns;months++;
        const group=element('div',undefined,'pub-month');
        const year=range.start.slice(0,4)!==range.end.slice(0,4) && (!i || day.endsWith('-01-01'));
        const label=month.format(date)+(year?' ’'+day.slice(2,4):'');
        cells=element('div',undefined,'pub-cells');
        cells.style.setProperty('--columns',String(columns));
        group.append(element('span',label),cells);
        grid.append(group);
      }
      const button=action('',()=>select(i));
      buttons.push(button);
      button.tabIndex=-1;
      button.title=formatDate(day)+' · '+(articles.length?articles.length+' article'+(articles.length===1?'':'s')+' · '+articles.join(' · '):'No articles published');
      button.setAttribute('aria-label',button.title);
      button.dataset.level=String(Math.min(4,articles.length));
      button.onpointerenter=()=>detail.textContent=button.title;
      button.onpointerleave=()=>detail.textContent=buttons[chosen].title;
      button.onfocus=()=>select(i);
      button.onkeydown=e=>{
        const step:Record<string,number>={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7,Home:-i,End:days.length-1-i};
        if(!Object.hasOwn(step,e.key)) return;
        e.preventDefault();buttons[i+step[e.key]]?.focus();
      };
      if(!cells.childElementCount) button.style.gridRow=String((new Date(day).getUTCDay()+6)%7+1);
      cells.append(button);
    });
    grid.style.setProperty('--weeks',String(weeks));
    grid.style.setProperty('--months',String(months));
    select(chosen);
    requestAnimationFrame(()=>{scroll.scrollLeft=buttons[chosen].offsetLeft-scroll.clientWidth/2});
  }
  period.onchange=draw;draw();
  return root;
}
