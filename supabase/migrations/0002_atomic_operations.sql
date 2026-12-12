-- Atomic multi-row operations used by the API routes.
-- Each function runs as a single statement, so a failure part-way through
-- leaves the database unchanged. Like the tables in 0001, these are only
-- callable by the service role: execute is revoked from public/anon/authenticated
-- and granted to service_role explicitly.

create or replace function public.apply_pupil_code_updates(p_updates jsonb)
returns void
language sql
set search_path = public, pg_temp
as $$
  -- p_updates: jsonb array of {"id": "<pupil uuid>", "hash": "<sha256 hex>"}
  update public.pupils p
  set access_code_hash = updates.hash
  from (
    select (entry->>'id')::uuid as id, entry->>'hash' as hash
    from jsonb_array_elements(p_updates) as entry
  ) as updates
  where p.id = updates.id;
$$;

create or replace function public.replace_group_members(p_group_ids uuid[], p_members jsonb)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
  -- p_group_ids: groups whose membership is replaced.
  -- p_members: jsonb array of {"group_id": "<uuid>", "pupil_id": "<uuid>", "private_reasons": ["..."]}
begin
  delete from public.group_members where group_id = any (p_group_ids);
  insert into public.group_members (group_id, pupil_id, private_reasons)
  select (entry->>'group_id')::uuid,
         (entry->>'pupil_id')::uuid,
         coalesce((select array_agg(value) from jsonb_array_elements_text(entry->'private_reasons')), '{}'::text[])
  from jsonb_array_elements(p_members) as entry;
end;
$$;

revoke execute on function public.apply_pupil_code_updates(jsonb) from public, anon, authenticated;
revoke execute on function public.replace_group_members(uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.apply_pupil_code_updates(jsonb) to service_role;
grant execute on function public.replace_group_members(uuid[], jsonb) to service_role;