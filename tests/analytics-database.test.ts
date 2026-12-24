import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { initializeFixture } from './fixtures/analytics-db.ts';

test('dashboard reports enforce ownership, count distinct browsers, and retain confirmed events', async () => {
  const db = new PGlite();
  const file = (path:string) => readFile(new URL(path,import.meta.url),'utf8');
  try {
    await initializeFixture(db);
    await db.exec(await file('../supabase/tests/analytics-access.sql'));
    await db.exec(await file('./fixtures/seed-analytics.sql'));
    const owner = crypto.randomUUID();
    await db.query('insert into public.rb_studio_owners values ($1)',[owner]);
    await assert.rejects(db.exec('select public.rb_reader_insights(current_date,current_date)'),/Owner access/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await db.exec("set timezone='UTC'; set role authenticated");
    const {rows:[{r}]} = await db.query<{r: {metrics:{current:{views:number;uniques:number;subscribers:number}},trend:{views:number;uniques:number}[],
      depth:{reached:number}[], audience:{new:number;returning:number},funnel:{eligible:number;signups:number;confirmed:number},
      newsletter:{total:number}, breakdowns:{channels:{label:string;value:number}[]}}}>(
      "select public.rb_analytics_report(current_date-29,current_date,'month') r");
    assert.equal(r.trend.reduce((sum,t)=>sum+t.views,0),r.metrics.current.views);
    assert.equal(r.audience.new+r.audience.returning,r.metrics.current.uniques);
    assert.ok(r.metrics.current.uniques < r.metrics.current.views);
    assert.ok(r.depth.every((row,i) => i===0 || row.reached<=r.depth[i-1].reached));
    assert.ok(r.funnel.eligible>=r.funnel.signups && r.funnel.signups>=r.funnel.confirmed && r.funnel.confirmed>0);
    assert.ok(r.breakdowns.channels.some(c=>c.label==='Newsletter'));
    const {rows:[{content}]}=await db.query<{content:{total:number;rows:{title:string;views:number}[]}}>(
      "select public.rb_analytics_content(current_date-29,current_date,'notebook','views',true,0) content");
    assert.equal(content.total,1);
    assert.match(content.rows[0].title,/notebook/);
    await assert.rejects(db.exec("select public.rb_analytics_report(current_date-365,current_date,'day')"),/365/);
    await assert.rejects(db.exec("select public.rb_analytics_report(current_date,current_date,'year')"),/interval/);
    await assert.rejects(db.exec("select public.rb_analytics_content(current_date,current_date,'','title',true,-1)"),/filters/);
    await db.exec('reset role');
    const scalar = async <T>(query:string,args:unknown[]=[]) => (await db.query<{v:T}>(query,args)).rows[0].v;
    const visitor=crypto.randomUUID(), visit=crypto.randomUUID(), click=crypto.randomUUID();
    const post=await scalar<string>('select id v from public.rb_posts limit 1');
    const allLinks=await db.query<{destination:string}>('select * from public.rb_analytics_article_links(current_date-29,current_date)');
    assert.ok(allLinks.rows.some(row=>row.destination==='https://raghavbaghla.com'));
    const outbound=await scalar<{destination:string}[]>("select public.rb_analytics_report(current_date-29,current_date,'day')->'links' v");
    assert.ok(outbound.every(row=>row.destination!=='https://raghavbaghla.com'));
    await db.query(`insert into public.rb_visits(id,visitor,page,post_id,started,seconds,depth,source)
      select gen_random_uuid(),$1,'article',$2,t,seconds,depth,'Direct' from (values
        ('2002-01-05'::date,10,20),('2002-01-07'::date,60,95),('2002-01-08'::date,20,100)) v(t,seconds,depth)`,[visitor,post]);
    const exact=await scalar<{metrics:{current:{views:number;uniques:number;average:number;rate:number};previous:{views:number}},
      trend:{day:string;views:number;uniques:number}[];audience:{new:number;returning:number}}>(
      "select public.rb_analytics_report('2002-01-07','2002-01-08','week') v");
    assert.deepEqual(exact.trend,[{day:'2002-01-07',views:2,uniques:1,likes:0,comments:0}]);
    assert.equal(exact.metrics.current.average,40); assert.equal(exact.metrics.current.rate,50);
    assert.equal(exact.metrics.previous.views,1); assert.deepEqual(exact.audience,{new:0,returning:1});
    const details=await scalar<{daily:unknown[];frequency:number[];quality:{dimension:string;finished:number}[];
      retention:{eligible:number;returned:number}[];hours:{zone:string;hour_of_day:number;views:number}[]}>(
      "select public.rb_reader_insights('2002-01-05','2002-01-08') v");
    assert.equal(details.daily.length,4);
    assert.deepEqual(details.frequency,[0,1,0]);
    assert.equal(details.quality.find(q=>q.dimension==='total')?.finished,1);
    assert.ok(details.retention.every(r=>r.eligible===1 && r.returned===1));
    assert.ok(details.hours.some(h=>h.zone==='Asia/Kolkata' && h.hour_of_day===5 && h.views===3));
    assert.ok(!JSON.stringify(details).includes(visitor));
    for(const page of ['home','books','notebook','archive']){
      await db.query("select public.rb_visit(gen_random_uuid(),$1,$2,null,10,0,'Direct',null,null)",[visitor,page]);
    }
    const pages=await scalar<{page:string;label:string}[]>(
      "select public.rb_analytics_report(current_date,current_date,'day')->'time_total' v");
    for(const [page,label] of Object.entries({home:'Homepage',books:'Bookshelf',notebook:'Notebook',archive:'Writing archive'})){
      assert.equal(pages.find(row=>row.page===page)?.label,label);
    }
    await assert.rejects(db.query("select public.rb_visit(gen_random_uuid(),$1,'studio',null,10,0,'Direct',null,null)",[visitor]),/Invalid measurement/);
    await db.exec('set role service_role');
    const measure = (seconds:number,depth:number) => db.query(
      "select public.rb_measure($1,$2,'article',$3,$4,$5,'google.com',$6,'https://example.org/path?token=private',2,'IN','Mobile','Safari',null,null,true,true)",
      [visit,visitor,post,seconds,depth,click]);
    await measure(45,95); await measure(10,25);
    const token=await scalar<string>("select public.rb_request_attributed_email('new@example.invalid','fixture',$1,$2) v",[visit,visitor]);
    assert.equal(await scalar('select public.rb_confirm_private_email($1,false) v',[token]),true);
    assert.equal(await scalar('select public.rb_confirm_private_email($1,false) v',[token]),true);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select seconds,depth,converted from public.rb_visits where id=$1',[visit])).rows,
      [{seconds:45,depth:95,converted:true}]);
    assert.equal(await scalar('select destination v from public.rb_link_clicks where id=$1',[click]),'https://example.org');
    await db.exec("delete from public.rb_email_subscriptions where email='new@example.invalid'");
    assert.equal(Number(await scalar("select public.rb_analytics_report(current_date-29,current_date,'day')#>>'{metrics,current,subscribers}' v")),r.metrics.current.subscribers+1);
    assert.equal(Number(await scalar("select public.rb_live_browsers() v"))>0,true);
    const privateVisit=crypto.randomUUID();
    await db.exec('set role service_role');
    await db.query("select public.rb_measure($1,$2,'article',$3,10,25,'Direct',null,null,null,null,'Mobile','Other',null,null,true,true)",
      [privateVisit,visitor,post]);
    const privateToken=await scalar<string>("select public.rb_request_attributed_email('private@example.invalid','fixture',$1,$2) v",[privateVisit,visitor]);
    assert.equal(await scalar('select public.rb_confirm_private_email($1,true) v',[privateToken]),true);
    await db.exec('reset role');
    assert.equal(await scalar('select converted v from public.rb_visits where id=$1',[privateVisit]),false);
    assert.equal(await scalar('select origin_visit v from public.rb_email_subscriptions where confirmation=$1',[privateToken]),null);
    assert.equal(await scalar("select public.rb_analytics_report(date '2000-01-05',date '2000-01-05','day')#>'{metrics,current,rate}' v"),null);
  } finally { await db.close(); }
});

