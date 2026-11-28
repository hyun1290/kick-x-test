import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs}from './load-ts.mjs';
const arena=loadTs('../lib/kickx/arena.ts');
const engine=loadTs('../server/kickx/arena-engine.ts',{'../../lib/kickx/arena':arena});
import {arenaTeam}from './arena-fixtures.mjs';
const game=(seed='seed',home=arenaTeam('home'),away=arenaTeam('away'))=>engine.simulateArena({id:'match-id',seed,createdAt:'2026-11-29T00:00:00Z',home,away});
test('seeded play is deterministic and preserves the immutable source squad',()=>{
 const home=arenaTeam(),before=structuredClone(home),a=game('reconnect',home);
 assert.deepEqual(a,game('reconnect',home));assert.deepEqual(home,before);
 assert.notDeepEqual(a.events,game('new-seed',home).events);
});
test('missing and short appearance data are shrunk toward neutral instead of inventing elite form',()=>{
 const raw=arenaTeam();raw.players.forEach(p=>{p.stats={};p.minutes=0;p.appearances=0;p.form=null;});
 const team=engine.buildArenaTeam(raw);for(const p of team.players)assert(Object.values(p.attributes).every(n=>n===50));
 raw.players[10].stats={goals:1000,onTarget:1000};raw.players[10].minutes=1;raw.players[10].appearances=1;
 assert(engine.buildArenaTeam(raw).players[10].attributes.attack<51);
 raw.players[9].stats={goals:'999',onTarget:Infinity,shots:-2};raw.players[9].minutes=450;
 assert.equal(engine.buildArenaTeam(raw).players[9].attributes.attack,50);
});
test('team attributes use role-specific football actions, captain, and capped club links',()=>{
 const base=arenaTeam();const ordinary=engine.buildArenaTeam(base);
 const costly=structuredClone(base);costly.players.forEach(p=>{p.price=999999999; p.stats.rating=10;});
 assert.deepEqual(engine.buildArenaTeam(costly),ordinary);
 const better=arenaTeam('home','balanced',2.5);const strong=engine.buildArenaTeam(better);
 assert(strong.attributes.attack>ordinary.attributes.attack);assert(strong.attributes.keeping>ordinary.attributes.keeping);
 const linked=structuredClone(base);linked.players.forEach(p=>p.clubId='same');assert.equal(engine.buildArenaTeam(linked).chemistry,8);
 const midfielder=structuredClone(base);midfielder.captain=midfielder.players[5].id;const striker=structuredClone(base);striker.captain=striker.players[10].id;
 assert.notDeepEqual(engine.buildArenaTeam(midfielder).attributes,engine.buildArenaTeam(striker).attributes);
 assert.throws(()=>engine.buildArenaTeam({...base,players:base.players.slice(1)}),/INCOMPLETE/);
 assert.throws(()=>engine.buildArenaTeam({...base,players:base.players.map(()=>base.players[0])}),/INCOMPLETE/);
});
test('tactic advantages form a soft cycle without a guaranteed winner',()=>{
 assert(engine.tacticEdge('press','possession')>0);assert(engine.tacticEdge('counter','press')>0);assert(engine.tacticEdge('possession','counter')>0);
 for(const a of Object.keys(arena.ARENA_TACTICS))for(const b of Object.keys(arena.ARENA_TACTICS))assert.equal(engine.tacticEdge(a,b)+engine.tacticEdge(b,a),0);
});
test('both managers may own the same players without mixing individual match ratings',()=>{
 const home=arenaTeam('home'),away={...structuredClone(home),id:'away'},result=game('shared-roster',home,away);
 for(const side of['home','away'])assert.equal(result.ratings[side].reduce((sum,p)=>sum+p.goals,0),result.score[side]);
 assert.equal(result.ratings.home.length,11);assert.equal(result.ratings.away.length,11);
});
test('five hundred simulations reconcile score, shots, saves, cards, timelines and player ratings',()=>{
 let upsets=0,homeWins=0,goals=0;
 for(let n=0;n<500;n++){
  const styles=Object.keys(arena.ARENA_TACTICS),result=game(`case-${n}`,arenaTeam('home',styles[n%4],1.35),arenaTeam('away',styles[(n+1)%4],1));
  assert.equal(result.version,arena.ARENA_VERSION);assert(result.events.length<=96);
  assert.equal(result.events[0].kind,'kickoff');assert.equal(result.events.at(-1).kind,'full');
  assert(result.events.every((e,i)=>i===0||e.minute>=result.events[i-1].minute));
  for(const side of['home','away']){
   const other=side==='home'?'away':'home',events=result.events.filter(e=>e.kind==='goal'&&e.side===side),stats=result.stats[side];
   assert.equal(result.score[side],events.length);assert.equal(result.ratings[side].reduce((n,p)=>n+p.goals,0),events.length);
   assert(stats.shots>=stats.onTarget);assert(stats.onTarget>=events.length);assert.equal(result.stats[other].saves,stats.onTarget-events.length);
   assert(result.ratings[side].every(p=>p.rating>=3&&p.rating<=10));
   assert(events.every(e=>result[side].players.some(p=>p.id===e.playerId)));
  }
  assert.equal(result.stats.home.possession+result.stats.away.possession,100);
  assert(result[result.mvp.side].players.some(p=>p.id===result.mvp.playerId));
  if(result.outcome==='loss')upsets++;if(result.outcome==='win')homeWins++;goals+=result.score.home+result.score.away;
 }
 assert(upsets>20&&homeWins>150,`${homeWins} stronger-team wins, ${upsets} losses`);
 assert(goals/500>1.5&&goals/500<7,'A match should produce a plausible number of chances and goals');
});
