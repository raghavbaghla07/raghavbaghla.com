import test from 'node:test';
import assert from 'node:assert/strict';
import { siteDestination, trackedPage, audienceLabels, browserOptOut, campaignLabels, linkDestination, measurementHost, optedOut, referrerSource } from '../src/lib/readership.ts';

test('referrers retain only valid hostnames and tolerate malformed URLs', () => {
  assert.equal(referrerSource(''), 'Direct');
  assert.equal(referrerSource('https://['), 'Unknown');
  assert.equal(referrerSource('https://Example.org/path?q=private'), 'example.org');
});

test('both browser and HTTP privacy signals suppress measurement', () => {
  assert.equal(browserOptOut({ doNotTrack:null, globalPrivacyControl:true }),true);
  assert.equal(browserOptOut({ doNotTrack:'1' }),true);
  assert.equal(browserOptOut({ doNotTrack:'0' }),false);
  for (const key of ['DNT','Sec-GPC']) assert.equal(optedOut(new Headers({[key]:'1'})),true);
  assert.equal(optedOut(new Headers()),false);
});

test('analytics accepts coarse labels and publisher-approved campaigns', () => {
  const headers=new Headers({'User-Agent':'Mozilla/5.0 (iPhone) Version/18 Mobile Safari/604','x-vercel-ip-country':'in','x-forwarded-for':'192.0.2.1'});
  assert.deepEqual(audienceLabels(headers),{country:'IN',device:'Mobile',browser:'Safari'});
  assert.deepEqual(audienceLabels(new Headers()),{country:null,device:null,browser:null});
  assert.deepEqual(campaignLabels('spring','Email','summer,spring'),{campaign:'spring',medium:'newsletter'});
  assert.deepEqual(campaignLabels('private-id','someone@example.org'),{campaign:null,medium:null});
  assert.equal(linkDestination('https://me:secret@example.org/people/alice?token=abc#frag'),'https://example.org');
  assert.equal(linkDestination('mailto:someone@example.org'),'mailto:');
  assert.equal(linkDestination('https://192.0.2.1/foo'),null);
  assert.equal(measurementHost('name@example.org'),null);
});

test('public page keys use trusted detail metadata and exclude arbitrary paths', () => {
  for (const page of ['projects','about','newsletter','resources','study']) {
    assert.equal(trackedPage('/'+page+'/',false),page);
  }
  assert.equal(trackedPage('/writing/',false),'archive');
  assert.equal(trackedPage('/writing/post/',true),'article');
  assert.equal(trackedPage('/study/score-calculator/',false),'score-calculator');
  assert.equal(trackedPage('/notebook/average-speed/',false,'note:average-speed'),'note:average-speed');
  assert.equal(trackedPage('/resources/reading-journal/',false,'resource:reading-journal'),'resource:reading-journal');
  assert.equal(trackedPage('/resources/unpublished/',false),null);
  assert.equal(trackedPage('/studio/',false),null);
  assert.equal(trackedPage('/notebook/x/',false,'note:someone@example.org'),null);
});

test('site clicks carry only known destination names', () => {
  for (const [host,label] of Object.entries({'github.com':'GitHub','www.linkedin.com':'LinkedIn',
    'www.instagram.com':'Instagram','youtube.com':'YouTube','t.me':'Telegram'})) {
    assert.equal(siteDestination('https://'+host+'/profile?email=private@example.org#details'),label);
  }
  assert.equal(siteDestination('mailto:private@example.org?subject=hello'),'Email');
  assert.equal(siteDestination('https://github.com.example.org/'),null);
  assert.equal(siteDestination('https://raghavbaghla.com/about/'),null);
});
