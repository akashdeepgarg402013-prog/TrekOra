-- Run once (or rerun) in the Supabase SQL Editor as the project owner.
begin;
create schema if not exists trek_social;
revoke all on schema trek_social from public, anon, authenticated;

create table if not exists trek_social.friendships (
  sender uuid not null references auth.users on delete cascade,
  recipient uuid not null references auth.users on delete cascade,
  accepted boolean not null default false,
  check (sender <> recipient)
);
create unique index if not exists friendship_pair on trek_social.friendships
  (least(sender,recipient), greatest(sender,recipient));

create table if not exists trek_social.rooms (
  id uuid primary key default gen_random_uuid(),
  title text check (length(title) between 1 and 80),
  dm_low uuid references auth.users on delete cascade,
  dm_high uuid references auth.users on delete cascade,
  unique(dm_low,dm_high),
  check ((title is null and dm_low is not null and dm_high is not null and dm_low < dm_high)
    or (title is not null and dm_low is null and dm_high is null))
);
create table if not exists trek_social.members (
  room uuid references trek_social.rooms on delete cascade,
  person uuid references auth.users on delete cascade, primary key(room,person)
);
create index if not exists members_person on trek_social.members(person,room);
create table if not exists trek_social.messages (
  id bigint generated always as identity primary key,
  room uuid not null references trek_social.rooms on delete cascade,
  sender uuid not null references auth.users on delete cascade,
  sent_at timestamptz not null default now(),
  body text not null check(length(body)<=3000),
  image bytea check(octet_length(image) <= 409600),
  nonce uuid not null, unique(sender,nonce),
  check(body <> '' or image is not null)
);
create index if not exists messages_room on trek_social.messages(room,id desc);
create table if not exists trek_social.match_reads (
  person uuid references auth.users on delete cascade,
  peer uuid references auth.users on delete cascade,
  primary key(person,peer)
);

create or replace function trek_social.me() returns uuid language plpgsql stable set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return auth.uid();
end $$;
create or replace function trek_social.friends(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from trek_social.friendships where accepted and
  ((sender=a and recipient=b) or (sender=b and recipient=a)))
$$;
create or replace function trek_social.name(u auth.users) returns text language sql immutable set search_path='' as $$
 select coalesce(nullif(left(trim(u.raw_user_meta_data->>'full_name'),80),''),'Traveller')
$$;
create or replace function trek_social.member(r uuid,u uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from trek_social.members where room=r and person=u)
$$;

create or replace function public.trek_search(term text) returns table(person uuid,name text)
language sql stable security definer set search_path='' as $$
 select u.id,trek_social.name(u) from auth.users u where u.id<>trek_social.me() and u.email_confirmed_at is not null
 and length(trim(term)) between 2 and 80 and strpos(lower(trek_social.name(u)), lower(trim(term)))>0
 order by trek_social.name(u),u.id limit 25
$$;

create or replace function public.trek_friend(peer uuid, action text) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=trek_social.me();
begin
 if action='request' then
   if me=peer or not exists(select from auth.users where id=peer and email_confirmed_at is not null) then raise exception 'Invalid traveller'; end if;
   insert into trek_social.friendships(sender,recipient) values(me,peer) on conflict do nothing;
 elsif action='accept' then
   update trek_social.friendships set accepted=true where sender=peer and recipient=me;
 elsif action='decline' then
   delete from trek_social.friendships where sender=peer and recipient=me and not accepted;
 else raise exception 'Unknown request action'; end if;
end $$;

create or replace function public.trek_group(title text, people uuid[]) returns uuid
language plpgsql security definer set search_path='' as $$
declare me uuid:=trek_social.me(); r uuid;
begin
 if nullif(trim(title),'') is null or length(trim(title))>80 or coalesce(cardinality(people),0) not between 0 and 50
 or exists(select from unnest(people) p where not trek_social.friends(me,p)) then raise exception 'Choose a group name and up to 50 friends'; end if;
 insert into trek_social.rooms(title) values(trim(title)) returning id into r;
 insert into trek_social.members select r,me union select r,p from unnest(people) p;
 return r;
end $$;

create or replace function public.trek_dm(peer uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare me uuid:=trek_social.me(); r uuid;
begin
 if me=peer or not (trek_social.friends(me,peer) or exists(
  select from trek_social.members m join trek_social.rooms g on g.id=m.room
  where m.person=me and g.title is not null and trek_social.member(m.room,peer)))
 then raise exception 'Choose a friend or a member of your group'; end if;
 insert into trek_social.rooms(dm_low,dm_high) values(least(me,peer),greatest(me,peer))
 on conflict(dm_low,dm_high) do update set dm_low=excluded.dm_low returning id into r;
 insert into trek_social.members values(r,me),(r,peer) on conflict do nothing;
 return r;
end $$;

create or replace function public.trek_social_home() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('friends',coalesce((select jsonb_agg(jsonb_build_object(
 'person',u.id,'name',trek_social.name(u),'status',case when f.accepted then 'friend'
 when f.sender=me then 'sent' else 'received' end) order by trek_social.name(u))
 from trek_social.friendships f join auth.users u on u.id=case when f.sender=me then f.recipient else f.sender end
 where me in(f.sender,f.recipient)),'[]'),'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title,
 'members',(select jsonb_agg(jsonb_build_object('person',u.id,'name',trek_social.name(u)) order by trek_social.name(u))
 from trek_social.members m join auth.users u on u.id=m.person where m.room=r.id)) order by coalesce(r.title,''),r.id)
 from trek_social.rooms r where trek_social.member(r.id,me)),'[]'))
 from (select trek_social.me() me) s
