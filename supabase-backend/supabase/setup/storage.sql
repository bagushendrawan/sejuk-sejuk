-- Run once in the SQL Editor. Creates private buckets, not public policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('report-attachments', 'report-attachments', false, 20971520, array['image/jpeg','image/png','image/webp','video/mp4','application/pdf']),
  ('payment-receipts', 'payment-receipts', false, 20971520, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
