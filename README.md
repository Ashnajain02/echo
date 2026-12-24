# Echo

A private journaling app that captures the full context of a moment — your words, the weather, the song you were listening to, your mood — and encrypts what you write in the browser before saving it.

## System Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                          BROWSER (CLIENT)                           │
│                                                                     │
│  ┌──────────────┐  ┌───────────────┐  ┌──────────────────────────┐  │
│  │  AuthContext  │  │ JournalContext│  │    DraftsContext          │  │
│  │              │  │               │  │                           │  │
│  │ session      │  │ entries[]     │  │ drafts[]                  │  │
│  │ signIn/Out   │  │ addEntry      │  │ saveDraft (auto, 1s)     │  │
│  │ signUp       │  │ updateEntry   │  │ publishDraft              │  │
│  │              │  │ deleteEntry   │  │ deleteDraft               │  │
│  │              │  │ comments      │  │                           │  │
│  └──────┬───────┘  └───────┬───────┘  └────────────┬──────────────┘  │
│         │                  │                       │                 │
│         │           ┌──────┴───────────────────────┘                 │
│         │           │                                                │
│         │    ┌──────┴──────────────────────────────┐                 │
│         │    │       ENCRYPTION LAYER              │                 │
│         │    │                                     │                 │
│         │    │  Content + Comments → JSON           │                 │
│         │    │       ↓                             │                 │
│         │    │  AES-256-GCM Encrypt                │                 │
│         │    │  (key from PBKDF2, 100K iterations) │                 │
│         │    │       ↓                             │                 │
│         │    │  Base64(IV + Ciphertext)             │                 │
│         │    │                                     │                 │
│         │    │  Metadata stays plaintext:           │                 │
│         │    │  mood, date, weather, track info     │                 │
│         │    └──────────────┬──────────────────────┘                 │
│         │                  │                                        │
└─────────┼──────────────────┼────────────────────────────────────────┘
          │                  │
          │     HTTPS/TLS    │
          │                  │
┌─────────┼──────────────────┼────────────────────────────────────────┐
│         │       SUPABASE   │                                        │
│         │                  │                                        │
│  ┌──────┴───────┐  ┌──────┴───────────────────────────────────┐     │
│  │  Auth        │  │  PostgreSQL (journal_entries)             │     │
│  │              │  │                                          │     │
│  │  JWT tokens  │  │  id, user_id, status                     │     │
│  │  OAuth       │  │  entry_text ← ENCRYPTED (AES-256-GCM)   │     │
│  │  Sessions    │  │  mood, timestamp_started, timezone        │     │
│  │              │  │  weather_*, spotify_track_*  ← plaintext │     │
│  └──────────────┘  │  reflection_question, reflection_answer  │     │
│                    └──────────────────────────────────────────┘     │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │                    EDGE FUNCTIONS (Deno)                      │   │
│  │                                                              │   │
│  │  journal-stats ─── Aggregated analytics (API key auth)       │   │
│  │  journal-info ──── Entry metadata by date (API key auth)     │   │
│  │  generate-reflection ── AI reflection questions (JWT auth)   │   │
│  │  generate-api-key ──── Create/revoke API keys (JWT auth)     │   │
│  │  itunes-search ──────── Proxy iTunes music search (public)   │   │
│  └──────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

## Encryption Architecture

### What's Encrypted

| Field | Encrypted? | Why |
|-------|-----------|-----|
| Entry text + comments | Yes (AES-256-GCM) | Private journal content |
| Mood | No | Needed for filtering/stats |
| Date/time/timezone | No | Needed for sorting/display |
| Weather data | No | Needed for weather overlay rendering |
| Track info | No | Needed for music player rendering |
| Reflection answers | Yes (AES-256-GCM) | Answers saved before December 2026 stay plaintext until they're next edited |
| Reflection questions | No | Returned by `journal-info` |
| Letters to your future self | Yes (AES-256-GCM) | Delivery date and status are not encrypted |
| Photos | No | Kept in a private storage bucket only the owner's account can read |

### Encryption Flow

