# KEYFLOW — Typing Coach with Error Analytics

> **Find Your Rhythm. Master Every Key.**  
> *Type • Learn • Compete*

Built with **pure HTML5, CSS3, Vanilla JavaScript**, and a **zero-dependency Python 3 + SQLite** backend (`server.py`), plus full **Supabase PostgreSQL schema & RLS policies** (`supabase/schema.sql`). Zero React, zero Node build steps required.

## Quick Start

```bash
cd "/Users/vaibhavshivam/Typing Coach"
python3 server.py
```

Open **http://localhost:8080** in your browser.

### Demo Account (Optional)
- **Email:** `demo@keyflow.com` (or username `keymaster`)
- **Password:** `DemoPass123!`
- Or click **Create Account** / **Try as Guest** directly on `/login`.

## Project Structure

- `server.py` — Multi-threaded Python HTTP server, SQLite database (`keyflow.db`), PBKDF2-SHA256 authentication, REST APIs, AI bot race engine, and Server-Sent Events (`/api/events`) for real-time notifications & chat.
- `supabase/schema.sql` — Production PostgreSQL/Supabase schema with tables, indexes, Row Level Security policies, and auth triggers.
- `public/` — Pure HTML/CSS/JS frontend:
  - `/` (`index.html`) — Landing Page with live interactive mini typing demo
  - `/login` (`login.html`) — Strict centered split-card auth layout (45% matte dark left panel, signature vertical neon cyan beam, 55% interactive Sign In / Create Account / Google / Guest panel)
  - `/reset-password` (`reset-password.html`) — Password recovery & token reset flow
  - `/dashboard` (`dashboard.html`) — KPIs, WPM/Accuracy trend chart, AI coaching, recent sessions
  - `/practice` (`practice.html`) — Real-time typing engine, live caret, Timed (`15s/30s/60s/120s`), Difficulty tiers, Guided Lessons, Custom Passage, Weak-Key Drills, Interactive Virtual Keyboard + Finger-Position Guidance
  - `/games` (`games.html`) — **Word Rain**, **Space Typist** (Canvas arcade shooter), **Word Puzzle Blitz**, and **Zen Flow Mode**
  - `/race` (`race.html`) — Solo vs AI Bots, Global Matchmaking with bot backfill, Private Friend Rooms with invite codes & post-race Add Friend
  - `/analytics` (`analytics.html`) — Interactive Keyboard Heatmap, Top 10 Mistyped Keys, Confused Substitutions, Weak Bigrams, Improvement Trends, Session Comparison, Filterable History
  - `/leaderboard` (`leaderboard.html`) — Global, Weekly, Monthly leaderboards
  - `/social` (`social.html`) — Search users, Friend Requests, Real-time 1-to-1 Chat, 1v1 Race Challenges, Block & Report safety controls
  - `/profile` (`profile.html`) — Selectable neon avatars, Badges & XP, Privacy controls, Password management
