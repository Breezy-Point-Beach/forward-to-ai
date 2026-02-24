-- Migration: Add RFC 5322 threading headers + pagination indexes
-- Run this against an existing database. schema.sql is also updated for greenfield deploys.

-- Add threading header columns to messages table
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS message_id text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS in_reply_to text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS references_header text;

-- Index on message_id for fast lookups during thread matching
CREATE INDEX IF NOT EXISTS idx_messages_message_id
  ON public.messages(message_id) WHERE message_id IS NOT NULL;

-- Index on threads.updated_at for cursor-based inbox pagination
CREATE INDEX IF NOT EXISTS idx_threads_updated_at
  ON public.threads(updated_at DESC);