```
WRITE PATH                              READ PATH
─────────                               ─────────

User types in editor                    App loads entries from DB
       │                                        │
       ▼                                        ▼
{ content, comments[] }                 Base64 string from entry_text
       │                                        │
       ▼                                        ▼
JSON.stringify({                        Base64 decode → byte array
  content: "...",                               │
  comments: [...]                               ▼
})                                      Extract IV (bytes 0-11)
       │                                Extract ciphertext (bytes 12+)
       ▼                                        │
Derive AES-256 key ◄─── userId                  ▼
(PBKDF2, 100K iter,     + static       Derive AES-256 key ◄─── userId
 SHA-256, cached)        salt           (same params, cached)
       │                                        │
       ▼                                        ▼
Generate random IV                      AES-GCM Decrypt(key, iv, ciphertext)
(12 bytes)                                      │
       │                                        ▼
       ▼                                JSON.parse → { content, comments }
AES-GCM Encrypt(key, iv, plaintext)             │
       │                                        ▼
       ▼                                Render in UI
Combine: IV + Ciphertext
       │
       ▼
Base64 encode → store in DB
```

### Key Derivation

```
userId (UUID string)
       │
       ▼
PBKDF2 Key Material
       │
       ├── Salt: "journal-encryption-salt" (static)
       ├── Iterations: 100,000
       ├── Hash: SHA-256
       │
       ▼
AES-GCM Key (256-bit)
       │
       ▼
Cached in memory (Map<userId, CryptoKey>)
Cleared on logout
```

### Security Properties

- **Client-side**: Encryption and decryption happen in the browser; the database only receives ciphertext
- **Not zero-knowledge**: The key is derived from the user's id and a fixed salt that is in this repository. Anyone who has both the database and this code can decrypt entries. The encryption protects against a casual look at the data, not against the operator or a full database leak. Row-level security is what stops users reading each other's entries
- **AI reflections**: Asking for a reflection question sends that entry's words, mood and song to an AI service through `generate-reflection`. The function doesn't store or log them
- **Per-entry IV**: Each encryption uses a fresh random 12-byte IV
- **Key caching**: PBKDF2 derivation runs once per session, not per entry
- **Metadata queryable**: Unencrypted metadata enables search, filtering, and stats without exposing content

## Data Flow

### Draft → Publish Lifecycle

```
1. User clicks "New Entry"
   └─ createNewDraft() → { id: "draft-xxx", content: "", date, timestamp, timezone }

2. User types
   └─ autoSaveDraft() fires after 1s debounce
      └─ saveDraft() → encrypt → INSERT/UPDATE journal_entries (status='draft')
      └─ Returns real DB id, updates local state

3. User clicks "Publish"
   └─ Cancel pending auto-save timeout
   └─ await saveDraft(entry) → ensures latest content is in DB
   └─ UPDATE journal_entries SET status='published' WHERE id=savedId
   └─ Add to JournalContext entries, remove from drafts
```

### Provider Hierarchy

```
QueryClientProvider          (React Query cache)
  └─ TooltipProvider         (UI tooltips)
    └─ AuthProvider          (auth state, login/signup)
      └─ VisitLogger         (page visit tracking)
        └─ JournalProvider   (published entries, CRUD, comments)
          └─ DraftsProvider  (draft management, auto-save)
            └─ BrowserRouter
              └─ Routes
```

## API Endpoints

### journal-stats `GET /functions/v1/journal-stats`

Returns aggregated journal analytics. Auth: API key (`Bearer echo_xxx`).

```json
{
  "streaks": { "current": 5, "longest": 12 },
  "activity": {
    "totalEntries": 74,
    "lastEntryDate": "2026-03-23T22:45:35.555+00:00",
    "firstEntryDate": "2025-05-04T03:09:34.072+00:00",
    "totalDaysJournaled": 49,
    "entriesThisWeek": 3,
    "entriesThisMonth": 12,
    "entriesThisYear": 42,
    "avgEntriesPerWeek": 1.2
  },
  "mood": {
    "current": "happy",
    "mostFrequent": { "mood": "content", "count": 22 },
    "distribution": { "happy": 15, "content": 22, "neutral": 18, "sad": 5 }
  },
  "weather": {
    "mostCommonCondition": { "condition": "Clear sky", "count": 37 },
    "averageTemperatureCelsius": 18.5,
    "distribution": { "Clear sky": 37, "Overcast": 14, "Drizzle": 3 }
  },
  "music": { "topArtist": { "artist": "Bon Iver", "count": 8 }, "entriesWithSongs": 45 },
  "writing": { "totalWords": null, "avgWordCount": null, "longestEntry": null, "entriesWithTasks": null, "entriesWithReflections": 12 },
  "habits": { "activeHabits": 4, "bestHabitStreak": { "name": "Meditate", "streak": 8 } }
}
```

