import 'server-only';
import {createClient,type SupabaseClient}from '@supabase/supabase-js';
import {getSupabaseConfig}from './config';
import {HttpError}from './http';
import {ARENA_VERSION,type ArenaRawTeam,type ArenaResult,type ArenaState,type ArenaTactic,type ArenaResponse}from '../../lib/kickx/arena';
import {buildArenaTeam,simulateArena}from './arena-engine';
type DB=Pick<SupabaseClient,'rpc'>;
type Reserved={id:string;state?:string;seed:string;createdAt:string;version:string;snapshot:{home:ArenaRawTeam;away:ArenaRawTeam}|null;result?:ArenaResult};
type DatabaseState=Omit<ArenaState,'team'>&{team:ArenaRawTeam|null;pending:Reserved|null};
const messages:Record<string,[number,string]>={
 ARENA_PROFILE_REQUIRED:[403,'닉네임과 프로필을 먼저 설정해 주세요.'],MEMBER_SUSPENDED:[403,'이용 제한 중에는 PvP에 참여할 수 없습니다.'],
 ARENA_INCOMPLETE_SQUAD:[409,'포지션에 맞는 주전 11명을 구성해 주세요. 벤치 선수는 참가하지 않습니다.'],
 ARENA_NO_OPPONENT:[409,'완성된 스쿼드의 상대를 기다리고 있습니다. 잠시 후 다시 찾아 주세요.'],
 ARENA_DAILY_LIMIT:[429,'오늘의 10경기를 모두 사용했습니다. 한국 시간 자정에 다시 도전해 주세요.'],
 ARENA_DISABLED:[503,'아레나를 점검하고 있습니다. 잠시 후 다시 찾아 주세요.'],
 ARENA_INVALID_CAPTAIN:[400,'현재 주전 선수 중에서 주장을 선택해 주세요.'],
 ARENA_MATCH_NOT_FOUND:[404,'경기 기록을 찾을 수 없습니다.'],ARENA_REPLAY_EXPIRED:[410,'이 경기의 전체 리플레이 보관 기간이 지났습니다.'],
 INVALID_INPUT:[400,'전술과 경기 요청을 확인해 주세요.'],AUTH_REQUIRED:[401,'로그인 후 다시 시도해 주세요.'],
};
export function arenaCheck(error:{message?:string;code?:string}|null){
 if(!error)return;
 const mapped=messages[error.message??''];
 if(mapped)throw new HttpError(...mapped);
 throw new HttpError(503,'경기를 처리하지 못했습니다. 같은 요청으로 다시 확인하면 중복 차감 없이 이어집니다.');
}
/** Server-only key. Session identity is verified by the Route Handler first. */
export function createArenaDatabase(){
 const config=getSupabaseConfig(),key=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
 if(!config||!key)throw new HttpError(503,'아레나 연결을 준비하고 있습니다.');
 return createClient(config.url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input:RequestInfo|URL,init?:RequestInit)=>{
  const headers=new Headers(init?.headers);
  if(key.startsWith('sb_secret_'))headers.delete('authorization');
  const deadline=AbortSignal.timeout(12000);
  return fetch(input,{...init,headers,signal:init?.signal?AbortSignal.any([init.signal,deadline]):deadline});
 }}});
}
function publicState(data:DatabaseState):ArenaState{
 const {pending:_pending,team,...state}=data;
 void _pending;
 return{...state,team:team?buildArenaTeam(team):null};
}
async function finish(db:DB,userId:string,reserved:Reserved){
 if(reserved.state==='complete'&&reserved.result)return reserved.result;
 if(reserved.version!==ARENA_VERSION||!reserved.snapshot)throw new HttpError(503,'이전 경기를 복구하고 있습니다. 잠시 후 다시 확인해 주세요.');
 const result=simulateArena({id:reserved.id,seed:reserved.seed,createdAt:reserved.createdAt,...reserved.snapshot});
 const saved=await db.rpc('kickx_arena_finish',{p_user:userId,p_match:reserved.id,p_result:result});arenaCheck(saved.error);
 return saved.data as ArenaResult;
}
export async function readArena(db:DB,userId:string):Promise<ArenaState>{
 let reply=await db.rpc('kickx_arena_state',{p_user:userId});arenaCheck(reply.error);
 let data=reply.data as DatabaseState;
 if(data.pending){
  const recovered=await finish(db,userId,data.pending);
  reply=await db.rpc('kickx_arena_state',{p_user:userId});arenaCheck(reply.error);data=reply.data as DatabaseState;
  return{...publicState(data),recovered};
 }
 return publicState(data);
}
export async function playArena(db:DB,userId:string,requestId:string,tactic:ArenaTactic,captain:string|null):Promise<ArenaResponse>{
 const held=await db.rpc('kickx_arena_reserve',{p_user:userId,p_request:requestId,p_tactic:tactic,p_captain:captain});arenaCheck(held.error);
 const match=await finish(db,userId,held.data as Reserved);
 return{match,state:await readArena(db,userId)};
}
export async function replayArena(db:DB,userId:string,matchId:string):Promise<ArenaResponse>{
 const reply=await db.rpc('kickx_arena_replay',{p_user:userId,p_match:matchId});arenaCheck(reply.error);
 return{match:reply.data as ArenaResult,state:await readArena(db,userId)};
}
