import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs}from './load-ts.mjs';
import {arenaTeam}from './arena-fixtures.mjs';
const arena=loadTs('../lib/kickx/arena.ts'),engine=loadTs('../server/kickx/arena-engine.ts',{'../../lib/kickx/arena':arena});
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const service=loadTs('../server/kickx/arena-service.ts',{'server-only':{},'@supabase/supabase-js':{},'./config':{},'./http':{HttpError},'../../lib/kickx/arena':arena,'./arena-engine':engine});
const reserved={id:'match',seed:'private-seed',createdAt:'2026-11-29T00:00:00Z',version:arena.ARENA_VERSION,snapshot:{home:arenaTeam('home'),away:arenaTeam('away')}};
const state=(pending=null)=>({...arena.emptyArena(),team:reserved.snapshot.home,pending});
test('interrupted reservations resume deterministically and never expose seeds or raw source data',async()=>{
 let reads=0,finished=0;
 const db={rpc:async(name,args)=>{
  assert.equal(args.p_user,'home');
  if(name==='kickx_arena_state')return{data:state(reads++===0?reserved:null),error:null};
  assert.equal(name,'kickx_arena_finish');finished++;
  assert.deepEqual(args.p_result,engine.simulateArena({...reserved,...reserved.snapshot}));
  return{data:{...args.p_result,reward:3,points:25},error:null};
 }};
 const reply=await service.readArena(db,'home');assert.equal(finished,1);assert(reply.recovered);
 assert(!JSON.stringify(reply).includes('private-seed'));assert.equal(reply.pending,undefined);assert.equal(reply.team.players[0].stats,undefined);
});
test('a duplicate completed play returns its saved result without a new finish or simulation',async()=>{
 const result={...engine.simulateArena({...reserved,...reserved.snapshot}),reward:3,points:25};const calls=[];
 const db={rpc:async(name,args)=>{
  calls.push(name);assert.equal(args.p_user,'home');
  if(name==='kickx_arena_reserve')return{data:{...reserved,state:'complete',result},error:null};
  assert.equal(name,'kickx_arena_state');return{data:state(),error:null};
 }};
 const reply=await service.playArena(db,'home','nonce','balanced',null);
 assert.deepEqual(reply.match,result);assert.deepEqual(calls,['kickx_arena_reserve','kickx_arena_state']);
});
test('an owned replay only reads existing results and preserves the daily budget',async()=>{
 const result={...engine.simulateArena({...reserved,...reserved.snapshot}),reward:3,points:25};
 const db={rpc:async(name,args)=>{assert.equal(args.p_user,'home');if(name==='kickx_arena_replay'){assert.equal(args.p_match,'match');return{data:result,error:null};}assert.equal(name,'kickx_arena_state');return{data:{...state(),remaining:4},error:null};}};
 const reply=await service.replayArena(db,'home','match');assert.equal(reply.state.remaining,4);assert.equal(reply.match.reward,3);
});
test('database failures become safe messages and known quota failures keep a precise status',()=>{
 assert.throws(()=>service.arenaCheck({message:'ARENA_DAILY_LIMIT'}),e=>e.status===429&&e.message.includes('10경기'));
 assert.throws(()=>service.arenaCheck({message:'password = must-never-leak'}),e=>e.status===503&&!e.message.includes('password'));
});
