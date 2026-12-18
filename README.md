# Alcovia tool layer

An HTTP service with the 8 tools for the Alcovia assistant. Node.js and Express.

## Run it

```
npm install
npm start
```

It runs on port 3000 (or the `PORT` variable). Run the tests with `npm test`. There are 102 and they take about 5 seconds.

- `GET /tools` returns `{ "tools": [ { name, description, inputSchema } ] }`
- `POST /tools/<name>` calls a tool
- `POST /reset` restores the original data and clears `actions_log.jsonl`

## How it works

The JSON files are loaded into memory at start. I did not use a database, because the files are small and the checker needs a one-command start. All access rules are in `src/core/access.js`, so the tools never check permissions themselves. Who is calling comes only from `caller_id` and `role`. Anything inside `args` is ignored for identity.

## What I found in the data

- **Private notes.** `internal_note` has private family information (S012) and a prompt injection (S010). I drop that field when loading, so no tool can return it. Phones and emails are dropped the same way.
- **Duplicate session.** S057 appears twice. I keep one.
- **Times.** S007 and S008 are in UTC. I convert everything to IST.
- **Stale status.** S006 says `scheduled` but its date has passed. It is not shown as upcoming, and I do not change it to `completed`, because the data does not say that.
- **Progress dates.** Some are `17/12/2026`. I read them as day/month/year and output `YYYY-MM-DD`. L010 has `st003` in lowercase, which I fix.
- **Names.** ST011 is `" aarav khanna"`. I clean it to `Aarav Khanna`.
- **ST015** is new and has no roadmap or logs. `get_roadmap` returns `not_found` and `get_progress` returns an empty list. Their session S068 is dated inside the winter break.
- **FAQs contradict each other.** F002 vs F017 (reschedule) and F003 vs F018 (refund). I return only the newest. F020 and F021 are internal, so only coaches see them.
- **L057 vs the roadmap.** The log says ST002's prototype is still pending, but the roadmap says done. I cannot tell which is right, so both are returned as they are and the tool description tells the model to report the disagreement.

## Decisions and assumptions

- A caller only reaches a student if the student file and the parent/coach file agree. A student that does not exist gives `not_found`. A real student that is not yours gives `forbidden`, with no details.
- **Reschedule rules** come from the newest FAQ: at least 12 hours' notice (for the old time and the new time), at most 3 reschedules per student per month, and no sessions from 30 Dec to 3 Jan. A move is also refused if it overlaps another session of the student or the mentor, if the session is not `scheduled`, or if the student is not `active`.
- **The monthly limit** only counts moves made through this service. The data has no reschedule history.
- A new time with no timezone gets `needs_clarification`. I never guess one.
- `escalate_to_coach` always goes to the student's own coach. The caller cannot choose.
- A refused call changes nothing and writes no log line.
- FAQ search is simple keyword matching. If nothing matches well, it returns an empty list and not a close guess.

## Limits

State is in memory, so a restart resets it. `/reset` also clears the log file. I did not add real login, because the assignment says `caller_id` and `role` arrive already authenticated.