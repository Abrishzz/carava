-- 0009_realtime_messages_notifications.sql
-- Push booking messages and notifications to subscribed clients.

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; end $$;
