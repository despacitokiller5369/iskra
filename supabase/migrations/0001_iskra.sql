create extension if not exists pgcrypto;

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  pedagogue_id uuid references auth.users(id) on delete cascade,
  name text not null,
  grade text not null check (grade in ('5', '6')),
  class_code text not null unique,
  simulated boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.pupils (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  first_name text not null,
  access_code_hash text not null,
  consent_given boolean not null default false,
  created_at timestamptz not null default now(),
  unique (class_id, access_code_hash)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  round_number integer not null,
  label text not null,
  round_date date not null default current_date,
  status text not null default 'open' check (status in ('open', 'closed')),
  unique (class_id, round_number)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  question_key text not null,
  kind text not null check (kind in ('situation', 'belonging', 'choice')),
  position smallint not null check (position between 1 and 12),
  content_json jsonb not null,
  options_json jsonb not null default '[]'::jsonb,
  editable boolean not null default true,
  unique (round_id, question_key),
  unique (round_id, position)
);

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  pupil_id uuid not null references public.pupils(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  answer_key text not null,
  strength_key text check (strength_key in ('helping', 'cooperation', 'persistence', 'curiosity', 'creativity', 'organizing')),
  created_at timestamptz not null default now(),
  unique (pupil_id, round_id, question_id)
);

create table public.peer_choices (
  id uuid primary key default gen_random_uuid(),
  pupil_id uuid not null references public.pupils(id) on delete cascade,
  selected_pupil_id uuid not null references public.pupils(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  choice_order smallint not null check (choice_order in (1, 2)),
  created_at timestamptz not null default now(),
  check (pupil_id <> selected_pupil_id),
  unique (pupil_id, round_id, choice_order)
);

create table public.help_requests (
  id uuid primary key default gen_random_uuid(),
  pupil_id uuid not null references public.pupils(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (pupil_id, round_id)
);

create table public.signals (
  id uuid primary key default gen_random_uuid(),
  pupil_id uuid not null references public.pupils(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  signal_type text not null check (signal_type in ('talk', 'observe', 'requested')),
  deadline date not null,
  followed_up_at timestamptz,
  unique (pupil_id, round_id)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  name text not null,
  accepted boolean not null default false
);

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  pupil_id uuid not null references public.pupils(id) on delete cascade,
  private_reasons text[] not null default '{}',
  primary key (group_id, pupil_id)
);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  activity_key text not null unique,
  focus text[] not null default '{}',
  content_json jsonb not null,
  duration_minutes smallint not null,
  group_size_json jsonb not null,
  steps_json jsonb not null
);

create table public.class_activities (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  round_id uuid not null references public.rounds(id) on delete cascade,
  activity_id uuid not null references public.activities(id) on delete cascade,
  status text not null default 'suggested' check (status in ('suggested', 'approved', 'done')),
  updated_at timestamptz not null default now(),
  unique (class_id, round_id, activity_id)
);

create index pupils_class_id_idx on public.pupils(class_id);
create index answers_round_id_idx on public.answers(round_id);
create index signals_round_id_idx on public.signals(round_id);
create index choices_round_id_idx on public.peer_choices(round_id);

do $$ declare
  relation_name text;
begin
  foreach relation_name in array array['classes','pupils','rounds','questions','answers','peer_choices','help_requests','signals','groups','group_members','activities','class_activities'] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on public.%I from anon, authenticated', relation_name);
  end loop;
end $$;
