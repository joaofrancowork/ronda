-- The record of a ward. Two promises are kept here and not in application code:
-- nobody reads a ward they do not work on, and nothing that was recorded is ever changed.

create table wards (
  id        uuid primary key default gen_random_uuid(),
  name      text not null,
  time_zone text not null default 'Europe/Lisbon'
);

create table staff (
  id    uuid primary key default gen_random_uuid(),
  name  text not null,
  shift text not null check (shift in ('day', 'night'))
);

create table ward_staff (
  ward_id  uuid not null references wards,
  staff_id uuid not null references staff,
  primary key (ward_id, staff_id)
);

create table patients (
  id        uuid primary key default gen_random_uuid(),
  ward_id   uuid not null references wards,
  bed       int  not null check (bed > 0),
  name      text not null,
  age       int  not null check (age between 0 and 130),
  reason    text not null,
  allergies text[] not null default '{}',
  unique (ward_id, bed),
  unique (id, ward_id)
);

create table tasks (
  id         bigint generated always as identity primary key,
  ward_id    uuid not null,
  patient_id uuid not null,
  kind       text not null check (kind in ('medication', 'care')),
  title      text not null,
  due_at     timestamptz not null,
  foreign key (patient_id, ward_id) references patients (id, ward_id),
  unique (id, patient_id)
);

create table events (
  id          bigint generated always as identity primary key,
  ward_id     uuid not null,
  patient_id  uuid not null,
  kind        text not null check (kind in ('admission', 'observation', 'medication', 'care', 'note')),
  at          timestamptz not null,
  recorded_by uuid not null references staff,
  details     jsonb not null,
  important   boolean not null default false,
  task_id     bigint,
  foreign key (patient_id, ward_id) references patients (id, ward_id),
  foreign key (task_id, patient_id) references tasks (id, patient_id)
);
create index events_by_patient on events (patient_id, at);

-- Two nurses can press the button at the same moment. Only one dose is recorded.
create unique index a_task_is_done_once on events (task_id) where task_id is not null;

create table handovers (
  id            uuid primary key default gen_random_uuid(),
  ward_id       uuid not null,
  patient_id    uuid not null,
  drafted_by    text not null check (drafted_by in ('rules', 'claude')),
  statements    jsonb not null,
  last_event_id bigint not null references events,
  version       int not null default 1,
  signed_by     uuid references staff,
  signed_at     timestamptz,
  accepted_by   uuid references staff,
  accepted_at   timestamptz,
  -- Set when the record moved on after the signature and a newer handover took over.
  replaced_at   timestamptz,
  foreign key (patient_id, ward_id) references patients (id, ward_id),
  constraint signed_before_accepted check (accepted_by is null or signed_by is not null),
  constraint another_person_accepts check (accepted_by <> signed_by)
);
create unique index one_open_handover on handovers (patient_id)
  where accepted_at is null and replaced_at is null;

create function refuse_change() returns trigger language plpgsql as $$
begin
  raise exception 'The record is append-only' using errcode = '55000';
end $$;
create trigger events_are_final before update or delete on events
  for each row execute function refuse_change();

create function protect_signature() returns trigger language plpgsql as $$
begin
  if old.signed_at is not null
     and (new.statements, new.signed_by, new.signed_at)
         is distinct from (old.statements, old.signed_by, old.signed_at) then
    raise exception 'A signed handover cannot be edited' using errcode = '55000';
  end if;
  new.version := old.version + 1;
  return new;
end $$;
create trigger signatures_are_final before update on handovers
  for each row execute function protect_signature();

-- Access. Requests run as `ronda_app`, which owns nothing and bypasses nothing.
do $$ begin
  if not exists (select from pg_roles where rolname = 'ronda_app') then
    create role ronda_app nologin;
  end if;
end $$;

create function current_staff() returns uuid language sql stable as
  $$ select nullif(current_setting('app.staff_id', true), '')::uuid $$;

-- Security definer, because it reads the very table that decides access.
create function works_on(ward uuid) returns boolean
  language sql stable security definer set search_path = public as
  $$ select exists (
       select from ward_staff where ward_id = ward and staff_id = current_staff()
     ) $$;

grant select on wards, staff, patients, tasks to ronda_app;
grant select, insert on events to ronda_app;
grant select, insert, update on handovers to ronda_app;
grant delete on handovers to ronda_app;

alter table wards enable row level security;
alter table patients enable row level security;
alter table tasks enable row level security;
alter table events enable row level security;
alter table handovers enable row level security;

create policy own_ward on wards for select to ronda_app using (works_on(id));
create policy own_ward on patients for select to ronda_app using (works_on(ward_id));
create policy own_ward on tasks for select to ronda_app using (works_on(ward_id));
create policy own_ward on events for select to ronda_app using (works_on(ward_id));
create policy in_own_name on events for insert to ronda_app
  with check (works_on(ward_id) and recorded_by = current_staff());
create policy own_ward on handovers for all to ronda_app
  using (works_on(ward_id)) with check (works_on(ward_id));
create policy only_drafts_are_discarded on handovers as restrictive for delete to ronda_app
  using (signed_at is null);
