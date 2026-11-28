export const ARENA_VERSION='squad-arena-v1';
export const ARENA_LIMIT=10;
export const ARENA_REWARD=3;
export const ARENA_TACTICS={
 balanced:{name:'밸런스',tag:'안정적인 공수 전환',description:'어느 상황에서도 흔들리지 않는 균형. 후반에도 전력을 고르게 유지합니다.',icon:'shield'},
 possession:{name:'티키타카',tag:'패스로 경기를 지배',description:'패스와 창의성으로 수비를 허뭅니다. 역습에 강하지만 강한 압박에 주의하세요.',icon:'target'},
 press:{name:'게겐프레스',tag:'높게 압박하고 빠르게 슈팅',description:'볼 회수와 수비 지표를 공격에 활용합니다. 점유 전술에 강하고 후반 체력 부담이 있습니다.',icon:'flame'},
 counter:{name:'역습',tag:'한 번의 기회를 날카롭게',description:'수비와 결정력으로 승부합니다. 압박 전술의 뒷공간을 노리며 점유 전술에 주의하세요.',icon:'bolt'},
} as const;
export type ArenaTactic=keyof typeof ARENA_TACTICS;
export type ArenaSide='home'|'away';
export type ArenaAttributes={attack:number;creation:number;control:number;defense:number;keeping:number};
export type ArenaRawPlayer={id:string;name:string;position:'GK'|'DF'|'MF'|'FW';clubId:string|null;clubName:string|null;nation:string|null;photo:string|null;slot:number;stats:Record<string,number|null>;minutes:number;appearances:number;form:number|null;reference:number|null};
export type ArenaRawTeam={id:string;nickname:string;avatar:string|null;formation:string;tactic:ArenaTactic;captain:string|null;players:ArenaRawPlayer[]};
export type ArenaPlayer=Omit<ArenaRawPlayer,'stats'|'reference'|'form'> & {attributes:ArenaAttributes;overall:number;form:number;confidence:number;captain:boolean};
export type ArenaTeam=Omit<ArenaRawTeam,'players'> & {players:ArenaPlayer[];attributes:ArenaAttributes;overall:number;chemistry:number;links:number};
export type ArenaEventKind='kickoff'|'build'|'tackle'|'chance'|'goal'|'save'|'miss'|'corner'|'yellow'|'red'|'penalty'|'half'|'full';
export type ArenaEvent={minute:number;kind:ArenaEventKind;side:ArenaSide|null;playerId?:string;assistId?:string;text:string;xg?:number};
export type ArenaMatchStats={possession:number;shots:number;onTarget:number;xg:number;corners:number;saves:number;fouls:number;passes:number;passAccuracy:number};
export type ArenaRating={playerId:string;rating:number;goals:number;assists:number;saves:number;tackles:number;yellow:boolean;red:boolean};
export type ArenaOutcome='win'|'draw'|'loss';
export type ArenaResult={version:string;id:string;createdAt:string;home:ArenaTeam;away:ArenaTeam;weather:'clear'|'rain'|'night';score:{home:number;away:number};events:ArenaEvent[];stats:{home:ArenaMatchStats;away:ArenaMatchStats};ratings:{home:ArenaRating[];away:ArenaRating[]};mvp:{side:ArenaSide;playerId:string;rating:number};outcome:ArenaOutcome;reward:number;points:number;story:{headline:string;key:string;comeback:boolean;upset:boolean;hatTrick:boolean;turningMinute:number}};
export type ArenaCareer={played:number;wins:number;draws:number;losses:number;points:number;streak:number;bestStreak:number;goalsFor:number;goalsAgainst:number;cleanSheets:number;comebacks:number;upsets:number;hatTricks:number};
export type ArenaSummary={id:string;createdAt:string;opponent:string;homeGoals:number;awayGoals:number;outcome:ArenaOutcome;reward:number;replayAvailable:boolean};
export type ArenaState={day:string;resetsAt:string;enabled:boolean;limit:number;used:number;remaining:number;reward:number;rewardOn:'win'|'play';diamonds:number;opponents:number;complete:boolean;team:ArenaTeam|null;career:ArenaCareer;history:ArenaSummary[];leaderboard:{userId:string;nickname:string;points:number;wins:number;played:number}[];recovered?:ArenaResult};
export type ArenaResponse={state:ArenaState;match:ArenaResult};
export const emptyArena=():ArenaState=>({day:'',resetsAt:'',enabled:true,limit:ARENA_LIMIT,used:0,remaining:ARENA_LIMIT,reward:ARENA_REWARD,rewardOn:'win',diamonds:0,opponents:0,complete:false,team:null,career:{played:0,wins:0,draws:0,losses:0,points:0,streak:0,bestStreak:0,goalsFor:0,goalsAgainst:0,cleanSheets:0,comebacks:0,upsets:0,hatTricks:0},history:[],leaderboard:[]});
export const ATTRIBUTE_LABELS:Record<keyof ArenaAttributes,string>={attack:'결정력',creation:'창의성',control:'패스',defense:'수비',keeping:'선방'};
export function arenaTier(points:number){return points>=1500?'다이아':points>=800?'플래티넘':points>=400?'골드':points>=150?'실버':points>=50?'브론즈':'루키';}
export const WEATHER_LABELS={clear:'맑음 · 표준 잔디',rain:'빗속의 승부 · 볼 컨트롤 주의',night:'야간 경기 · 조명 아래의 집중력'};
export const OUTCOME_LABELS={win:'승리',draw:'무승부',loss:'패배'};
export const arenaLeadership=(overall:number)=>Math.max(-.8,Math.min(1.8,(overall-50)/25));
export function arenaTeamAttributes(players:ArenaPlayer[],chemistry:number,captain:string|null):ArenaAttributes{
 const leader=players.find(p=>p.id===captain)??players[0],leadership=arenaLeadership(leader.overall);
 const cap=(n:number)=>Math.round(Math.max(25,Math.min(99,n))*10)/10;
 const weight=(key:keyof ArenaAttributes,weights:Record<string,number>)=>cap(players.reduce((sum,p)=>sum+p.attributes[key]*weights[p.position],0)/players.reduce((sum,p)=>sum+weights[p.position],0)+chemistry*.3+leadership);
 return{attack:weight('attack',{GK:0,DF:.12,MF:.6,FW:1}),creation:weight('creation',{GK:.05,DF:.2,MF:1,FW:.5}),control:weight('control',{GK:.2,DF:.65,MF:1,FW:.4}),defense:weight('defense',{GK:.2,DF:1,MF:.5,FW:.12}),keeping:cap((players.find(p=>p.position==='GK')?.attributes.keeping??50)+leadership*.5)};
}
export function previewArenaCaptain(team:ArenaTeam,captain:string|null):ArenaTeam{
 const next=team.players.find(p=>p.id===captain),old=team.players.find(p=>p.id===team.captain);
 if(!next||!old||next.id===old.id)return team;
 const attributes=arenaTeamAttributes(team.players,team.chemistry,next.id);
 return{...team,captain:next.id,players:team.players.map(p=>({...p,captain:p.id===next.id})),attributes,overall:Math.round(Object.values(attributes).reduce((n,x)=>n+x,0)/5*10)/10};
}
