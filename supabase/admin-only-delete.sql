-- Only administrators can delete records.
--
-- Already admin-only before this file: dogs (delete_dog / purge_dog), intakes,
-- staff accounts, reported posts (resolve_report).
-- This file moves the remaining staff delete rights to admins:
--   * community posts and comments written by someone else
--   * vet services
--   * dog photos in storage
-- Members can still delete their own posts, comments, likes, reposts and follows.

drop policy if exists "author or staff delete posts" on public.posts;
create policy "author or admin delete posts" on public.posts
  for delete using (author_id = auth.uid() or public.is_admin());

drop policy if exists "author, post owner or staff delete comments" on public.post_comments;
create policy "author, post owner or admin delete comments" on public.post_comments
  for delete using (
    author_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.posts p where p.id = post_comments.post_id and p.author_id = auth.uid())
  );

drop policy if exists "staff delete services" on public.vet_services;
create policy "admin delete services" on public.vet_services
  for delete using (public.is_admin());

-- Dog photos: staff can still upload, replace and list; only admins can delete.
drop policy if exists "staff write dog photos" on storage.objects;
drop policy if exists "staff read dog photos" on storage.objects;
drop policy if exists "staff upload dog photos" on storage.objects;
drop policy if exists "staff update dog photos" on storage.objects;
drop policy if exists "admin delete dog photos" on storage.objects;
create policy "staff read dog photos" on storage.objects
  for select using (bucket_id = 'dog-photos' and public.is_staff());
create policy "staff upload dog photos" on storage.objects
  for insert with check (bucket_id = 'dog-photos' and public.is_staff());
create policy "staff update dog photos" on storage.objects
  for update using (bucket_id = 'dog-photos' and public.is_staff())
  with check (bucket_id = 'dog-photos' and public.is_staff());
create policy "admin delete dog photos" on storage.objects
  for delete using (bucket_id = 'dog-photos' and public.is_admin());