$$;

create or replace function public.trek_messages(chat uuid, before_id bigint default null)
returns table(id bigint,sender uuid,name text,sent_at timestamptz,body text,has_image boolean)
language sql stable security definer set search_path='' as $$
 select m.id,m.sender,trek_social.name(u),m.sent_at,m.body,m.image is not null
 from trek_social.messages m join auth.users u on u.id=m.sender where m.room=chat
 and trek_social.member(chat,trek_social.me()) and (before_id is null or m.id<before_id)
 order by m.id desc limit 40
$$;
create or replace function public.trek_image(message_id bigint) returns text
language sql stable security definer set search_path='' as $$
 select replace(encode(m.image,'base64'),chr(10),'') from trek_social.messages m where m.id=message_id
 and trek_social.member(m.room,trek_social.me())
$$;
create or replace function public.trek_send(chat uuid, body text, photo text, nonce uuid) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=trek_social.me(); img bytea;
begin
 if not trek_social.member(chat,me) then raise exception 'Conversation unavailable'; end if;
 if photo is not null then
   if length(photo)>546136 then raise exception 'Image is too large'; end if;
   img:=decode(photo,'base64');
   if substring(img from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'JPEG required'; end if;
 end if;
 insert into trek_social.messages(room,sender,body,image,nonce) values(chat,me,trim(coalesce(body,'')),img,nonce)
 on conflict on constraint messages_sender_nonce_key do nothing;
end $$;

-- Matches are derived from current preferences. Read receipts survive refreshes.
create or replace function trek_social.tags(meta jsonb) returns table(category text,tag text)
language sql immutable set search_path='' as $$
 select distinct k,v from unnest(array['mood','climate','vibe']) k
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(meta->'preferences'->k)='array'
 then meta->'preferences'->k else '[]'::jsonb end) v where length(v) between 1 and 80
$$;
create or replace function public.trek_matches() returns table(person uuid,name text,shared text[],unread boolean)
language sql stable security definer set search_path='' as $$
 select u.id,trek_social.name(u),s.tags,r.peer is null from auth.users me
 join auth.users u on u.id<>me.id and u.email_confirmed_at is not null
 cross join lateral (select array_agg(a.category||' · '||a.tag order by a.category,a.tag) tags
 from trek_social.tags(me.raw_user_meta_data) a join trek_social.tags(u.raw_user_meta_data) b using(category,tag)) s
 left join trek_social.match_reads r on r.person=me.id and r.peer=u.id
 where me.id=trek_social.me() and me.email_confirmed_at is not null
 and me.raw_user_meta_data->'recommendations_enabled'='true'::jsonb
 and u.raw_user_meta_data->'recommendations_enabled'='true'::jsonb
 and s.tags is not null and not trek_social.friends(me.id,u.id)
 order by (r.peer is null) desc,cardinality(s.tags) desc,u.id limit 100
$$;
create or replace function public.trek_read_match(peer uuid) returns void
language sql security definer set search_path='' as $$
 insert into trek_social.match_reads select trek_social.me(),m.person from public.trek_matches() m
 where m.person=peer on conflict do nothing
$$;

-- A QR contains a temporary invitation, never the room identifier.
create table if not exists trek_social.invites (
  room uuid primary key references trek_social.rooms on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '1 day'
);
create or replace function public.trek_invite(chat uuid)
returns table(code uuid, expires_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from trek_social.rooms r where r.id=chat and r.title is not null
   and trek_social.member(r.id,trek_social.me())) then raise exception 'Choose one of your groups'; end if;
 return query insert into trek_social.invites as i(room) values(chat)
 on conflict(room) do update set
   token=case when i.expires_at<=now() then excluded.token else i.token end,
   expires_at=case when i.expires_at<=now() then excluded.expires_at else i.expires_at end
 returning i.token,i.expires_at;
end $$;
create or replace function public.trek_join_invite(code uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare me uuid:=trek_social.me(); r uuid;
begin
 select i.room into r from trek_social.invites i where i.token=code and i.expires_at>now();
 if r is null then raise exception 'This invite is invalid or expired. Ask for a new QR code.'; end if;
 insert into trek_social.members(room,person) values(r,me) on conflict do nothing;
 return r;
end $$;

do $$ declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in ('trek_search','trek_friend','trek_group','trek_dm','trek_social_home',
 'trek_invite','trek_join_invite','trek_messages','trek_image','trek_send','trek_matches','trek_read_match') loop
 execute format('revoke all on function %s from public, anon',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
