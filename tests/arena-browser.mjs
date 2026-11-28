import assert from 'node:assert/strict';
import {spawn}from 'node:child_process';
import {randomUUID}from 'node:crypto';
import {mkdir,writeFile}from 'node:fs/promises';
import {resolve}from 'node:path';
import {pathToFileURL}from 'node:url';
import {loadTs}from './load-ts.mjs';
import {arenaTeam}from './arena-fixtures.mjs';
const {chromium}=await import(pathToFileURL(resolve(process.env.KICKX_BROWSER_MODULE||'/tmp/kickx-browser','node_modules/playwright/index.mjs')).href);
const arena=loadTs('../lib/kickx/arena.ts'),engine=loadTs('../server/kickx/arena-engine.ts',{'../../lib/kickx/arena':arena});
const mock=loadTs('../server/kickx/mock-data.ts',{'server-only':{},'@/lib/kickx/squad':loadTs('../lib/kickx/squad.ts')});
const base='http://localhost:3117',server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','localhost','-p','3117'],{stdio:'ignore',env:{...process.env,KICKX_DATABASE_ENABLED:'false'}});
const errors=[],checks=[];let browser;
try{
 for(let i=0;i<45;i++){try{if((await fetch(base+'/arena',{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}if(i===44)throw Error('Arena test server did not start');await new Promise(r=>setTimeout(r,500));}
 await mkdir('test-artifacts',{recursive:true});browser=await chromium.launch({executablePath:process.env.KICKX_CHROMIUM_PATH||undefined,args:JSON.parse(process.env.KICKX_CHROMIUM_ARGS||'[]')});
 for(const width of[320,390,768,1440]){
  let platform=structuredClone({...mock.mockPublicData(),session:mock.mockSession,member:mock.mockMemberData()});
  const home=arenaTeam(platform.session.userId),away=arenaTeam('00000000-0000-0000-0000-000000007702');home.nickname='나의 스쿼드';away.nickname='상대 감독';
  let state={...arena.emptyArena(),day:'2026-11-29',resetsAt:new Date(Date.now()+86400000).toISOString(),complete:true,opponents:3,team:engine.buildArenaTeam(home)};
  let starts=0,requests=[],replays=0,denyFirst=width===390;
  const matches=new Map(),byNonce=new Map(),context=await browser.newContext({viewport:{width,height:1000},timezoneId:'Asia/Seoul'});
  await context.addInitScript(()=>localStorage.setItem('kickx:price-reveal','off'));
  await context.route('**/api/**',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.pathname==='/api/kickx')return route.fulfill({json:{status:'ready',data:platform}});
   if(u.pathname==='/api/kickx/arena'){
    if(req.method()==='GET')return route.fulfill({json:{status:'ready',data:state}});
    const body=req.postDataJSON();assert.equal(body.userId,undefined);assert.equal(body.opponentId,undefined);assert.equal(body.seed,undefined);assert.equal(body.score,undefined);
    if(body.action==='replay'){replays++;return route.fulfill({json:{state,match:matches.get(body.matchId)}});}
    requests.push(body.requestId);if(denyFirst){denyFirst=false;return route.fulfill({status:503,json:{error:'테스트 연결 지연. 같은 경기로 다시 확인해 주세요.'}});}
    let result=byNonce.get(body.requestId);
    if(!result){
     starts++;const raw=structuredClone(home);raw.tactic=body.tactic;raw.captain=body.captain;
     for(let i=0;i<100;i++){result=engine.simulateArena({id:randomUUID(),createdAt:new Date().toISOString(),seed:`browser-${i}`,home:raw,away});if(result.outcome==='win')break;}
     assert.equal(result.outcome,'win');result.reward=3;result.points=25;byNonce.set(body.requestId,result);matches.set(result.id,result);
     state={...state,used:state.used+1,remaining:state.remaining-1,diamonds:state.diamonds+3,career:{...state.career,played:state.career.played+1,wins:state.career.wins+1,points:state.career.points+25,streak:state.career.streak+1,bestStreak:state.career.bestStreak+1},history:[{id:result.id,createdAt:result.createdAt,opponent:result.away.nickname,homeGoals:result.score.home,awayGoals:result.score.away,outcome:'win',reward:3,replayAvailable:true},...state.history]};
    }
    return route.fulfill({json:{state,match:result}});
   }
   if(u.pathname==='/api/kickx/notifications')return route.fulfill({json:{status:'ready',data:u.searchParams.has('summary')?{hasUnread:false,matchNotifications:true,commentNotifications:true,replyNotifications:true}:{items:[],hasMore:false,hasUnread:false}}});
   return route.fulfill({json:{status:'ready',data:{items:[],catalog:[],inventory:{},loadout:{},attendance:[],unclaimedDaily:[],daily:{items:[]},weekly:{items:[]}}}});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  console.log(`Checking arena at ${width}px`);
  await page.goto(base+'/arena',{waitUntil:'networkidle'});await page.locator('.arena-lineup-player').last().waitFor();
  assert.equal(await page.locator('.arena-lineup-player').count(),11);
  const nav=await page.locator('.main-nav a').allTextContents();assert.equal(nav[nav.indexOf('포인트 상점')+1],'PvP 아레나');
  await page.getByRole('radio',{name:/게겐프레스/}).check();await page.getByRole('radio',{name:'선수 10 주장 선택',exact:true}).check();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${width}px lobby overflow`);
  await page.screenshot({path:`test-artifacts/arena-lobby-${width}.png`,fullPage:true});
  await page.getByRole('button',{name:/무작위 상대와 대결/}).click();
  if(width===390){await page.getByText('테스트 연결 지연. 같은 경기로 다시 확인해 주세요.').waitFor();await page.getByRole('button',{name:/경기 결과 다시 확인/}).click();assert.equal(requests[0],requests[1]);}
  await page.locator('.arena-live-pitch').waitFor();assert.equal(await page.locator('.arena-dot').count(),22);
  await page.getByRole('button',{name:'4x',exact:true}).click();await page.getByRole('button',{name:'일시정지',exact:true}).click();
  await page.getByRole('button',{name:'결과 보기',exact:true}).click();await page.locator('.arena-result-banner.win').waitFor();
  assert.equal(starts,1);assert.equal(state.used,1);assert.equal(state.diamonds,3);
  await page.waitForFunction(()=>document.querySelector('.arena-diamonds strong')?.textContent==='3');
  assert.match(await page.locator('.arena-diamonds').innerText(),/3/);assert.match(await page.locator('.arena-prize').innerText(),/\+3/);
  await page.getByRole('tab',{name:'선수 평점',exact:true}).click();assert.equal(await page.locator('.arena-ratings>div').count(),22);
  await page.getByRole('tab',{name:'하이라이트',exact:true}).click();assert(await page.locator('.arena-timeline>div').count()>0);
  await page.getByRole('tab',{name:'경기 분석',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${width}px result overflow`);
  await page.screenshot({path:`test-artifacts/arena-result-${width}.png`,fullPage:true});
  await page.locator('.arena-history-list>button').first().click();await page.getByRole('button',{name:'결과 보기',exact:true}).click();await page.locator('.arena-final').waitFor();assert.equal(replays,1);assert.equal(starts,1);assert.equal(state.used,1);assert.equal(state.diamonds,3);
  state={...state,remaining:0,used:10};await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:/오늘의 도전 완료/}).waitFor();assert.equal(await page.getByRole('button',{name:/오늘의 도전 완료/}).isDisabled(),true);
  state={...state,remaining:10,used:0,complete:false,team:null};await page.reload({waitUntil:'networkidle'});await page.getByText('11명이 모이면 이야기가 시작됩니다.').waitFor();assert.equal(await page.locator('.arena-start').isDisabled(),true);
  platform={...platform,session:null,member:null};await page.reload({waitUntil:'networkidle'});assert.equal(await page.locator('.arena-lineup-player').count(),0);assert.equal(await page.locator('.arena-history').count(),0);
  checks.push({width,roster:11,menu:true,tactics:true,captain:true,players:22,result:true,ratings:22,replayWithoutCharge:true,dailyLimit:true,incompleteBlocked:true,guestPrivacy:true,overflow:false});await context.close();
 }
 assert.deepEqual(errors,[]);await writeFile('test-artifacts/arena-browser.json',JSON.stringify(checks,null,2));console.log(JSON.stringify(checks,null,2));
}finally{await browser?.close();server.kill();}