test('page activity separates profile clicks and signup attribution from article reports', async () => {
  const db = new PGlite();
  try {
    await initializeFixture(db);
    const visitor = crypto.randomUUID(), owner = crypto.randomUUID();
    await db.query('insert into public.rb_studio_owners values ($1)',[owner]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await db.exec("set timezone='UTC'; set role anon");
    await assert.rejects(db.exec('select * from public.rb_site_clicks'),/permission denied/);
    const visits = new Map<string,string>();
    for (const page of ['home','archive','newsletter','projects','about','resources','resource:reading-journal',
      'notebook','note:average-speed','study','score-calculator','revision-sheet','books']) {
      const id = crypto.randomUUID();
      visits.set(page,id);
      await db.query("select public.rb_visit($1,$2,$3,null,1,0,'Direct',gen_random_uuid(),'GitHub')",[id,visitor,page]);
    }
    const click=crypto.randomUUID();
    for (const who of [visitor, visitor, crypto.randomUUID()]) {
      await db.query("select public.rb_visit($1,$2,'projects',null,1,0,'Direct',$3,'Email')",
        [visits.get('projects'),who,who===visitor?click:crypto.randomUUID()]);
    }
    await assert.rejects(db.query("select public.rb_visit(gen_random_uuid(),$1,'note:private?query',null,1,0,'Direct',null,null)",[visitor]),/Invalid measurement/);
    await db.exec('reset role; set role service_role');
    for (const page of ['archive','newsletter','about']) {
      await db.query("select * from public.rb_follow_afterthoughts_with_welcome($1,'test',$2,$3)",
        [page+'@example.invalid',visits.get(page),visitor]);
    }
    await db.exec('reset role; set role authenticated');
    const report = async () => (await db.query<{r:{page_activity:{page:string;views:number;clicks:Record<string,number>;signups:number}[],
      funnel:unknown,links:unknown}}>("select public.rb_analytics_report(current_date,current_date,'day') r")).rows[0].r;
    const result=await report();
    assert.equal(result.page_activity.length,visits.size);
    for (const row of result.page_activity) {
      assert.equal(row.views,1);
      assert.equal(row.signups,['archive','newsletter'].includes(row.page)?1:0);
      assert.deepEqual(row.clicks,row.page==='projects'?{GitHub:1,Email:1}:{GitHub:1});
    }
    assert.deepEqual(result.funnel,{views:0,eligible:0,signups:0,confirmed:0});
    assert.deepEqual(result.links,[]);
    assert.ok(!JSON.stringify(result).includes(visitor));
    await db.exec('reset role');
    await db.exec(await readFile(new URL('./fixtures/seed-analytics.sql',import.meta.url),'utf8'));
    const before=await report();
    await db.exec("select public.rb_measure(gen_random_uuid(),gen_random_uuid(),'article',(select id from public.rb_posts limit 1),1,0,'Direct',gen_random_uuid(),'Telegram',null,null,null,null,null,null,true,false)");
    const after=await report();
    assert.deepEqual(after.links,before.links);
    assert.ok(after.page_activity.some(row=>row.page==='article' && row.clicks.Telegram));
  } finally { await db.close(); }
});

test('behavior report counts journeys across midnight, source shifts, loyalty and article depth privately', async () => {
  const db = new PGlite();
  try {
    await initializeFixture(db);
    const owner=crypto.randomUUID(),visitor=crypto.randomUUID();
    const sql="select public.rb_behavior_report('2020-01-01','2020-01-03') r";
    await db.exec('set role anon');
    await assert.rejects(db.exec(sql),/permission denied/);
    await db.exec('reset role;set role authenticated');
    await assert.rejects(db.exec(sql),/Owner access/);
    await db.exec('reset role');
    await db.query('insert into public.rb_studio_owners values ($1)',[owner]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    const {rows:[post]}=await db.query<{id:string}>("insert into public.rb_drafts(id,title,body) values(gen_random_uuid(),'An essay','Reading') returning id");
    await db.query(`insert into public.rb_visits(id,visitor,page,post_id,seconds,depth,source,started,converted)
      values(gen_random_uuid(),$1,'home',null,1,0,'Direct','2020-01-01 23:58Z',false),
      (gen_random_uuid(),$1,'article',$2,45,65,'Direct','2020-01-02 00:03Z',false),
      (gen_random_uuid(),$1,'newsletter',null,5,0,'Direct','2020-01-02 00:04Z',true),
      (gen_random_uuid(),$1,'article',$2,60,100,'Direct','2020-01-02 01:00Z',false)`,[visitor,post.id]);
    await db.exec("insert into public.rb_visits(id,visitor,page,seconds,depth,source,started) select gen_random_uuid(),gen_random_uuid(),'projects',3,0,'linkedin.com','2020-01-03 09:00Z' from generate_series(1,20);set role authenticated");
    const {rows:[{r}]}=await db.query<{r:{funnel:number[];heat:{reached:number[]}[];moves:unknown[];pages:{label:string;exits:number}[];days:{returning_count:number;spike:boolean;surge:{host:string}}[]}}>(sql);
    assert.deepEqual(r.funnel,[21,1,1]);
    assert.equal(r.moves.length,2);
    assert.equal(r.pages.find(p=>p.label==='An essay')?.exits,1);
    assert.deepEqual(r.heat[0].reached,[2,2,2,2,2,2,1,1,1,1]);
    assert.equal(r.days[1].returning_count,1);
    assert.equal(r.days[2].spike,true);
    assert.equal(r.days[2].surge.host,'linkedin.com');
    assert.ok(!JSON.stringify(r).includes(visitor));
  } finally { await db.close(); }
});
