-- Optional structured state for conversations longer than the chat history window.
-- No new grants. Existing enquiry permissions and RLS still apply.
alter table public.cms_enquiries
  add column if not exists marta_profile jsonb;
