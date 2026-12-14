-- Real or AI? calls, counted on the server so a room can see how everyone
-- called a clip. One call per player per airing; the player is an anonymous
-- cookie id, never an account, so no sign-up is needed to play.
--
-- airing = '<channel>.<starts-at ms>.<clip id>' as issued by /api/now.
create table if not exists game_votes (
  id         bigserial primary key,
  clip_id    uuid not null references clips(id) on delete cascade,
  airing     text not null,
  player     text not null,
  call       text not null check (call in ('real', 'ai')),
  ip         text,
  created_at timestamptz not null default now(),
  unique (airing, player)
);
create index if not exists game_votes_clip_idx on game_votes(clip_id);
alter table game_votes enable row level security;
