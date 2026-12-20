-- 0002_storage.sql
-- Private/public buckets for Carava uploads with owner-folder policies.

insert into storage.buckets (id, name, public)
values
  ('carava-avatars', 'carava-avatars', true),
  ('carava-portfolio', 'carava-portfolio', true),
  ('carava-certificates', 'carava-certificates', false),
  ('carava-verification', 'carava-verification', false)
on conflict (id) do nothing;

-- Public avatars: anyone can read, owners write inside their own folder.
create policy "carava_avatars_public_read" on storage.objects
  for select using (bucket_id = 'carava-avatars');
create policy "carava_avatars_owner_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'carava-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_avatars_owner_update" on storage.objects
  for update to authenticated using (bucket_id = 'carava-avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'carava-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_avatars_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'carava-avatars' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Public portfolio images.
create policy "carava_portfolio_public_read" on storage.objects
  for select using (bucket_id = 'carava-portfolio');
create policy "carava_portfolio_owner_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'carava-portfolio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_portfolio_owner_update" on storage.objects
  for update to authenticated using (bucket_id = 'carava-portfolio' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'carava-portfolio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_portfolio_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'carava-portfolio' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Private certificates: owner and admin only.
create policy "carava_certificates_owner_read" on storage.objects
  for select to authenticated using (bucket_id = 'carava-certificates' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "carava_certificates_owner_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'carava-certificates' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_certificates_owner_update" on storage.objects
  for update to authenticated using (bucket_id = 'carava-certificates' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'carava-certificates' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_certificates_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'carava-certificates' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Private verification documents: owner and admin only.
create policy "carava_verification_owner_read" on storage.objects
  for select to authenticated using (bucket_id = 'carava-verification' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "carava_verification_owner_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'carava-verification' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_verification_owner_update" on storage.objects
  for update to authenticated using (bucket_id = 'carava-verification' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'carava-verification' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "carava_verification_owner_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'carava-verification' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
