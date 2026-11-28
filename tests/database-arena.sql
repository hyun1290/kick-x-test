-- Disposable identities only. Real wallets, sources and squads are never seeded here.
begin;
update public.kickx_policy set version='prototype-v1',club_competitions_enabled=false;
insert into auth.users(id)values('00000000-0000-0000-0000-000000008101'),('00000000-0000-0000-0000-000000008102'),('00000000-0000-0000-0000-000000008103');
insert into public.profiles(id,nickname)values('00000000-0000-0000-0000-000000008101','아레나 홈'),('00000000-0000-0000-0000-000000008102','아레나 원정'),('00000000-0000-0000-0000-000000008103','미완성 감독');
insert into public.leagues(id,name)values('bsd-1','Arena test league')on conflict do nothing;
insert into public.teams(id,name,league_id)values('arena-club','아레나 테스트 구단','bsd-1');
insert into public.players(id,name,position,team_id,provider)
select 'arena-player-'||i,'선수 '||i,case when i=1 then'GK'when i<=5 then'DF'when i<=8 then'MF'else'FW'end,'arena-club','bsd'from generate_series(1,11)i;
insert into public.player_market_snapshots(id,price,pricing_rule_version,pricing_status)select id,50000,'prototype-v1','ready'from public.players where id like'arena-player-%';
do $$declare u uuid;p record;q jsonb;begin foreach u in array array['00000000-0000-0000-0000-000000008101'::uuid,'00000000-0000-0000-0000-000000008102'::uuid]loop
 perform set_config('request.jwt.claim.sub',u::text,true);perform public.kickx_open_wallet();
 for p in select id from public.players where id like'arena-player-%'order by id loop q:=public.kickx_quote(p.id,'buy');perform public.kickx_trade((q->>'id')::uuid,gen_random_uuid());end loop;
 end loop;perform set_config('request.jwt.claim.sub','',true);end $$;
insert into public.squads(user_id,formation_id,slots)
select u.id,'4-3-3',array(select'arena-player-'||i from generate_series(1,11)i)from auth.users u where u.id in('00000000-0000-0000-0000-000000008101','00000000-0000-0000-0000-000000008102')
on conflict(user_id)do update set formation_id=excluded.formation_id,slots=excluded.slots;
create function pg_temp.arena_assert(ok boolean,msg text)returns void language plpgsql as $$begin if ok is distinct from true then raise exception'%',msg;end if;end $$;
create function pg_temp.arena_error(command text,expected text)returns void language plpgsql as $$begin begin execute command;exception when others then if sqlerrm=expected or sqlstate=expected then return;else raise;end if;end;raise exception'Expected %',expected;end $$;
create function pg_temp.arena_result(id uuid,h integer,a integer)returns jsonb language sql as $$
 select jsonb_build_object('version','squad-arena-v1','id',id,'home',jsonb_build_object('id','00000000-0000-0000-0000-000000008101'),
 'away',jsonb_build_object('id','00000000-0000-0000-0000-000000008102'),'score',jsonb_build_object('home',h,'away',a),
 'events','[{"minute":0,"kind":"kickoff","side":null}]'::jsonb||coalesce((select jsonb_agg(jsonb_build_object('minute',i*3,'kind','goal','side','home'))from generate_series(1,h)i),'[]')||coalesce((select jsonb_agg(jsonb_build_object('minute',i*3,'kind','goal','side','away'))from generate_series(1,a)i),'[]')||'[{"minute":45,"kind":"half","side":null},{"minute":93,"kind":"full","side":null}]'::jsonb,
 'story','{"comeback":false,"upset":false,"hatTrick":false}'::jsonb,'reward',99999)
