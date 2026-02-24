# forward-to-ai

An AI-powered email assistant. Forward any email to a custom address, and it lands in a web inbox where you can have a conversation about it with your choice of AI model — draft replies, extract action items, analyze attachments, or anything else.

No AI in your email client. No scanning your whole inbox. You choose what to send, when to send it.

**Live:** [mail.breezypointbeach.com](https://mail.breezypointbeach.com)

---

## Why

Most AI email features are baked into the email client itself, scanning everything whether you want it or not. This takes the opposite approach: **you explicitly forward what you want help with.** Separation of concerns.

The other pain point: attachments. If someone sends you 3 PDFs and a spreadsheet, your options are usually download everything, then upload to ChatGPT, then ask your question. Here, you just forward the email. PDFs, Word docs, and Excel files are automatically extracted and available as context.

---

## How it works

```
1. You receive an email with attachments
2. Forward it to claude@fwd.yourdomain.com
3. Get a notification with a direct link
4. Open it — the email, attachments, and AI chat are all there
5. Ask questions, draft replies, extract action items
6. Send replies directly from the app
```

---

## Features

- **Multi-model AI chat** — Claude Sonnet, Claude Opus, GPT-4o, GPT-4o Mini. Switch mid-conversation, model preference saved per thread.
- **Attachment intelligence** — PDFs, Word docs (.docx), and Excel spreadsheets (.xls/.xlsx) are automatically parsed and included as AI context. No downloading or uploading.
- **Email threading** — Follow-up emails from the same conversation are automatically merged into the same thread using RFC 5322 headers (In-Reply-To, References) with subject-based fallback.
- **Reply from the app** — Compose and send replies to the original sender directly from the thread view.
- **Token-based access** — Notification emails include signed links so you can open threads without logging in (7-day expiry, HMAC-SHA256 signed).
- **Allowlist** — Control who can forward emails to your instance. Per-email or per-domain, managed via SQL.
- **Streaming responses** — AI responses stream in real-time via server-sent events.
- **Paginated inbox** — Cursor-based pagination with lazy loading.
- **Rate limiting** — Per-IP limits on chat (20/hr) and replies (10/hr).

---

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | [Next.js 16](https://nextjs.org) (App Router, React 19) |
| Database | [Supabase](https://supabase.com) (Postgres + Auth + Storage) |
| Email | [Resend](https://resend.com) (inbound receiving + outbound sending) |
| AI | [TanStack AI](https://tanstack.com/ai) with Anthropic + OpenAI adapters |
| Styling | [Tailwind CSS](https://tailwindcss.com) |
| Webhooks | [Svix](https://www.svix.com) (signature verification) |
| Documents | pdf-parse, mammoth, xlsx |
| Hosting | [Vercel](https://vercel.com) |

---

## Setup

### 1. Clone and install

```bash
git clone https://github.com/Breezy-Point-Beach/forward-to-ai.git
cd forward-to-ai
npm install
cp .env.example .env.local
```

### 2. Supabase

Create a [Supabase](https://supabase.com) project, then run the schema in the SQL editor:

```sql
-- Paste the contents of supabase/schema.sql
```

If upgrading an existing instance, run the migration instead:

```sql
-- Paste the contents of supabase/001_thread_headers_and_indexes.sql
```

Add yourself to the allowlist:

```sql
-- By email
INSERT INTO public.allowlist (email, label) VALUES ('you@gmail.com', 'Personal');

-- Or by domain
INSERT INTO public.allowlist (domain, label) VALUES ('yourcompany.com', 'Work');
```

### 3. Resend

1. Create a [Resend](https://resend.com) account
2. Add and verify a subdomain for receiving (e.g. `fwd.yourdomain.com`)
3. Configure MX records as instructed by Resend
4. Go to **Webhooks** and add one:
   - **URL:** `https://mail.yourdomain.com/api/inbound`
   - **Event:** `email.received`
5. Copy the webhook signing secret

### 4. Environment variables

Fill in `.env.local` with your values. See [.env.example](.env.example) for all required variables.

Key variables:

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SECRET_KEY` | Service role key (server-side only) |
| `RESEND_API_KEY` | Resend API key |
| `RESEND_WEBHOOK_SECRET` | Webhook signing secret from Resend |
| `ANTHROPIC_API_KEY` | Claude API key |
| `OPENAI_API_KEY` | OpenAI API key (optional) |
| `AUTH_TOKEN_SECRET` | Generate with `openssl rand -hex 32` |
| `NOTIFY_EMAIL` | Where to send new-thread notifications |
| `REPLY_FROM` | Address replies are sent from |

### 5. Deploy

```bash
vercel deploy
```

In your DNS provider:
- **CNAME** `mail` → `cname.vercel-dns.com` (for the web app)
- **MX records** on the `fwd` subdomain as provided by Resend (for email receiving)

### 6. Allowlist management

No redeploy needed — manage directly in Supabase:

```sql
-- Add
INSERT INTO public.allowlist (email, label) VALUES ('friend@example.com', 'Friend');

-- Disable temporarily
UPDATE public.allowlist SET active = false WHERE email = 'someone@example.com';

-- Remove
DELETE FROM public.allowlist WHERE email = 'someone@example.com';
```

---

## Architecture

```
┌─────────────┐     forward     ┌──────────┐    webhook    ┌──────────────┐
│ Email client │ ──────────────▶ │  Resend  │ ────────────▶ │ /api/inbound │
└─────────────┘                 └──────────┘               └──────┬───────┘
                                                                  │
                                          ┌───────────────────────┤
                                          ▼                       ▼
                                  ┌──────────────┐      ┌──────────────────┐
                                  │   Supabase   │      │ Attachment store  │
                                  │  (threads,   │      │ (Supabase Storage │
                                  │  messages)   │      │  + text extract)  │
                                  └──────┬───────┘      └──────────────────┘
                                         │
                    ┌────────────────────┤
                    ▼                    ▼
            ┌──────────────┐    ┌───────────────┐    ┌───────────────┐
            │  Inbox page  │    │  Thread page  │    │   /api/chat   │
            │  (paginated) │    │ (email + chat)│    │  (streaming)  │
            └──────────────┘    └───────────────┘    └───────┬───────┘
                                                             │
                                                     ┌───────┴───────┐
                                                     ▼               ▼
                                               ┌──────────┐   ┌──────────┐
                                               │ Anthropic │   │  OpenAI  │
                                               └──────────┘   └──────────┘
```

### Thread matching

Incoming emails are matched to existing threads using a 3-tier approach:

1. **In-Reply-To header** — most precise, matches the exact email being replied to
2. **References header** — walks the reference chain to find any known message
3. **Subject + sender fallback** — normalized subject matching within a 90-day window

This handles both proper email replies (tiers 1-2) and forwarded emails where threading headers are stripped (tier 3).

---

## Adding models

1. Add the model to the `MODELS` array in `src/components/ModelSelector.tsx`
2. Add the model ID to the `VALID_MODELS` set in `src/app/api/chat/route.ts`
3. If the provider is new (not Anthropic or OpenAI), add the adapter and streaming logic in the chat route

---

## Development

```bash
npm run dev
```

For webhook testing, expose your local server:

```bash
# Using ngrok
ngrok http 3000

# Then update your Resend webhook URL to the ngrok URL
```

---

## License

MIT
