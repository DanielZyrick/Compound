# Compound demo video: short shot list (Try the demo)

About 2¾ minutes (under 3). A shorter alternative to [demo-script.md](demo-script.md): it records almost everything with **Try the demo**, so there's no account to prepare. The longer script covers more (Schedule, Contacts, About you, the phone view) with your own account or `npm run demo:seed`.

## Before you record

- [ ] **Browser:** about 1280×800 (or 1920×1080 at 110–125% zoom), no bookmarks bar, other tabs closed, notifications off.
- [ ] **Two windows:** a private window for **Try the demo** (every scene except 4), and a normal window signed in to your own account for scene 4. Demo accounts show *labelled example* AI content, so the one real-AI moment uses your account.
- [ ] **Your account:** a Python skill track with today's lesson **not started yet**, so scene 4 shows it being written. It takes about 10 seconds; trim the wait afterwards.
- [ ] **Warm up Python:** the first Run on Python downloads about 13 MB. Before recording, open any earlier Python lesson in the same window and press **Run** once, so scene 4's run is instant (the browser keeps it cached).
- [ ] **CI green:** scene 9 shows a green run in GitHub Actions. Check it first.
- [ ] **Dry run:** do one silent run, then record. Start a fresh demo for the real take (each click of Try the demo makes a new one).
- [ ] **Tools (Windows):** the Snipping Tool's record mode, or Clipchamp (built in; trims and adds captions). Upload as unlisted on YouTube, or to Loom.

## Shots

| # | Time | On screen | Do | Say |
| --- | --- | --- | --- | --- |
| 1 | 0:00–0:12 | Landing page | Scroll slowly once, back to the top | "Compound is a web app for getting 1% better every day: habits, learning, goals and money, in one place." |
| 2 | 0:12–0:30 | Landing → **Try the demo** → Today | Click Try the demo; Today loads with the demo banner | "Anyone can try it without signing up. One click creates a fresh demo account with three weeks of sample data, in your timezone." |
| 3 | 0:30–0:45 | **Today** | Tick **Read 10 pages** (8-day streak); point at the goal step, the note due today and the **Ana Reyes** follow-up | "Today shows what matters now. Streaks are calculated from check-ins, never stored, so they can't drift." |
| 4 | 0:45–1:22 | **Your account:** Learn → Python track → today's lesson | Press **Start lesson** (cut the wait); on a code block with **Expected output**, press **Run**: it prints the same and says **Matches the expected output**; then answer the open exercise and wait for the feedback | "Tracks are planned by Claude, and each day's lesson is written once and saved. Examples run right in the browser, in a sandbox, so I can check what they print. When I answer, the AI checks it and suggests a better version. Every AI response is validated before it's used." |
| 5 | 1:22–1:42 | **Demo:** Today → **2 mistakes to review** → the mistakes page | Open the list; on the **"Which habit helps most…"** mistake press **Practice this**; pick **Practising a little every day**; it says **Fixed in practice** | "Every question I got wrong is kept, with the right answer and why. Practice this asks Claude for a fresh question on the same idea; in the demo it's a labelled example. Get it right, and it's fixed." |
| 6 | 1:42–1:57 | **Goals → Launch my portfolio website** | Show milestones, the buffer days, a ticked step; scroll to the savings bar | "Goals get an AI plan I can edit. The schedule is worked out from my progress, so if I fall behind, the dates adjust and the buffer shrinks." |
| 7 | 1:57–2:12 | **Money** | Add an expense in Food; the message says what's left in the budget; show the month view and budget bars | "Every peso is stored in whole cents. Budgets show what's left as I spend, and income can go toward a goal." |
| 8 | 2:12–2:22 | **Progress → Week in review** | Show the summary sentence, the comparison with last week, and the mistake fixed in scene 5 under what got done | "Once a week it sums up what got done, written by code, not AI, so it's free and instant." |
| 9 | 2:22–2:44 | GitHub repo: README, then the Actions tab | Scroll the README features and the AI evals tables; show a green CI run | "Under the hood: Next.js 16, Postgres and the Claude API. Over 500 unit tests and 44 end-to-end tests run on every push, and evals measure every AI feature: that's how I chose which Claude model writes the lessons." |
| 10 | 2:44–2:49 | Back in the demo: banner → **Sign in to start your own** | Click it | "And when you leave, the demo account is deleted." |

## After recording

- Trim silences and AI waiting time; keep it under 3 minutes.
- Add captions (Clipchamp can generate them); many people watch muted.
- Put the link in the README next to Try the demo, in the write-up, and on your portfolio page, then mark roadmap item 13 done.