$$;
-- Recent-stat decoding keeps the newest five valid numeric appearances.
insert into public.teams(id,name,league_id)values('arena-other-club','상대 구단','bsd-1');
insert into public.fixtures(id,league_id,home_team_id,away_team_id,starts_at,status)
select 'arena-fixture-'||i,'bsd-1','arena-club','arena-other-club','2026-01-01T12:00:00Z'::timestamptz+i*interval'1 day','FT'from generate_series(1,7)i;
insert into public.football_match_stats(player_id,fixture_id,team_id,stats)
select 'arena-player-1','arena-fixture-'||i,'arena-club',jsonb_build_object('minutes_played',case when i=7 then'"90"'::jsonb else'90'::jsonb end,'goals',i,'accurate_pass',80,'total_pass',100,'total_shots',1200000,'fouls',-1,'big_chance_missed','bad')from generate_series(1,7)i;
insert into public.performance_results(player_id,fixture_id,score,status,rule_version,input_hash,position,breakdown,warnings)
select 'arena-player-1','arena-fixture-'||i,5,'ready','report-v3','arena-hash-'||i,'GK','{}','[]'from generate_series(1,7)i;
do $$declare p jsonb;begin
 p:=kickx_private.arena_team('00000000-0000-0000-0000-000000008101')#>'{players,0}';
 perform pg_temp.arena_assert(p->>'appearances'='5'and p->>'minutes'='450','Only the latest five numeric-minute appearances qualify');
 perform pg_temp.arena_assert(p#>>'{stats,goals}'='20'and p#>>'{stats,completed}'='400','Numeric metrics must retain their exact recent sums');
 perform pg_temp.arena_assert(p#>'{stats,shots}'='null'::jsonb and p#>'{stats,fouls}'='null'::jsonb and p#>'{stats,bigMiss}'='null'::jsonb,'Out-of-range, negative and string metrics must remain missing');
end $$;
set local role anon;
select pg_temp.arena_error('select public.kickx_arena_state(''00000000-0000-0000-0000-000000008101'')','42501');
reset role;
set local role authenticated;
select pg_temp.arena_error('select public.kickx_arena_reserve(''00000000-0000-0000-0000-000000008101'',gen_random_uuid(),''balanced'')','42501');
select pg_temp.arena_error('select * from kickx_private.arena_accounts','42501');
reset role;
set local role service_role;
do $$declare m jsonb;m2 jsonb;r jsonb;st jsonb;uid uuid:='00000000-0000-0000-0000-000000008101';nonce uuid:=gen_random_uuid();i integer;before_hash jsonb:=public.kickx_valuation_integrity();begin
 st:=public.kickx_arena_state(uid);perform pg_temp.arena_assert((st->>'complete')::boolean,'A full owned eleven must qualify');
 perform pg_temp.arena_assert(st->>'opponents'='1','Incomplete/self squads must be excluded');
 perform pg_temp.arena_assert((st->>'remaining')::integer=10,'New KST day starts at ten');
 perform pg_temp.arena_assert((st->>'resetsAt')::timestamptz=((clock_timestamp()at time zone'Asia/Seoul')::date+1)::timestamp at time zone'Asia/Seoul','Reset must use KST midnight');
 m:=public.kickx_arena_reserve(uid,nonce,'press','arena-player-11');
 m2:=public.kickx_arena_reserve(uid,nonce,'counter',null);perform pg_temp.arena_assert(m=m2,'A retry must recover the same immutable match');
 m2:=public.kickx_arena_reserve(uid,gen_random_uuid(),'possession',null);perform pg_temp.arena_assert(m=m2,'One in-flight game prevents rerolling an opponent');
 perform pg_temp.arena_assert(public.kickx_arena_state(uid)->>'used'='1','Retries must not consume another daily attempt');
 perform pg_temp.arena_error(format('select public.kickx_arena_finish(%L,%L,%L)',uid,m->>'id',jsonb_set(pg_temp.arena_result((m->>'id')::uuid,2,1),'{score,home}','9')),'ARENA_INVALID_RESULT');
 r:=public.kickx_arena_finish(uid,(m->>'id')::uuid,pg_temp.arena_result((m->>'id')::uuid,2,1));
 perform pg_temp.arena_assert(r->>'reward'='3','Client-supplied reward must be replaced by the policy');
 r:=public.kickx_arena_finish(uid,(m->>'id')::uuid,pg_temp.arena_result((m->>'id')::uuid,0,9));
 perform pg_temp.arena_assert(r#>>'{score,home}'='2','A finished match cannot be changed');
 perform pg_temp.arena_assert(public.kickx_arena_state(uid)->>'diamonds'='3','A duplicate finish must never duplicate diamonds');
 perform pg_temp.arena_assert(public.kickx_arena_state('00000000-0000-0000-0000-000000008102')->>'used'='0','Being selected never spends the opponent quota');
 perform pg_temp.arena_error(format('select public.kickx_arena_replay(%L,%L)','00000000-0000-0000-0000-000000008102',m->>'id'),'ARENA_MATCH_NOT_FOUND');
 for i in 2..10 loop
  m:=public.kickx_arena_reserve(uid,gen_random_uuid(),'balanced',null);
  perform public.kickx_arena_finish(uid,(m->>'id')::uuid,pg_temp.arena_result((m->>'id')::uuid,0,0));
 end loop;
 perform pg_temp.arena_assert(public.kickx_arena_state(uid)->>'remaining'='0','Exactly ten games use the day');
 perform pg_temp.arena_error(format('select public.kickx_arena_reserve(%L,gen_random_uuid(),''balanced'')',uid),'ARENA_DAILY_LIMIT');
 perform pg_temp.arena_assert(public.kickx_arena_state(uid)->>'diamonds'='3','Draws do not earn victory rewards');
 perform pg_temp.arena_assert(public.kickx_arena_state(uid)#>>'{career,played}'='10','Career includes completed matches exactly once');
 perform pg_temp.arena_assert(public.kickx_valuation_integrity()=before_hash,'PvP must never touch points, holdings or settled trades');
 perform pg_temp.arena_error('select public.kickx_arena_reserve(''00000000-0000-0000-0000-000000008103'',gen_random_uuid(),''balanced'')','ARENA_INCOMPLETE_SQUAD');
end $$;
reset role;
-- Reward policy is frozen when a match starts; compact full replay bodies independently of lifetime rewards.
do $$declare uid uuid:='00000000-0000-0000-0000-000000008102';m jsonb;r jsonb;i integer;d date:=(clock_timestamp()at time zone'Asia/Seoul')::date;begin
 for i in 1..23 loop
  insert into kickx_private.arena_matches(user_id,opponent_id,request_id,day,ordinal,state,reward_on,reward_amount,result,home_goals,away_goals,outcome,reward,opponent_name,finished_at,created_at)
  values(uid,'00000000-0000-0000-0000-000000008101',gen_random_uuid(),d-1-(i-1)/10,1+(i-1)%10,'complete','win',3,'{"oldReplay":true}',0,0,'draw',0,'old match',clock_timestamp()-i*interval'1 hour',clock_timestamp()-i*interval'1 hour');
 end loop;
 m:=public.kickx_arena_reserve(uid,gen_random_uuid(),'counter',null);
 update kickx_private.arena_settings set reward_on='play';
 r:=jsonb_set(jsonb_set(pg_temp.arena_result((m->>'id')::uuid,0,0),'{home,id}',to_jsonb(uid::text)),'{away,id}','"00000000-0000-0000-0000-000000008101"');
 perform pg_temp.arena_assert(public.kickx_arena_finish(uid,(m->>'id')::uuid,r)->>'reward'='0','Policy changes must not change an already reserved reward');
 m:=public.kickx_arena_reserve(uid,gen_random_uuid(),'counter',null);
 r:=jsonb_set(jsonb_set(pg_temp.arena_result((m->>'id')::uuid,0,0),'{home,id}',to_jsonb(uid::text)),'{away,id}','"00000000-0000-0000-0000-000000008101"');
 perform pg_temp.arena_assert(public.kickx_arena_finish(uid,(m->>'id')::uuid,r)->>'reward'='3','An explicit participation policy grants exactly three');
 perform pg_temp.arena_assert((select count(*)from kickx_private.arena_matches where user_id=uid and result is not null)=20,'Only twenty full replay bodies are retained');
 perform pg_temp.arena_assert((select count(*)from kickx_private.arena_matches where user_id=uid)=25,'Replay compaction must retain recent summaries');
 perform pg_temp.arena_assert(not exists(select 1 from kickx_private.arena_matches where user_id=uid and state='complete'and snapshot is not null),'Completed matches must not retain raw snapshot duplicates');
 update kickx_private.arena_settings set reward_on='win';
 insert into kickx_private.arena_days(user_id,day,attempts)values('00000000-0000-0000-0000-000000008103',d-1,10);
 perform pg_temp.arena_assert(public.kickx_arena_state('00000000-0000-0000-0000-000000008103')->>'used'='0','Yesterday quota must not leak into today');
end $$;
-- Invalid ownership or duplicated positions cannot become an eligible opponent.
delete from public.holdings where user_id='00000000-0000-0000-0000-000000008102'and player_id='arena-player-11';
select pg_temp.arena_assert(public.kickx_arena_state('00000000-0000-0000-0000-000000008101')->>'opponents'='0','A sold starter invalidates the saved deck immediately');
select pg_temp.arena_assert(public.kickx_arena_state('00000000-0000-0000-0000-000000008102')->>'complete'='false','Saved slots cannot forge ownership');
do $$declare f text;begin foreach f in array array['4-3-3','4-4-2','4-2-3-1','4-3-1-2','4-2-2-2','4-3-2-1','4-1-4-1','4-1-2-3','4-5-1','4-4-1-1','4-2-4','3-5-2','3-4-3','3-4-1-2','3-4-2-1','3-2-4-1','5-3-2','5-4-1','5-2-3']loop
 perform pg_temp.arena_assert(kickx_private.arena_positions(f)=kickx_private.formation_positions(f),'Formation/slot rules must match existing squads');end loop;end $$;
rollback;

