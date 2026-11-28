export function arenaTeam(id='home',tactic='balanced',quality=1){
 const positions=['GK','DF','DF','DF','DF','MF','MF','MF','FW','FW','FW'];
 return{id,nickname:id,avatar:null,formation:'4-3-3',tactic,captain:null,players:positions.map((position,i)=>({id:`${id}-${i}`,name:`선수 ${i}`,position,clubId:`club-${i%3}`,clubName:'구단',nation:'KR',photo:null,slot:i,minutes:450,appearances:5,form:5,reference:5,stats:{goals:position==='FW'?quality*2:0,assists:quality,keyPass:quality*5,onTarget:quality*6,shots:quality*12,dribbles:quality*6,tackles:quality*8,interceptions:quality*4,clearances:quality*12,recoveries:quality*18,passes:200,completed:Math.min(200,130+quality*20),duelsWon:quality*12,duelsLost:12,saves:quality*16,conceded:4/quality,errors:0,bigMiss:1}}))};
}
