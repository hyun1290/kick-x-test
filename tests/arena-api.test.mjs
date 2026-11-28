import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs}from './load-ts.mjs';
const arena=loadTs('../lib/kickx/arena.ts');
const owner='00000000-0000-0000-0000-000000000071',nonce='00000000-0000-0000-0000-000000000072';
function route(calls,authenticated=true){
 class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
 return loadTs('../app/api/kickx/arena/route.ts',{
  '@/server/kickx/http':{HttpError,authenticatedClient:async()=>{if(!authenticated)throw new HttpError(401,'로그인');return{user:{id:owner}};},json:(body,status=200)=>Response.json(body,{status}),failure:error=>Response.json({error:error.message},{status:error.status??500}),requireOrigin:request=>{if(request.headers.get('origin')!=='https://kick-x-test.vercel.app')throw new HttpError(403,'origin');},readJson:request=>request.json()},
  '@/server/kickx/prototype':{asObject:x=>x,identity:(x,uuid=false)=>{if(typeof x!=='string'||uuid&&!/^[\da-f-]{36}$/.test(x))throw new HttpError(400,'input');return x;}},
  '@/server/kickx/arena-service':{createArenaDatabase:()=>({server:true}),playArena:async(...args)=>{calls.push(args);return{ok:true};},readArena:async(...args)=>{calls.push(args);return{ok:true};},replayArena:async(...args)=>{calls.push(args);return{replay:true};}},'@/lib/kickx/arena':arena,
 });
}
const request=(body,origin='https://kick-x-test.vercel.app')=>new Request(origin+'/api/kickx/arena',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
test('a browser cannot choose a user, opponent, seed, score, reward or quota',async()=>{
 const calls=[],r=route(calls),response=await r.POST(request({action:'play',requestId:nonce,tactic:'press',captain:'player',userId:'another',opponentId:owner,seed:'rigged',reward:999,score:{home:99},remaining:100}));
 assert.equal(response.status,200);assert.deepEqual(calls,[[{server:true},owner,nonce,'press','player']]);
});
test('authentication, origin and tactic validation precede any arena mutation',async()=>{
 for(const [authenticated,body,origin,status]of[[false,{action:'play'},'https://kick-x-test.vercel.app',401],[true,{action:'play'},'https://evil.invalid',403],[true,{action:'play',requestId:nonce,tactic:'__proto__'},'https://kick-x-test.vercel.app',400],[true,{action:'play',requestId:'bad',tactic:'press'},'https://kick-x-test.vercel.app',400]]){
  const calls=[];assert.equal((await route(calls,authenticated).POST(request(body,origin))).status,status);assert.equal(calls.length,0);
 }
});
test('reading and replaying always scope records to the freshly authenticated owner',async()=>{
 const calls=[],r=route(calls);assert.equal((await r.GET()).status,200);assert.equal((await r.POST(request({action:'replay',matchId:nonce,userId:'victim'}))).status,200);
 assert.deepEqual(calls,[[{server:true},owner],[{server:true},owner,nonce]]);
});
