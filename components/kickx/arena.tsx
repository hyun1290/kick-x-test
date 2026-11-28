"use client";
import Link from 'next/link';
import Image from 'next/image';
import {useEffect,useRef,useState,type CSSProperties}from 'react';
import {ArrowRight,Check,ChevronRight,Flag,Flame,Gem,LoaderCircle,Pause,Play,RotateCcw,Shield,SkipForward,Sparkles,Swords,Target,Trophy,Users,Volume2,VolumeX,Zap}from 'lucide-react';
import {apiRequest}from '@/lib/kickx/client';
import {formationRule,compactPlayerName}from '@/lib/kickx/squad';
import {ARENA_TACTICS,ATTRIBUTE_LABELS,OUTCOME_LABELS,WEATHER_LABELS,arenaTier,emptyArena,previewArenaCaptain,type ArenaAttributes,type ArenaEvent,type ArenaPlayer,type ArenaResponse,type ArenaResult,type ArenaSide,type ArenaState,type ArenaTactic,type ArenaTeam}from '@/lib/kickx/arena';
import {usePlatform,useResource}from './provider';
import {MemberNotice,PageHeading}from './ui';

const tactics=Object.entries(ARENA_TACTICS)as[ArenaTactic,(typeof ARENA_TACTICS)[ArenaTactic]][];
const TacticIcons={balanced:Shield,possession:Target,press:Flame,counter:Zap};
function Face({player}:{player:ArenaPlayer}){
 const[failed,setFailed]=useState(false);
 return <span className={`arena-face ${player.position.toLowerCase()}`}>{player.photo&&!failed?<Image src={player.photo} alt="" width={50} height={51} unoptimized onError={()=>setFailed(true)}/>:<span aria-hidden="true">{player.position}</span>}</span>;
}
function Radar({home,away}:{home:ArenaAttributes;away?:ArenaAttributes}){
 const keys=Object.keys(ATTRIBUTE_LABELS)as(keyof ArenaAttributes)[],point=(i:number,v:number)=>{const a=(-90+i*72)*Math.PI/180,r=70*v/100;return`${100+Math.cos(a)*r},${100+Math.sin(a)*r}`;};
 return <svg className="arena-radar" viewBox="0 0 200 200" role="img" aria-label="결정력, 창의성, 패스, 수비, 선방 비교">
  {[25,50,75,100].map(n=><polygon key={n} points={keys.map((_,i)=>point(i,n)).join(' ')} className="arena-radar-grid"/>)}
  {keys.map((key,i)=><g key={key}><line x1="100" y1="100" x2={point(i,100).split(',')[0]} y2={point(i,100).split(',')[1]}/><text x={point(i,127).split(',')[0]} y={Number(point(i,127).split(',')[1])+4} textAnchor="middle">{ATTRIBUTE_LABELS[key]}</text></g>)}
  {away&&<polygon points={keys.map((key,i)=>point(i,away[key])).join(' ')} className="arena-radar-away"/>}
  <polygon points={keys.map((key,i)=>point(i,home[key])).join(' ')} className="arena-radar-home"/>
 </svg>;
}
function Metrics({home,away}:{home:ArenaAttributes;away?:ArenaAttributes}){
 return <div className="arena-metrics">{(Object.keys(ATTRIBUTE_LABELS)as(keyof ArenaAttributes)[]).map(key=><div key={key}><span>{ATTRIBUTE_LABELS[key]}</span><b className="num">{Math.round(home[key])}</b><i><em style={{width:`${home[key]}%`}}/></i>{away&&<small className="num">{Math.round(away[key])}</small>}</div>)}</div>;
}
function positions(team:ArenaTeam,side?:ArenaSide){
 const formation=formationRule(team.formation),result:Record<string,{x:number;y:number}>={};
 formation.rows.forEach((row,r)=>row.slots.forEach((slot,c)=>{
  const p=team.players.find(p=>p.slot===slot);if(!p)return;
  result[p.id]=side?{x:side==='home'?8+r*37/(formation.rows.length-1):92-r*37/(formation.rows.length-1),y:(c+1)*100/(row.slots.length+1)}:{x:(c+1)*100/(row.slots.length+1),y:87-r*70/(formation.rows.length-1)};
 }));return result;
}
function PitchLines(){return <div className="arena-pitch-lines" aria-hidden="true"><i className="mid-line"/><i className="center-circle"/><i className="box first"/><i className="box last"/><i className="spot first"/><i className="spot last"/></div>;}
function SquadPitch({team,captain,onCaptain}:{team:ArenaTeam;captain:string|null;onCaptain:(id:string)=>void}){
 const points=positions(team);
 return <div className="arena-squad-pitch" role="radiogroup" aria-label="스쿼드에서 주장 선택"><PitchLines/>
  {team.players.map(player=><label key={player.id} className={`arena-lineup-player ${captain===player.id?'captain':''}`} style={{left:`${points[player.id]?.x??50}%`,top:`${points[player.id]?.y??50}%`,width:`${Math.min(24,90/((formationRule(team.formation).rows.find(r=>r.slots.includes(player.slot))?.slots.length??3)+1))}%`}} title={`${player.name} · ${player.position} · 전력 ${player.overall} · 최근 ${player.appearances}경기`}>
   <input type="radio" name="arena-captain" value={player.id} checked={captain===player.id} onChange={()=>onCaptain(player.id)} aria-label={`${player.name} 주장 선택`}/>
   <Face player={player}/><b className="arena-player-overall num">{Math.round(player.overall)}</b>{captain===player.id&&<i className="arena-captain-mark">C</i>}<strong>{compactPlayerName(player.name)}</strong><small>{player.position}</small>
  </label>)}
 </div>;
}
function LivePitch({match,event,index,speed}:{match:ArenaResult;event:ArenaEvent;index:number;speed:number}){
 const home=positions(match.home,'home'),away=positions(match.away,'away'),actor=event.side==='away'?away:home;
 const base=event.playerId?actor[event.playerId]:{x:50,y:50};
 const ball=event.kind==='goal'?{x:event.side==='home'?98:2,y:50}:event.kind==='corner'?{x:event.side==='home'?95:5,y:index%2?8:92}:base??{x:50,y:50};
 return <div className={`arena-live-pitch weather-${match.weather} event-${event.kind}`} aria-label="경기 시뮬레이션 피치"><PitchLines/>
  <span className="arena-field-name" aria-hidden="true">KICK-X<br/>SQUAD ARENA</span>
  {(['home','away']as const).flatMap(side=>match[side].players.map(player=>{
   const p=(side==='home'?home:away)[player.id],sentOff=match.events.slice(0,index+1).some(e=>e.kind==='red'&&e.side===side&&e.playerId===player.id);
   return <div key={side+player.id} className={`arena-dot ${side}${event.side===side&&event.playerId===player.id?' active':''}${sentOff?' sent-off':''}`} style={{left:`${p?.x??50}%`,top:`${p?.y??50}%`}} title={player.name}><b className="num">{player.slot+1}</b>{event.side===side&&event.playerId===player.id&&<span>{compactPlayerName(player.name)}</span>}</div>;
  }))}
  <div className="arena-ball" style={{left:`${ball.x}%`,top:`${ball.y}%`,transitionDuration:`${.6/speed}s`}} aria-hidden="true">⚽</div>
  {match.weather==='rain'&&<div className="arena-rain" aria-hidden="true"/>}
  {event.kind==='goal'&&<div key={index} className="arena-goal-overlay" aria-hidden="true">GOAL!</div>}
 </div>;
}
function RatingTable({match,side}:{match:ArenaResult;side:ArenaSide}){
 return <div className="arena-ratings"><h3>{match[side].nickname}<small>{side==='home'?'내 팀':'상대 팀'}</small></h3>{[...match.ratings[side]].sort((a,b)=>b.rating-a.rating).map(r=>{
  const player=match[side].players.find(p=>p.id===r.playerId)!;
  return <div key={r.playerId} className={match.mvp.playerId===r.playerId&&match.mvp.side===side?'mvp':''}><Face player={player}/><span><b>{player.name}{player.captain&&<i>C</i>}</b><small>{player.position}{r.goals>0&&` · ⚽ ${r.goals}`}{r.assists>0&&` · 도움 ${r.assists}`}{r.saves>0&&` · 선방 ${r.saves}`}{r.red?' · 퇴장':r.yellow?' · 경고':''}</small></span><strong className="num">{r.rating.toFixed(1)}</strong></div>;
 })}</div>;
}
function StatComparison({match}:{match:ArenaResult}){
 const rows:[string,number,number][]=[['점유율',match.stats.home.possession,match.stats.away.possession],['슈팅',match.stats.home.shots,match.stats.away.shots],['유효슈팅',match.stats.home.onTarget,match.stats.away.onTarget],['기대득점',match.stats.home.xg,match.stats.away.xg],['선방',match.stats.home.saves,match.stats.away.saves],['패스 성공률',match.stats.home.passAccuracy,match.stats.away.passAccuracy],['코너킥',match.stats.home.corners,match.stats.away.corners]];
 return <div className="arena-stat-comparison">{rows.map(([label,h,a])=><div key={label}><b className="num">{h}{label.includes('율')?'%':''}</b><span>{label}<i><em style={{width:`${(h+a)>0?h/(h+a)*100:50}%`}}/></i></span><b className="num">{a}{label.includes('율')?'%':''}</b></div>)}</div>;
}
function Career({state}:{state:ArenaState}){
 const c=state.career,badges=[{name:'첫 승의 주인공',icon:Trophy,value:c.wins,target:1},{name:'파죽지세',icon:Flame,value:c.bestStreak,target:3},{name:'철벽 수비',icon:Shield,value:c.cleanSheets,target:3},{name:'역전의 명수',icon:Zap,value:c.comebacks,target:1},{name:'자이언트 킬러',icon:Swords,value:c.upsets,target:1},{name:'해트트릭 메이커',icon:Target,value:c.hatTricks,target:1}];
 return <section className="arena-card arena-career"><div className="arena-section-head"><div><span className="arena-eyebrow">MY JOURNEY</span><h2>나의 아레나</h2></div><strong className="arena-tier">{arenaTier(c.points)}</strong></div>
  <div className="arena-record"><div><b className="num">{c.wins}</b><span>승리</span></div><div><b className="num">{c.draws}</b><span>무승부</span></div><div><b className="num">{c.losses}</b><span>패배</span></div><div><b className="num">{c.played?Math.round(c.wins/c.played*100):0}<small>%</small></b><span>승률</span></div></div>
  <div className="arena-record-notes"><span><Flame size={14}/>최고 {c.bestStreak}연승</span><span><Flag size={14}/>{c.goalsFor}득점 · {c.goalsAgainst}실점</span><span>{c.points.toLocaleString()} AP</span></div>
  <div className="arena-badges">{badges.map(b=><div key={b.name} className={b.value>=b.target?'unlocked':''} title={`${b.name} · ${Math.min(b.value,b.target)} / ${b.target}`}><b.icon size={22}/><strong>{b.name}</strong><small>{b.value>=b.target?<><Check size={11}/>달성</>:`${b.value} / ${b.target}`}</small></div>)}</div>
 </section>;
}
export function ArenaScreen(){
 const{data,mock,notify}=usePlatform(),userId=data.session?.userId,profile=data.session?.profile;
 const remote=useResource(userId&&profile&&!mock?`/api/kickx/arena?member=${encodeURIComponent(userId)}`:null,emptyArena,0);
 const{setData:setArenaData,reload:reloadArena}=remote;
 const currentUser=useRef(userId);currentUser.current=userId;
 const[stateMatch,setStateMatch]=useState<{owner:string;match:ArenaResult}|null>(null),[tactic,setTactic]=useState<ArenaTactic>('balanced'),[captain,setCaptain]=useState<string|null>(null);
 const[busy,setBusy]=useState(false),[frame,setFrame]=useState(0),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(2),[sound,setSound]=useState(false),[replay,setReplay]=useState(false),[tab,setTab]=useState<'summary'|'ratings'|'timeline'>('summary');
 const nonce=useRef<string|null>(null),pendingState=useRef<ArenaState|null>(null),initialUser=useRef<string|null>(null),audio=useRef<AudioContext|null>(null),matchSection=useRef<HTMLElement>(null);
 const match=stateMatch&&stateMatch.owner===userId?stateMatch.match:null,finished=!!match&&frame>=match.events.length,ready=remote.status==='ready',state=remote.data,team=state.team?previewArenaCaptain(state.team,captain):null;
 useEffect(()=>{setStateMatch(null);setPlaying(false);setBusy(false);nonce.current=null;pendingState.current=null;initialUser.current=null;},[userId]);
 useEffect(()=>{
  if(ready&&team&&initialUser.current!==userId){setTactic(team.tactic);setCaptain(team.captain);initialUser.current=userId??null;}
  if(ready&&team&&captain&&!team.players.some(p=>p.id===captain))setCaptain(team.captain);
  if(ready&&state.recovered&&userId&&!match){nonce.current=null;setStateMatch({owner:userId,match:state.recovered});setFrame(state.recovered.events.length);setReplay(true);setArenaData(current=>({...current,recovered:undefined}));notify('중단됐던 경기 결과를 복구했습니다. 횟수와 보상은 한 번만 반영됩니다.');}
 },[ready,team,captain,userId,state.recovered,match,notify,setArenaData]);
 useEffect(()=>{
  if(!playing||!match||finished)return;
  const timer=setTimeout(()=>setFrame(n=>Math.min(n+1,match.events.length)),900/speed);return()=>clearTimeout(timer);
 },[playing,frame,match,finished,speed]);
 useEffect(()=>{if(finished){setPlaying(false);if(pendingState.current){setArenaData(pendingState.current);pendingState.current=null;}}},[finished,setArenaData]);
 useEffect(()=>{
  if(!state.resetsAt)return;const delay=Date.parse(state.resetsAt)-Date.now()+1200;
  if(delay<=0||delay>2147483647)return;const timer=setTimeout(reloadArena,delay);return()=>clearTimeout(timer);
 },[state.resetsAt,reloadArena]);
 useEffect(()=>()=>{void audio.current?.close().catch(()=>{});},[]);
 const event=match?.events[Math.max(0,Math.min(frame-1,(match?.events.length??1)-1))];
 useEffect(()=>{
  if(!sound||!playing||!event||!['goal','half','red','full','save'].includes(event.kind)||!audio.current)return;
  const ctx=audio.current,notes=event.kind==='goal'?[523,659,784]:event.kind==='save'?[440]:[880,660];
  notes.forEach((frequency,i)=>{const oscillator=ctx.createOscillator(),gain=ctx.createGain(),at=ctx.currentTime+i*.1;oscillator.type='sine';oscillator.frequency.value=frequency;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.055,at+.02);gain.gain.exponentialRampToValueAtTime(.001,at+.22);oscillator.connect(gain);gain.connect(ctx.destination);oscillator.start(at);oscillator.stop(at+.24);});
 },[event,sound,playing]);
 async function toggleSound(){
  if(sound){setSound(false);return;}
  try{audio.current??=new AudioContext();await audio.current.resume();setSound(true);}catch{notify('이 브라우저에서 사운드를 재생하지 못했습니다.','error');}
 }
 function show(result:ArenaResult,isReplay:boolean){
  if(!userId)return;if(isReplay)pendingState.current=null;setStateMatch({owner:userId,match:result});setFrame(0);setPlaying(true);setReplay(isReplay);setTab('summary');
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setFrame(result.events.length);setPlaying(false);}
  requestAnimationFrame(()=>matchSection.current?.scrollIntoView({behavior:'smooth',block:'start'}));
 }
 async function start(){
  if(busy||!userId)return;const owner=userId;setBusy(true);
  try{
   nonce.current??=crypto.randomUUID();
   const response=await apiRequest<ArenaResponse>('/api/kickx/arena','POST',{action:'play',requestId:nonce.current,tactic,captain});
   if(currentUser.current!==owner)return;nonce.current=null;pendingState.current=response.state;
   remote.setData(current=>({...current,used:response.state.used,remaining:response.state.remaining,day:response.state.day,resetsAt:response.state.resetsAt}));show(response.match,false);
  }catch(error){if(currentUser.current===owner){notify(error instanceof Error?error.message:'경기를 시작하지 못했습니다.','error');remote.reload();}}
  finally{if(currentUser.current===owner)setBusy(false);}
 }
 async function openReplay(id:string){
  if(busy||!userId)return;const owner=userId;setBusy(true);
  try{const response=await apiRequest<ArenaResponse>('/api/kickx/arena','POST',{action:'replay',matchId:id});if(currentUser.current!==owner)return;remote.setData(response.state);show(response.match,true);}
  catch(error){if(currentUser.current===owner)notify(error instanceof Error?error.message:'리플레이를 불러오지 못했습니다.','error');}
  finally{if(currentUser.current===owner)setBusy(false);}
 }
 function lobby(){if(pendingState.current){remote.setData(pendingState.current);pendingState.current=null;}setStateMatch(null);setPlaying(false);setFrame(0);}
 const canStart=ready&&state.enabled&&state.complete&&state.opponents>0&&state.remaining>0&&!busy;
 const visibleScore={home:match?.events.slice(0,frame).filter(e=>e.kind==='goal'&&e.side==='home').length??0,away:match?.events.slice(0,frame).filter(e=>e.kind==='goal'&&e.side==='away').length??0};
 const matchMvp=match?.[match.mvp.side].players.find(p=>p.id===match.mvp.playerId);
 return <div className="arena-page">
  <PageHeading eyebrow="YOUR SQUAD. YOUR STORY." title="PvP 아레나" description="내가 영입한 11명으로, 다른 감독의 스쿼드에 도전하세요."/>
  <section className="arena-hero"><div className="arena-hero-copy"><span className="arena-eyebrow"><Swords size={15}/>SQUAD ARENA <b>BETA</b></span><h2>스쿼드는 준비됐다.<br/><em>승부는 지금부터.</em></h2><p>완성된 스쿼드 중 무작위 상대와 펼치는 한 판.<br/>선수의 경기력, 전술, 그리고 마지막 순간의 집중력.</p><div className="arena-hero-tags"><span><Users size={13}/>비동기 PvP</span><span><Zap size={13}/>하루 10경기</span><span><Gem size={13}/>{state.rewardOn==='play'?'참가':'승리'} 보상 {state.reward}개</span></div></div>
   <div className="arena-hero-stats"><div className="arena-diamonds"><Gem size={27}/><span>보유 다이아<strong className="num">{ready?state.diamonds.toLocaleString():'—'}</strong></span><i>REWARD WALLET</i></div><div className="arena-daily"><div><span>오늘의 도전</span><strong className="num">{ready?state.remaining:'—'}<small> / 10회 남음</small></strong></div><div className="arena-quota" aria-label={ready?`오늘 ${state.used}회 사용, ${state.remaining}회 남음`:'하루 10회'}>{Array.from({length:10},(_,i)=><i key={i} className={ready&&i<state.used?'used':''}/>)}</div><small>매일 00:00 · 한국 시간 초기화</small></div></div>
  </section>
  {!profile?<MemberNotice/>:mock?<div className="arena-notice">실제 스쿼드로 플레이하려면 로그인 후 이용해 주세요.</div>:!ready?<div className="arena-notice" role="status">{remote.status==='loading'?<><LoaderCircle className="spin" size={20}/>아레나를 불러오고 있습니다…</>:remote.status==='unauthorized'?<Link href="/login">로그인 후 아레나에 입장해 주세요.</Link>:<>아레나를 불러오지 못했습니다.<button className="button secondary small" onClick={remote.reload}>다시 시도</button></>}</div>:<>
   {busy&&<div className="arena-matching" role="status"><div><Swords size={32}/><span className="arena-eyebrow">MATCHMAKING</span><h2>맞붙을 상대를 찾고 있어요</h2><p>11명의 조합이 어떤 승부를 만들어 낼까요?</p><LoaderCircle className="spin" size={24}/></div></div>}
   {match&&event?<section ref={matchSection} className="arena-battle" aria-label="아레나 경기">
    <header className="arena-battle-top"><span><i className={finished?'':'live-dot'}/>{finished?'FULL TIME':playing?'SIMULATION':'PAUSED'}{replay&&<b>REPLAY</b>}</span><span>{WEATHER_LABELS[match.weather]}</span><button type="button" onClick={lobby}>로비로<ChevronRight size={14}/></button></header>
    <div className="arena-scoreboard"><div><span>MY SQUAD · {match.home.formation}</span><h2>{match.home.nickname}</h2><small>{ARENA_TACTICS[match.home.tactic].name} · 전력 {Math.round(match.home.overall)}</small></div><div className="arena-score"><strong className="num">{visibleScore.home}<i>:</i>{visibleScore.away}</strong><span>{finished?'경기 종료':`${event.minute}′`}</span></div><div><span>CHALLENGER · {match.away.formation}</span><h2>{match.away.nickname}</h2><small>{ARENA_TACTICS[match.away.tactic].name} · 전력 {Math.round(match.away.overall)}</small></div></div>
    <LivePitch match={match} event={event} index={Math.max(0,frame-1)} speed={speed}/>
    <div className={`arena-commentary ${event.kind}`} aria-live={event.kind==='goal'||finished?'polite':'off'}><span className="num">{event.minute}′</span><strong>{event.text}</strong></div>
    <div className="arena-replay-controls"><button type="button" aria-label={playing?'일시정지':finished?'처음부터 다시보기':'재생'} onClick={()=>{if(finished){setFrame(0);setReplay(true);}setPlaying(!playing);}}>{playing?<Pause size={17}/>:finished?<RotateCcw size={17}/>:<Play size={17}/>}</button><div className="arena-progress"><i style={{width:`${frame/match.events.length*100}%`}}/></div><div className="arena-speed" role="group" aria-label="재생 속도">{[1,2,4].map(n=><button type="button" key={n} aria-pressed={speed===n} onClick={()=>setSpeed(n)}>{n}x</button>)}</div><button type="button" aria-label={sound?'사운드 끄기':'사운드 켜기'} aria-pressed={sound} onClick={()=>void toggleSound()}>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}</button><button type="button" className="arena-skip" disabled={finished} onClick={()=>{setFrame(match.events.length);setPlaying(false);}}><SkipForward size={16}/><span>결과 보기</span></button></div>
    {finished&&<div className="arena-final"><div className={`arena-result-banner ${match.outcome}`}><div><span className="arena-eyebrow">{match.outcome==='win'?'VICTORY':match.outcome==='draw'?'DRAW':'NEXT TIME'}</span><h2>{OUTCOME_LABELS[match.outcome]}<small>{match.score.home} : {match.score.away}</small></h2><p>{match.story.headline}</p></div><div className="arena-prize"><Gem size={28}/><strong className="num">+{match.reward}</strong><span>다이아{replay?' · 지급 완료':' 지급 완료'}</span><small>아레나 점수 +{match.points} AP</small></div></div>
     <div className="arena-mvp"><span className="arena-mvp-label"><Trophy size={19}/>PLAYER OF THE MATCH</span>{matchMvp&&<><Face player={matchMvp}/><div><strong>{matchMvp.name}</strong><span>{match.mvp.side==='home'?'내 팀':'상대 팀'} · {matchMvp.position}</span></div><b className="num">{match.mvp.rating.toFixed(1)}</b></>}<p>{match.story.key}</p></div>
     <div className="arena-result-tabs" role="tablist" aria-label="경기 결과 상세">{([['summary','경기 분석'],['ratings','선수 평점'],['timeline','하이라이트']]as const).map(([id,label])=><button type="button" key={id} role="tab" id={`arena-tab-${id}`} aria-selected={tab===id} aria-controls="arena-result-detail" onClick={()=>setTab(id)}>{label}</button>)}</div>
     <div id="arena-result-detail" role="tabpanel" aria-labelledby={`arena-tab-${tab}`}>{tab==='summary'?<div className="arena-analysis"><div><Radar home={match.home.attributes} away={match.away.attributes}/><div className="arena-chart-legend"><span>내 팀</span><span>상대 팀</span></div></div><StatComparison match={match}/></div>:tab==='ratings'?<div className="arena-rating-columns"><RatingTable match={match} side="home"/><RatingTable match={match} side="away"/></div>:<div className="arena-timeline">{match.events.filter(e=>['goal','save','red','penalty','half'].includes(e.kind)).map((e,i)=><div key={i} className={e.kind}><b className="num">{e.minute}′</b><span>{e.kind==='goal'?'⚽':e.kind==='red'?'🟥':e.kind==='save'?'🧤':'•'}</span><p>{e.text}</p></div>)}</div>}</div>
     <div className="arena-next"><button className="button secondary" type="button" onClick={lobby}>전술 다시 고르기</button><button className="button primary" type="button" disabled={!canStart} onClick={()=>void start()}><Swords size={17}/>{state.remaining?'다음 상대 찾기':'오늘의 도전 완료'}<ArrowRight size={16}/></button></div><p className="arena-replay-note">결과는 매칭 시점의 스쿼드로 확정됩니다. 다시보기는 횟수와 보상을 추가로 사용하지 않습니다.</p>
    </div>}
   </section>:<div className="arena-main-grid"><section className="arena-card arena-squad"><div className="arena-section-head"><div><span className="arena-eyebrow">MY STARTING XI</span><h2>내 스쿼드</h2></div>{team&&<span className="arena-formation">{team.formation}</span>}<Link href="/squad">스쿼드 관리<ChevronRight size={14}/></Link></div>
    {team?<><SquadPitch team={team} captain={captain??team.captain} onCaptain={setCaptain}/><div className="arena-squad-meta"><span><Users size={14}/>구단 연계 <b>+{team.chemistry}</b></span><span><Flag size={14}/>선수를 눌러 주장 선택</span><span>최근 기록 {team.players.filter(p=>p.appearances>0).length}/11명</span></div></>:<div className="arena-incomplete"><div className="arena-empty-shirts">{Array.from({length:11},(_,i)=><i key={i} style={{'--shirt-delay':`${i*.04}s`}as CSSProperties}>{i+1}</i>)}</div><h3>11명이 모이면 이야기가 시작됩니다.</h3><p>선수를 영입하고 현재 포메이션의 모든 자리를 채워 주세요.<br/>주전 11명의 소유·포지션이 맞으면 아레나에 참가할 수 있습니다.</p><Link className="button primary" href="/squad">스쿼드 완성하기<ArrowRight size={16}/></Link></div>}
   </section><section className="arena-card arena-preparation"><div className="arena-section-head"><div><span className="arena-eyebrow">MATCH PLAN</span><h2>이번 경기의 한 수</h2></div>{team&&<strong className="arena-overall num">{Math.round(team.overall)}<small>TEAM OVR</small></strong>}</div>
    {team&&<div className="arena-preview-analysis"><Radar home={team.attributes}/><Metrics home={team.attributes}/></div>}
    <fieldset className="arena-tactics"><legend>플레이 스타일</legend>{tactics.map(([id,t])=>{const Icon=TacticIcons[id];return <label key={id} className={tactic===id?'selected':''}><input type="radio" name="arena-tactic" value={id} checked={tactic===id} onChange={()=>setTactic(id)}/><Icon size={22}/><span><strong>{t.name}</strong><small>{t.tag}</small></span>{tactic===id&&<Check size={15}/>}</label>;})}</fieldset><p className="arena-tactic-description">{ARENA_TACTICS[tactic].description}</p><div className="arena-tactic-cycle"><span>점유</span><ChevronRight size={12}/><span>역습</span><ChevronRight size={12}/><span>압박</span><ChevronRight size={12}/><span>점유</span><small>앞 전술이 뒤 전술에 유리</small></div>
    <button className="arena-start" type="button" disabled={!canStart} onClick={()=>void start()}>{busy?<LoaderCircle className="spin" size={22}/>:<Swords size={22}/>}<span>{nonce.current?'경기 결과 다시 확인':!state.enabled?'아레나 점검 중':!state.remaining?'오늘의 도전 완료':'무작위 상대와 대결'}<small>{!state.complete?'주전 11명을 먼저 완성해 주세요':!state.opponents?'상대 스쿼드를 기다리고 있어요':`${state.opponents}명의 완성된 스쿼드 중 랜덤 매칭`}</small></span><ArrowRight size={20}/></button>
    <div className="arena-start-reward"><Gem size={15}/>{state.rewardOn==='play'?'매 경기':'승리 시'} 다이아 {state.reward}개 · 참가 비용 없음</div>
   </section></div>}
   <div className="arena-bottom-grid"><Career state={state}/><section className="arena-card arena-history"><div className="arena-section-head"><div><span className="arena-eyebrow">MATCH ARCHIVE</span><h2>최근 경기</h2></div><span>최근 20경기</span></div>{state.history.length?<div className="arena-history-list">{state.history.map(h=><button type="button" key={h.id} disabled={busy||!h.replayAvailable} onClick={()=>void openReplay(h.id)}><b className={`arena-history-outcome ${h.outcome}`}>{OUTCOME_LABELS[h.outcome]}</b><span><strong>{h.opponent}</strong><small>{new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(h.createdAt))}</small></span><strong className="num">{h.homeGoals}<i>:</i>{h.awayGoals}</strong><span className="arena-history-gem"><Gem size={12}/>{h.reward}</span><Play size={15}/></button>)}</div>:<div className="arena-history-empty"><Swords size={31}/><h3>첫 경기를 기다리고 있어요.</h3><p>짜릿했던 승부는 다시보기로 남습니다.</p></div>}</section></div>
   <section className="arena-card arena-leaderboard"><div className="arena-section-head"><div><span className="arena-eyebrow">HALL OF MANAGERS</span><h2>아레나 리더보드</h2></div><p>승리 +25 · 무승부 +10 · 패배 +3 AP</p></div>{state.leaderboard.length?<div className="arena-ladder-list">{state.leaderboard.map((p,i)=><div key={p.userId} className={p.userId===userId?'me':''}><b className="num">{i<3?<Trophy size={18}/>:i+1}</b><span><strong>{p.nickname}{p.userId===userId&&<small>나</small>}</strong><small>{arenaTier(p.points)}</small></span><span>{p.wins}승 · {p.played}경기</span><strong className="num">{p.points.toLocaleString()}<small> AP</small></strong></div>)}</div>:<div className="arena-ladder-empty"><Sparkles size={21}/>첫 기록의 주인공이 되어 보세요.</div>}</section>
  </>}
  <section className="arena-guide"><details><summary><Swords size={17}/>아레나는 어떻게 진행되나요?</summary><div><p>실제 유저의 완성된 주전 11명 스쿼드 중 무작위 상대를 선택합니다. 상대의 접속 여부와 상관없이 매칭 시점에 저장한 두 팀으로 경기를 시뮬레이션합니다. 상대의 도전 횟수나 재화는 변경되지 않습니다.</p><p>최근 5회의 유효 출전에서 득점·유효슈팅·찬스 생성·패스 성공률·태클·가로채기·선방 지표를 90분당으로 환산합니다. 출전 기록이 부족하면 기본값 50에 가깝게 보정합니다. 같은 구단 선수의 연계, 주장, 전술 상성, 경기 중 변수도 승부에 영향을 줍니다.</p><p>도전은 한국 시간 기준 하루 10회입니다. {state.rewardOn==='play'?'참가':'승리'} 보상은 다이아 {state.reward}개이며 한 경기에서 한 번만 지급됩니다. 네트워크 오류가 발생하면 같은 요청으로 이어집니다. 최근 20경기의 전체 다시보기를 제공합니다.</p></div></details></section>
 </div>;
}
