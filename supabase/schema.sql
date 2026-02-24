-- ============================================================
-- forward-to-ai schema
-- ============================================================

-- Allowlist: who is permitted to create threads
create table public.allowlist (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  domain text unique,
  label text, -- optional human-readable label e.g. "Bryan personal"
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Threads: one per forwarded email
create table public.threads (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '(no subject)',
  from_name text,
  from_email text not null,
  to_email text,
  text_body text,
  html_body text,
  resend_email_id text unique, -- idempotency key from Resend webhook
  model_preference text not null default 'claude-sonnet-4-6',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Messages: email + user + assistant + reply turns
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  role text not null check (role in ('email', 'user', 'assistant', 'reply')),
  content text not null,
  resend_email_id text unique, -- idempotency for merged emails
  message_id text,            -- SMTP Message-ID header
  in_reply_to text,           -- SMTP In-Reply-To header
  references_header text,     -- SMTP References header (full string)
  created_at timestamptz not null default now()
);

-- Attachments: files received with the email
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads(id) on delete cascade,
  filename text not null,
  content_type text,
  size_bytes int,
  resend_attachment_id text, -- reference back to Resend's stored attachment
  storage_path text, -- path in Supabase Storage bucket
  extracted_text text, -- extracted text content (PDFs, text files)
  created_at timestamptz not null default now()
);

-- Auto-update updated_at on threads when new messages arrive
create or replace function update_thread_timestamp()
returns trigger as $$
begin
  update public.threads set updated_at = now() where id = new.thread_id;
  return new;
end;
$$ language plpgsql;

create trigger on_message_insert
  after insert on public.messages
  for each row execute function update_thread_timestamp();

-- Indexes
create index idx_messages_thread_id on public.messages(thread_id);
create index idx_messages_created_at on public.messages(created_at);
create index idx_threads_created_at on public.threads(created_at desc);
create index idx_attachments_thread_id on public.attachments(thread_id);
create index idx_allowlist_email on public.allowlist(email) where active = true;
create index idx_allowlist_domain on public.allowlist(domain) where active = true;
create index idx_threads_from_email on public.threads(from_email);
create index idx_messages_message_id on public.messages(message_id) where message_id is not null;
create index idx_threads_updated_at on public.threads(updated_at desc);

-- RLS: deny all to anon/authenticated roles.
-- The app uses supabaseAdmin (service role) which bypasses RLS.
-- This ensures the publishable key can never leak data.
alter table public.allowlist enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.attachments enable row level security;

-- Explicit deny-all policies (RLS with no policies defaults to deny,
-- but explicit policies make the intent clear and survive migrations)
create policy "deny_all" on public.allowlist for all using (false);
create policy "deny_all" on public.threads for all using (false);
create policy "deny_all" on public.messages for all using (false);
create policy "deny_all" on public.attachments for all using (false);

-- Rate limiting
create table public.rate_limits (
  id bigserial primary key,
  identifier text not null,
  endpoint text not null,
  created_at timestamptz not null default now()
);

create index idx_rate_limits_lookup on public.rate_limits(identifier, endpoint, created_at);
alter table public.rate_limits enable row level security;
create policy "deny_all" on public.rate_limits for all using (false);

-- Periodic cleanup (run via Supabase cron or manually):
-- DELETE FROM public.rate_limits WHERE created_at < now() - interval '24 hours';

-- Seed: add your own email/domain to the allowlist
-- insert into public.allowlist (email, label) values ('you@gmail.com', 'My personal email');
-- insert into public.allowlist (domain, label) values ('yourcompany.com', 'Work domain');
