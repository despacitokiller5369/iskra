alter table public.questions
  drop constraint if exists questions_kind_check,
  drop constraint if exists questions_position_check;

alter table public.questions
  add constraint questions_kind_check
    check (kind in ('situation', 'belonging', 'choice', 'custom')),
  add constraint questions_position_check
    check (position between 1 and 30);
