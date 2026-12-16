begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('luzion-conversation-media','luzion-conversation-media',false,16777216,
  array['image/jpeg','image/png','video/mp4','video/3gpp'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

alter table public.luzion_whatsapp_messages
  add column if not exists media_path text,
  add column if not exists media_type text check (media_type in ('image','video'));

alter table public.cms_operator_replies
  add column if not exists media_path text,
  add column if not exists media_type text check (media_type in ('image','video'));

commit;