The word and task counts are always `null`: entry text is encrypted, so the server can't count them. Days and hours use the timezone each entry was written in.

Both endpoints allow 60 requests an hour per key.

### journal-info `GET /functions/v1/journal-info?year=2026&month=3&day=23`

Returns entry metadata (no content) for a date. Auth: API key. Params: `year`, `month`, `day` (at least one required).

```json
{
  "entries": [{
    "id": "uuid",
    "timestamp": "2026-03-23T22:45:35.555+00:00",
    "timezone": "America/New_York",
    "date": "2026-03-23",
    "mood": "happy",
    "weather": { "temperature": 18, "description": "clear sky", "location": "New York, NY" },
    "track": { "name": "Holocene", "artist": "Bon Iver", "album": "Bon Iver, Bon Iver" },
    "reflection": { "question": "What made today meaningful?", "hasAnswer": true }
  }],
  "count": 1
}
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18 + TypeScript |
| Build | Vite |
| Styling | Tailwind CSS + shadcn/ui (Radix) |
| Routing | React Router v6 |
| State | React Context + TanStack Query |
| Editor | Tiptap (ProseMirror) |
| Animation | Framer Motion + Canvas API |
| Backend | Supabase (PostgreSQL + Auth + Edge Functions) |
| Edge Runtime | Deno |
| Encryption | Web Crypto API (AES-256-GCM + PBKDF2) |
| Music | iTunes Search API + HTML5 Audio |
| Testing | Vitest |

## Development

```sh
git clone <repo-url>
cd eternal-entries
npm install
npm run dev        # http://localhost:8080
npm run build      # Production build
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm test           # Vitest
```

### Supabase

```sh
npx supabase db push            # Apply migrations first: the functions depend on them
npx supabase functions deploy   # Then deploy the edge functions
```

`20250101000000_baseline.sql` recreates the two tables that were first made in the dashboard, for new environments. The live project already has them, so mark it as applied there once, before the first push:

```sh
npx supabase migration repair --status applied 20250101000000
npx supabase db push --dry-run  # Should list only migrations you expect
```

`supabase/manual/` holds one-off scripts that are never applied automatically.

### Emails

`send-emails` runs every hour and sends two emails through Resend, from `hello@notification.echo-entries.com`: one when a letter arrives, and one when there's an entry from a year ago. Each person gets at most one a day, between 8 am and 9 pm where they are, and the letter wins if both are due. The emails never contain anything the person wrote. Each kind can be turned off in Settings or from a link in the email.

To switch it on:

1. Apply the migrations, then deploy the functions, then the app.
2. Set the secrets `RESEND_API_KEY`, `EMAIL_JOB_SECRET` (any long random value) and `EMAIL_AUDIENCE`.
3. Run `supabase/manual/schedule_emails.sql` once.

`EMAIL_AUDIENCE` decides who can be emailed: a list of addresses separated by commas, or `everyone`. If it's missing, nobody is. To see both emails, send the function a POST with `{"sample": true}` and the job secret as the bearer token. They go to the addresses in `EMAIL_AUDIENCE`.

### Sign-in redirects

Google sign-in, sign-up confirmation and password reset return to the site the user started from, but only if Supabase allows that address. Otherwise they go to the Site URL. Under **Authentication → URL Configuration**:

- Site URL: `https://www.echo-entries.com`
- Redirect URLs: `https://www.echo-entries.com/**`, and `http://localhost:8080/**` for development

### Environment

Copy `.env.example` to `.env.local` to use your own Supabase project. **Without it, the app talks to the production database, even under `npm run dev`.**

| Variable | Used by |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | The app |
| `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST` | Product analytics; off when the key is missing |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Edge functions; set by Supabase |
| `RESEND_API_KEY`, `EMAIL_JOB_SECRET`, `EMAIL_AUDIENCE` | `send-emails`; set as Supabase secrets, see [Emails](#emails) |
| `LOVABLE_API_KEY` | The reflection functions; set as a Supabase secret |
