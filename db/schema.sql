-- Everything that happened, without names. The queue of a day is rebuilt from these rows.
create table if not exists events (
  id bigint generated always as identity primary key,
  day date not null,
  -- Chosen by the screen that sends the action, so that sending it twice counts once.
  action_id uuid not null unique,
  event jsonb not null
);

create index if not exists events_by_day on events (day, id);

-- Names and private links, only for the current day.
create table if not exists patients (
  day date not null,
  number integer not null,
  name text not null,
  link_key text not null unique,
  primary key (day, number)
);

create table if not exists wrong_pins (
  at timestamptz not null default clock_timestamp()
);
