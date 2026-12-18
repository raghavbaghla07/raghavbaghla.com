import assert from 'node:assert/strict';
import test from 'node:test';
import { changeLabel, csvText, dailyRows, displayMetric, publishingActivity, ratio } from '../src/lib/analytics-report.ts';

test('publishing activity groups UTC days and counts streaks across leap day',()=>{
  const posts=['2024-02-27','2024-02-28','2024-02-29','2024-03-01T01:00:00+05:30','2024-03-02']
    .map((published_at,i)=>({published_at,title:String(i)}));
  const activity=publishingActivity(posts,{start:'2024-02-28',end:'2024-03-02'});
  assert.deepEqual(activity.days.map(d=>d.articles),[['1'],['2','3'],[],['4']]);
  assert.equal(activity.total,4);
  assert.equal(activity.active,3);
  assert.equal(activity.longest,2);
  assert.equal(publishingActivity([],{start:'2024-01-01',end:'2024-12-31'}).days.length,366);
});
import { anomaly, weekdayPattern } from '../src/lib/analytics-insights.ts';

test('traffic alerts use seven complete days and ignore today',()=>{
  const days=Array.from({length:9},(_,i)=>({day:'2026-01-0'+(i+1),views:i===7?55:i===8?100:20,uniques:1,likes:0,comments:0}));
  assert.equal(anomaly(days,'2026-01-08'),undefined);
  assert.deepEqual(anomaly(days,'2026-01-09'),{last:days[7],mean:20});
  assert.equal(weekdayPattern(days,'2026-01-09').reduce((s,d)=>s+d.count,0),8);
});

test('daily comparisons include quiet days and use complete trailing weeks', () => {
  const rows=dailyRows([14,0,1,2,3,4,5,6].map((views,i)=>({
    day:'2026-01-0'+(i+1),views,uniques:Math.min(views,3),likes:0,comments:0,
  })));
  assert.equal(rows[0].delta,null);
  assert.equal(rows[0].perBrowser,4.67);
  assert.equal(rows[1].perBrowser,null);
  assert.equal(rows[1].delta,-14);
  assert.equal(rows[2].delta,1);
  assert.equal(rows[5].rolling,null);
  assert.equal(rows[6].rolling,4.1);
  assert.equal(rows[7].rolling,3);
});

test('period comparisons distinguish missing data and a zero baseline', () => {
  assert.equal(changeLabel(5,0),'New this period');
  assert.equal(changeLabel(null,30),'No comparison');
  assert.equal(changeLabel(30,20),'+50%');
  assert.equal(changeLabel(0,5),'-100%');
  assert.equal(displayMetric('average',108),'1m 48s');
  assert.equal(displayMetric('rate',null),'—');
  assert.equal(ratio(0,0),'—');
});

test('CSV retains columns and protects spreadsheet formula cells', () => {
  assert.equal(csvText(['Title','Views'],[[' ="a",b',12],['line\n"two"',0]]),
    '\uFEFF"Title","Views"\r\n"\' =""a"",b","12"\r\n"line\n""two""","0"');
});
