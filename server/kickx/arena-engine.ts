/** Deterministic football simulation. Only the server chooses and persists its seed. */
import {ARENA_VERSION,arenaLeadership,type ArenaAttributes,type ArenaRawTeam,type ArenaTeam,type ArenaPlayer,type ArenaResult,type ArenaEvent,type ArenaSide,type ArenaRating,type ArenaMatchStats,type ArenaTactic}from '../../lib/kickx/arena';
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
const round=(n:number,p=1)=>Math.round(n*10**p)/10**p;
const mean=(ns:number[])=>ns.length?ns.reduce((a,b)=>a+b,0)/ns.length:50;
export function arenaRandom(seed:string){let h=2166136261;for(let i=0;i<seed.length;i++)h=Math.imul(h^seed.charCodeAt(i),16777619);return()=>{h+=0x6D2B79F5;let n=h;n=Math.imul(n^n>>>15,n|1);n^=n+Math.imul(n^n>>>7,n|61);return((n^n>>>14)>>>0)/4294967296;};}
export function buildArenaTeam(raw:ArenaRawTeam):ArenaTeam{
 if(raw.players.length!==11||new Set(raw.players.map(p=>p.id)).size!==11||raw.players.filter(p=>p.position==='GK').length!==1)throw Error('ARENA_INCOMPLETE_SQUAD');
 const players:ArenaPlayer[]=raw.players.map(p=>{
  const s=p.stats,valid=(key:string)=>typeof s[key]==='number'&&Number.isFinite(s[key])&&s[key]!>=0?s[key]!:null;
  const per90=(key:string)=>{const n=valid(key);return n==null?null:n*90/Math.max(p.minutes,30);};
  const confidence=clamp(p.minutes/360,0,1),score=(base:number,terms:[string,number][])=>{
   const present=terms.filter(([key])=>per90(key)!=null);if(!present.length)return 50;
   const value=base+present.reduce((n,[key,w])=>n+per90(key)!*w,0);
   return round(clamp(50+(clamp(value,22,96)-50)*confidence,30,96));
  };
  const passes=valid('passes'),completed=valid('completed'),accuracy=passes!=null&&passes>0&&completed!=null&&completed<=passes?completed/passes:null;
  const duelWon=valid('duelsWon'),duelLost=valid('duelsLost'),duel=duelWon!=null&&duelLost!=null&&duelWon+duelLost>0?duelWon/(duelWon+duelLost):null;
  const form=p.form!=null&&p.reference!=null&&p.reference>0?clamp((p.form-p.reference)/Math.max(p.reference,1),-1,1)*4:0;
  const attributes:ArenaAttributes={
   attack:score(43,[['goals',28],['onTarget',7],['shots',1.5],['bigMiss',-4]]),
   creation:score(45,[['assists',25],['keyPass',7],['dribbles',3]]),
   control:accuracy==null?50:round(clamp(50+((accuracy-.72)*110+(duel==null?0:(duel-.5)*10))*confidence,30,96)),
   defense:score(42,[['tackles',6],['interceptions',6],['clearances',2],['recoveries',2],['errors',-8]]),
   keeping:p.position==='GK'?score(51,[['saves',5],['conceded',-5],['errors',-9]]):50,
  };
  for(const key of Object.keys(attributes)as(keyof ArenaAttributes)[])attributes[key]=round(clamp(attributes[key]+form,25,98));
  const overall=p.position==='GK'?attributes.keeping*.7+attributes.control*.15+attributes.defense*.15:p.position==='DF'?attributes.defense*.6+attributes.control*.25+attributes.creation*.15:p.position==='MF'?attributes.creation*.35+attributes.control*.4+attributes.defense*.15+attributes.attack*.1:attributes.attack*.6+attributes.creation*.25+attributes.control*.15;
  const identity={id:p.id,name:p.name,position:p.position,clubId:p.clubId,clubName:p.clubName,nation:p.nation,photo:p.photo,slot:p.slot,minutes:p.minutes,appearances:p.appearances};
  return{...identity,attributes,overall:round(overall),form:round(form),confidence:round(confidence,2),captain:false};
 });
 const captain=players.find(p=>p.id===raw.captain)??[...players].sort((a,b)=>b.overall-a.overall||a.slot-b.slot)[0];captain.captain=true;
 let links=0;
 for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++)if(players[i].clubId&&players[i].clubId===players[j].clubId)links++;
 const chemistry=Math.min(8,Math.floor(links/2)),leadership=arenaLeadership(captain.overall);
 const weight=(key:keyof ArenaAttributes,weights:Record<string,number>)=>round(clamp(players.reduce((sum,p)=>sum+p.attributes[key]*weights[p.position],0)/players.reduce((sum,p)=>sum+weights[p.position],0)+chemistry*.3+leadership,25,99));
 const attributes:ArenaAttributes={attack:weight('attack',{GK:0,DF:.12,MF:.6,FW:1}),creation:weight('creation',{GK:.05,DF:.2,MF:1,FW:.5}),control:weight('control',{GK:.2,DF:.65,MF:1,FW:.4}),defense:weight('defense',{GK:.2,DF:1,MF:.5,FW:.12}),keeping:round(players.find(p=>p.position==='GK')!.attributes.keeping+leadership*.5)};
 return{id:raw.id,nickname:raw.nickname,avatar:raw.avatar,formation:raw.formation,tactic:raw.tactic in {balanced:1,possession:1,press:1,counter:1}?raw.tactic:'balanced',captain:captain.id,players,attributes,overall:round(mean(Object.values(attributes))),chemistry,links};
}
const beats:Record<ArenaTactic,ArenaTactic|null>={balanced:null,possession:'counter',press:'possession',counter:'press'};
export function tacticEdge(a:ArenaTactic,b:ArenaTactic){return beats[a]===b?.055:beats[b]===a?-.055:0;}
export function simulateArena(input:{id:string;seed:string;createdAt:string;home:ArenaRawTeam;away:ArenaRawTeam}):ArenaResult{
 const random=arenaRandom(input.seed),home=buildArenaTeam(input.home),away=buildArenaTeam(input.away),teams={home,away};
 const weather=(['clear','rain','night']as const)[Math.floor(random()*3)];
 const events:ArenaEvent[]=[{minute:0,kind:'kickoff',side:null,text:'킥오프! 11명의 조합이 하나의 팀이 되는 시간입니다.'}],score={home:0,away:0};
 const createStats=():ArenaMatchStats=>({possession:50,shots:0,onTarget:0,xg:0,corners:0,saves:0,fouls:0,passes:0,passAccuracy:0});
 const stats={home:createStats(),away:createStats()};
 const makeRatings=(t:ArenaTeam):ArenaRating[]=>t.players.map(p=>({playerId:p.id,rating:6.3,goals:0,assists:0,saves:0,tackles:0,yellow:false,red:false}));
 const ratings={home:makeRatings(home),away:makeRatings(away)},dismissed={home:new Set<string>(),away:new Set<string>()};
 const momentum={home:0,away:0},possessions={home:0,away:0};let lowestHomeMargin=0,turningMinute=0,half=false;
 const pick=(side:ArenaSide,role:'shooter'|'creator'|'defender'|'keeper')=>{
  const active=teams[side].players.filter(p=>!dismissed[side].has(p.id));
  if(role==='keeper')return active.find(p=>p.position==='GK')??active[0];
  const weight=(p:ArenaPlayer)=>role==='shooter'?(p.position==='FW'?5:p.position==='MF'?2.2:p.position==='DF'?.6:.03)*(p.attributes.attack/50):role==='creator'?(p.position==='MF'?4:p.position==='FW'?2:p.position==='DF'?1:.2)*(p.attributes.creation/50):(p.position==='DF'?4:p.position==='MF'?2:p.position==='GK'?.1:.4)*(p.attributes.defense/50);
  let at=random()*active.reduce((n,p)=>n+weight(p),0);return active.find(p=>(at-=weight(p))<=0)??active[0];
 };
 const rating=(side:ArenaSide,id:string)=>ratings[side].find(p=>p.playerId===id)!;
 const line=(choices:string[])=>choices[Math.floor(random()*choices.length)];
 const goal=(side:ArenaSide,player:ArenaPlayer,minute:number,assist:ArenaPlayer|undefined,penalty=false)=>{
  score[side]++;rating(side,player.id).goals++;rating(side,player.id).rating+=1.25;
  if(assist&&assist.id!==player.id){rating(side,assist.id).assists++;rating(side,assist.id).rating+=.7;}
  const name=player.name,text=penalty?`${name}, 침착한 페널티킥! 골키퍼를 속였습니다!`:line([`${name}! 골문 구석을 찌르는 완벽한 마무리!`,`${assist&&assist.id!==player.id?assist.name+'의 패스를 받은 ':''}${name}, 골망을 흔듭니다!`,`${name}, 이 기회를 놓치지 않습니다! 관중석이 들썩입니다!`]);
  events.push({minute,kind:'goal',side,playerId:player.id,...(assist&&assist.id!==player.id?{assistId:assist.id}:{}),text});
  momentum[side]=.035;momentum[side==='home'?'away':'home']=-.015;
  if(side==='home'&&score.home>=score.away)turningMinute=minute;
 };
 for(let minute=3;minute<=93;minute+=3){
  if(!half&&minute>45){half=true;events.push({minute:45,kind:'half',side:null,text:`전반 종료 ${score.home} : ${score.away}. 후반에는 전술의 체력 부담과 추격 의지가 승부를 바꿉니다.`});}
  const power=(side:ArenaSide)=>{
   const t=teams[side],other=teams[side==='home'?'away':'home'],a=t.attributes;
   const control=a.control*.55+a.creation*.3+a.defense*.15;
   return control/100+(t.tactic==='possession'?.09:t.tactic==='press'?(minute<60?.045:-.045):t.tactic==='counter'?-.055:0)+tacticEdge(t.tactic,other.tactic)+momentum[side]-dismissed[side].size*.085-(weather==='rain'&&t.tactic==='possession'?.025:0);
  };
  const hp=power('home'),ap=power('away'),homeChance=clamp(.5+(hp-ap)*.5,.25,.75),side:ArenaSide=random()<homeChance?'home':'away',opposite:ArenaSide=side==='home'?'away':'home';
  const t=teams[side],opp=teams[opposite],creator=pick(side,'creator'),defender=pick(opposite,'defender'),keeper=pick(opposite,'keeper');
  possessions[side]++;momentum.home*=.85;momentum.away*=.85;
  const passes=Math.round(8+random()*14)*(t.tactic==='possession'?1.3:1);stats[side].passes+=Math.round(passes);
  const roll=random();
  if(roll<.09){
   stats[opposite].fouls++;const card=rating(opposite,defender.id);
   if(card.yellow&&random()<.2&&dismissed[opposite].size<2&&defender.position!=='GK'){
    card.red=true;card.rating-=1.2;dismissed[opposite].add(defender.id);events.push({minute,kind:'red',side:opposite,playerId:defender.id,text:`${defender.name}, 두 번째 경고로 퇴장! 수적 열세를 버텨야 합니다.`});
   }else{card.yellow=true;card.rating-=.2;events.push({minute,kind:'yellow',side:opposite,playerId:defender.id,text:`${defender.name}의 거친 압박. 옐로카드가 나왔습니다.`});}
  }else if(roll<.35){
   rating(opposite,defender.id).tackles++;rating(opposite,defender.id).rating+=.12;
   events.push({minute,kind:'tackle',side:opposite,playerId:defender.id,text:line([`${defender.name}, 정확한 태클로 공격 흐름을 끊습니다.`,`${defender.name}의 가로채기! 빠르게 공수를 전환합니다.`,`${defender.name}, 위험한 공간을 먼저 읽고 차단합니다.`])});
  }else if(roll<.48){
   events.push({minute,kind:'build',side,playerId:creator.id,text:line([`${creator.name}, 짧은 패스로 상대 압박을 풀어냅니다.`,`${creator.name}의 시야가 빛납니다. 반대편 공간으로 전개합니다.`,`${creator.name}, 볼을 지키며 팀의 호흡을 맞춥니다.`])});
  }else{
   const shooter=pick(side,'shooter'),tired=t.tactic==='press'&&minute>60?.035:0,edge=tacticEdge(t.tactic,opp.tactic),chasing=minute>60&&score[side]<score[opposite]?.035:0;
   const penalty=random()<.055,quality=clamp(.13+(shooter.attributes.attack-50)/250+(t.attributes.creation-opp.attributes.defense)/350+edge+chasing-tired+momentum[side]+(t.tactic==='counter'?.025:0)-(weather==='rain'?.012:0),.045,.45),xg=penalty?.76:round(quality+random()*.07,2);
   stats[side].shots++;stats[side].xg+=xg;
   if(penalty)events.push({minute,kind:'penalty',side,playerId:shooter.id,text:`페널티킥 선언! ${shooter.name}이 볼을 놓습니다.`});
   const onTarget=penalty||random()<clamp(.49+(shooter.attributes.attack-opp.attributes.defense)/240,.28,.79);
   if(onTarget){
    stats[side].onTarget++;
    const conversion=penalty?clamp(.77+(shooter.attributes.attack-keeper.attributes.keeping)/400,.57,.9):clamp(xg*2+(shooter.attributes.attack-keeper.attributes.keeping)/240,.06,.76);
    if(random()<conversion)goal(side,shooter,minute,penalty?undefined:creator,penalty);
    else{
     stats[opposite].saves++;rating(opposite,keeper.id).saves++;rating(opposite,keeper.id).rating+=.19;
     if(random()<.3){stats[side].corners++;events.push({minute,kind:'corner',side,playerId:shooter.id,text:`${keeper.name}의 손끝 선방! ${t.nickname}의 코너킥으로 이어집니다.`,xg});}
     else events.push({minute,kind:'save',side:opposite,playerId:keeper.id,text:line([`${keeper.name}, 몸을 날려 결정적인 슈팅을 막아냅니다!`,`${keeper.name}의 슈퍼 세이브! 실점 위기를 넘깁니다.`,`${keeper.name}, 끝까지 공을 보고 잡아냅니다.`]),xg});
    }
   }else{rating(side,shooter.id).rating-=.05;events.push({minute,kind:'miss',side,playerId:shooter.id,text:line([`${shooter.name}의 슈팅! 아쉽게 골문을 벗어납니다.`,`${shooter.name}, 골대를 노렸지만 수비 압박에 흔들렸습니다.`,`${shooter.name}에게 찾아온 기회, 공이 크로스바 위로 향합니다.`]),xg});}
  }
  lowestHomeMargin=Math.min(lowestHomeMargin,score.home-score.away);
 }
 const outcome=score.home>score.away?'win':score.home<score.away?'loss':'draw',comeback=outcome==='win'&&lowestHomeMargin<0,upset=outcome==='win'&&home.overall+5<away.overall;
 for(const side of['home','away']as const){
  const opposite=side==='home'?'away':'home';stats[side].possession=Math.round(possessions[side]/31*100);stats[side].xg=round(stats[side].xg,2);stats[side].passAccuracy=Math.round(clamp(68+teams[side].attributes.control*.22+(teams[side].tactic==='possession'?3:0)-(weather==='rain'?5:0)-dismissed[side].size*2,50,96));
  for(const r of ratings[side]){const p=teams[side].players.find(p=>p.id===r.playerId)!;r.rating=round(clamp(r.rating+(score[side]>score[opposite]?.35:score[side]<score[opposite]?-.25:0)+((p.position==='GK'||p.position==='DF')?(score[opposite]===0?.6:-score[opposite]*.16):0),3,10));}
 }
 stats.away.possession=100-stats.home.possession;
 const allRatings=([...ratings.home.map(r=>({...r,side:'home'as const})),...ratings.away.map(r=>({...r,side:'away'as const}))]).sort((a,b)=>b.rating-a.rating||b.goals-a.goals||b.saves-a.saves);
 const mvp=allRatings[0],hatTrick=ratings.home.some(p=>p.goals>=3);
 events.push({minute:93,kind:'full',side:null,text:`경기 종료! ${home.nickname} ${score.home} : ${score.away} ${away.nickname}.`});
 const winner=outcome==='win'?home:outcome==='loss'?away:null,mvpPlayer=teams[mvp.side].players.find(p=>p.id===mvp.playerId)!;
 const headline=comeback?'끝까지 포기하지 않은 역전 드라마':upset?'전력 차이를 뒤집은 자이언트 킬링':outcome==='draw'?'마지막까지 팽팽했던 승부':Math.abs(score.home-score.away)>=3?'완벽한 호흡, 압도적인 한 판':`${winner!.nickname}, 한 끗의 집중력으로 승리`;
 return{version:ARENA_VERSION,id:input.id,createdAt:input.createdAt,home,away,weather,score,events,stats,ratings,mvp:{side:mvp.side,playerId:mvp.playerId,rating:mvp.rating},outcome,reward:0,points:0,story:{headline,key:`${mvpPlayer.name}의 평점 ${mvp.rating}. ${stats.home.possession>=60?'중원을 장악한 패스 플레이가 경기의 흐름을 만들었습니다.':stats.home.saves>=5?'골키퍼의 선방이 승부를 오래 붙잡았습니다.':home.tactic!==away.tactic?'서로 다른 전술과 선수 조합이 승부를 갈랐습니다.':'선수들의 결정력과 수비 집중력이 마지막 차이를 만들었습니다.'}`,comeback,upset,hatTrick,turningMinute}};
}
