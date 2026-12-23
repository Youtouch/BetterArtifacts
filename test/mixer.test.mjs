import test from 'node:test';
import assert from 'node:assert/strict';
import { vault } from '../examples/vault-09/mix.mjs';
import { mixPlan, mixPage, schedule, dip, mixWindow, trackLabels, channelName } from '../maker/mix-model.js';
import { motion, wav } from '../maker/mix-engine.js';
import { zipOf } from '../maker/mix-zip.js';
import { unzip } from '../maker/zip.js';
import { deskHtml, vaultHtml } from '../tools/audio.mjs';

const project = {title:'Footsteps', tracks:[{name:'Boots',start:0,peakAt:.35},{name:'Bell',start:0}],moving:0,effect:1};

test('the mixer uses imported lengths and independent snapshots, with room for a delayed tail', () => {
  const {stock,duration,names} = mixPlan(project,[.7,16]);
  assert.equal(duration,18.2);
  assert.deepEqual(names,['Boots','Bell']);
  assert.equal(stock[0].focus,.35);
  stock[2].g[0]=2;
  assert.notEqual(stock[0].g[0],2);
  assert.deepEqual(schedule(project,{offset:530}),[0,.53]);
  assert.equal(dip(stock[2],.35),1);
  assert.equal(dip(stock[2],1),0);
  assert.deepEqual(mixWindow(.1,1),[0,1]);
  assert.equal(mixWindow(16,16)[1],16);
  assert.throws(()=>mixPlan(project,[0,2]));
});

test('Vault 09 shifts the lock and hinge together, keeps the step fixed and mirrors the path', () => {
  const {stock,duration}=mixPlan(vault,[12,5.8,7.5,2.5,4.1]);
  const a=schedule(vault,stock[0]),b=schedule(vault,stock[3]);
  assert.equal(duration,12);
  assert.equal(a[2],b[2]);
  for(const i of [3,4])assert.equal(Math.round((b[i]-a[i])*1000),940);
  for(const t of [2,6.2]){
    const q=stock[2], pan=motion(vault,q,t,duration);
    assert.equal(pan,-motion(vault,{...q,reverse:true},t,duration));
    assert.equal(pan>0,t>4.55);
  }
});

test('mixer project data stays inert, filenames are distinct, stem count is bounded', () => {
  const title='</script><img src=x> $&';
  const block=mixPage('/*PROJECT*/',{title},'');
  assert.ok(!block.includes('<'));
  assert.equal(JSON.parse(block).title,title);
  assert.deepEqual(trackLabels(['Main.wav','Main.flac']),['Main','Main 2']);
  assert.throws(()=>trackLabels([]));
  assert.throws(()=>trackLabels(Array(13).fill('a.wav')));
  assert.equal(trackLabels(Array(12).fill('a.wav')).length,12);
  assert.doesNotMatch(channelName(1,'../folder/take'),/[.\/]/);
});

test('the gallery example and desk carry the same offline mixer, with audio only in the example', () => {
  const desk=deskHtml(), page=vaultHtml();
  assert.match(page,/<title>Vault 09<\/title>/);
  assert.match(desk,/Open spatial mixer/);
  for(const html of [desk,page]){
    assert.match(html,/mixGraph/);
    assert.doesNotMatch(html,/<script[^>]*\ssrc=/i);
    assert.doesNotMatch(html,/\/\*BUNDLE\*\//);
  }
  const data=JSON.parse(page.match(/<script type="application\/json" id="project">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data.tracks.length,5);
  for(const t of data.tracks) {
    assert.equal(Buffer.from(t.audio,'base64').length,44+Math.round(t.duration*192000));
    assert.ok(!desk.includes(t.audio.slice(0,300)));
  }
});

test('a stored stem archive preserves stereo PCM, sample rate and channel order',async()=>{
  const data=new Uint8Array(await wav({length:2,getChannelData:i=>i?[0,-1]:[1,0]}).arrayBuffer());
  const [f]=await unzip(new Uint8Array(await zipOf([{name:'Tracks/Mix__01.wav',data}]).arrayBuffer()));
  assert.equal(f.path,'Tracks/Mix__01.wav');
  assert.deepEqual(f.bytes,data);
  const v=new DataView(data.buffer);
  assert.equal(v.getUint32(24,true),48000);
  assert.equal(v.getUint16(22,true),2);
  assert.equal(v.getInt16(44,true),32767);
  assert.equal(v.getInt16(50,true),-32767);
});
