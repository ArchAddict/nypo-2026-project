# EXAMFLOW

**Your board exams. Your timeline. Your game plan.**

A board examination countdown and study planner for Class 11–12 students, built for NYPO 2026 (Senior Track).

It answers three questions: *What exam is next? How prepared am I? What should I study today?*

## Features

- **My Exams** — add, edit and delete exams (subject, date, time). One-click **CBSE Class 12 2027 preset**: exam dates from the CBSE date sheet released on 6 Nov 2026 (16 Feb – 9 Apr 2027, all papers 10:30 AM). Covers Physics, Chemistry, Mathematics, English Core, Computer Science, Biology, Accountancy, Psychology, Economics and Business Studies, with NCERT chapter lists for the first six. Students are told to verify dates on cbse.gov.in. The preset adds no invented dates for practicals, admit cards or results; students add their own. "Explore with sample data" adds example events that are clearly tagged *Sample*.
- **Live countdowns** — a large countdown to the next exam plus a countdown on every exam, in days, hours, minutes and seconds.
- **Important dates** — practicals, admit card release, pre-boards, result day and custom events. Month calendar view and `.ics` export (exams include a 1-day-before reminder).
- **Subjects** — chapters per subject (paste a whole syllabus, one per line), target dates, completion checkboxes, completion % and a readiness score. "Auto-set targets" spreads pending chapters evenly before the exam.
- **Today** — an automatically generated daily study plan that recalculates when you tick a chapter.
- **Daily Targets** — measurable daily to-dos alongside the chapter plan: count tasks (e.g. 12/20 problems, with +/− and direct entry) and checkbox tasks (e.g. one mock test), each with its own progress bar, plus an overall daily completion %. Add, edit, delete and complete tasks. **Recurring daily goals** are copied into a fresh list each day, while earlier days are kept as history (7-day chart, browsable by day). **Suggested targets** split 20 problems/day across subjects, weighted by exam nearness, overdue chapters and pending chapters. A widget on Today shows totals per unit (e.g. "Total: 8/20 problems").
- **Landing page & onboarding** — a public homepage (`#home`) and a 4-step onboarding: display name and username (validated), board, class and exam year, subjects (with optional tentative CBSE Class 12 dates and chapters), and a daily problem goal (which becomes a recurring daily target), plus an optional avatar. Edit it any time from Profile.
- **Points** — calculated from completed work only: chapter +20, finished task +10, every 10 problems in a finished task +10, daily goal reached +25, mock test +30. Totals are recalculated from saved data, so nothing can be counted twice, and partial counters earn nothing. Shown for today, this week and all time.
- **Reminders** — opt-in browser notifications (permission requested): once a day while the app is open, for exams today or tomorrow, overdue chapters and the size of today's plan.
- **Scope** — a personal board-exam planner. No accounts, chat, friends or leaderboards; all data stays in the browser.
- **Assistant (rule-based, not AI)** — a chat-style command helper that answers from your saved data ("What should I study today?", "How many days until my next exam?", "What's pending in Physics?", "Create a study plan for tomorrow") and prepares changes: add a daily task, move a chapter's target date, mark a chapter complete, spread remaining chapters before each exam, and add or reschedule calendar dates ("Add chemistry practical on December 12 at 10 AM"). Each change shows a before → after preview and is applied only after you click **Confirm** (or type "yes"). Ambiguous requests get a numbered clarification question, and invalid or past dates are rejected. It uses fixed pattern rules: no AI model, no network calls, no API keys.
- **Overview** — overall preparation, study streak, upcoming dates and warnings (same-day / back-to-back exams, overdue chapters, low completion close to an exam).
- **Persistence** — everything is saved in `localStorage`. Corrupted data falls back safely instead of crashing.
- Sample data is tagged and can be removed in one click. Works on mobile (bottom tab bar).

## How the Today planner works (rule-based, no AI)

For each subject whose exam has not passed:

```
daysLeft = days until exam − revision days (min 1)
need     = pending chapters ÷ daysLeft          → chapters per day required
score    = 100/(days until exam + 1) + 15 × overdue chapters + 5 × need
```

- Overdue chapters get the highest priority, then chapters whose target is today, then each subject's daily quota (`ceil(need)`), ordered by nearest target date.
- Within the revision window (default 2 days before an exam) a revision task is added for that subject.
- The plan has as many tasks as your study hours for the day (1 task ≈ 1 hour).
- Completed chapters are never candidates, and the plan is rebuilt on every change.
- Edge cases: no exams, no chapters, everything complete (revision mode), exams already passed (skipped), multiple exams on the same day (warning).

## Run locally

No build step, no dependencies.

```bash
python -m http.server 5173
# open http://localhost:5173
```

(Opening `index.html` directly also works in most browsers.)

## Tech

HTML, CSS and vanilla JavaScript; `localStorage`. Deployed as a static site on GitHub Pages.
