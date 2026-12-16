begin;

create function luzion_private.schedule_whatsapp_handoff() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.source = 'whatsapp' and new.details->>'whatsapp_assistant' = 'true' and new.follow_up is null then
    if tg_op = 'INSERT' then
      new.follow_up := (now() at time zone 'Europe/Lisbon')::date;
    elsif new.status = 'qualified' and old.status is distinct from new.status then
      new.follow_up := (now() at time zone 'Europe/Lisbon')::date;
    end if;
  end if;
  return new;
end $$;

create trigger cms_whatsapp_human_follow_up
before insert or update of status on public.cms_enquiries
for each row execute function luzion_private.schedule_whatsapp_handoff();

commit;
