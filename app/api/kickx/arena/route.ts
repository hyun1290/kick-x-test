import {authenticatedClient,failure,HttpError,json,readJson,requireOrigin}from '@/server/kickx/http';
import {asObject,identity}from '@/server/kickx/prototype';
import {createArenaDatabase,playArena,readArena,replayArena}from '@/server/kickx/arena-service';
import {ARENA_TACTICS,type ArenaTactic}from '@/lib/kickx/arena';
export const maxDuration=30;
export async function GET(){
 try{const{user}=await authenticatedClient();return json({status:'ready',data:await readArena(createArenaDatabase(),user.id)});}
 catch(error){return failure(error);}
}
export async function POST(request:Request){
 try{
  requireOrigin(request);const{user}=await authenticatedClient(),body=asObject(await readJson(request));
  if(body.action==='replay')return json(await replayArena(createArenaDatabase(),user.id,identity(body.matchId,true)));
  if(body.action!=='play'||typeof body.tactic!=='string'||!Object.hasOwn(ARENA_TACTICS,body.tactic))throw new HttpError(400,'전술과 경기 요청을 확인해 주세요.');
  const requestId=identity(body.requestId,true),captain=body.captain==null?null:identity(body.captain);
  // Never accept a user, opponent, score, seed, roster, quota, or reward from the browser.
  return json(await playArena(createArenaDatabase(),user.id,requestId,body.tactic as ArenaTactic,captain));
 }catch(error){return failure(error);}
}
