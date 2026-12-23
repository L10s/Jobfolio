# Job Tracker (Android app and widget)

A small Android app, branded with the red griffin logo, and home screen widget for Jobfolio's daily apply plan. It signs in with your Jobfolio email and password and reads and writes the same Supabase backend as the web app, so the two always agree, and it keeps working without any Claude plan.

- **Widget (4x2):** today's applications against your daily target (minimum and target from Jobfolio Settings, default 10 and 20), how many jobs are ready to auto-apply, how many need you, how many are due within 2 days, and the split across LinkedIn, Naukri, Indeed and others.
- **App:** the same numbers, plus lists of jobs that need you (with Open link and I applied), jobs ready to auto-apply, and jobs applied today.
- **Reminders:** 9 AM the day before and on the day of each deadline or early-bird date, and a 7 PM summary when anything is waiting. Checked on each sync (about every 30 minutes).

Only applications that went in count toward the target. Jobs waiting on you do not.

## Sign-in
- **Continue with Google** (Supabase OAuth with PKCE). Google signs you in to the same Jobfolio account when the Gmail address matches. Needs, once, in Supabase: the Google provider turned on with a Google OAuth client, and `app.jobfolio.tracker://login` added to Authentication > URL Configuration > Redirect URLs.
- Or your Jobfolio email and password.

## Fields it reads (all inside each job's `data`)
| Field | Meaning |
| --- | --- |
| `status` | Jobfolio status. `applied` and later count as applied. |
| `appliedAt` | When it was applied (milliseconds). |
| `appliedBy` | `claude` or `you`. |
| `lane` | `auto` (simple quick-apply Claude can submit from your Chrome at your PC) or `you` (needs you). Unset counts as `you`. |
| `deadline`, `earlyBird` | `YYYY-MM-DD`. |
| `source` / `applyOn` | The site. |
| `link` | The saved link to open later. |

The counting rules match `laneOf` and `dailyStats` in `lib.js`; `app/src/test` and `test/daily.test.js` check the same cases.

## Build
GitHub Actions builds an unsigned APK on every push that touches `android/`. The APK is kept on a draft release (visible only to the repo owner) and signed outside the repo with a fixed key, so updates install over each other.
