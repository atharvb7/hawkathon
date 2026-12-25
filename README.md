# Hawkathon website

The registration site for Hawkathon 2.0, the flagship hackathon of Universal AI University (second edition), run by AI Pulse. Built with [Astro](https://astro.build) and hosted on Vercel. Each team registers once, through its team leader, and is saved as one row in an Excel sheet in the university OneDrive.

Registration opens and closes automatically on the dates in `src/data/event.ts` (`registration.opens` / `registration.closes`), checked on the server. Team size limits are `teamMin` / `teamMax` there too.

## How a registration reaches the sheet

```
Browser form ──► /api/register ──► safety store (Upstash) ──► team sees "registered"
                 checks everything       │
                                         └─► copied to Excel one row at a time, in order,
                                             through the Power Automate flow, retried until it works
```

The browser never talks to Power Automate. Every registration is saved to the safety store first, so a slow, busy or broken Power Automate can't lose a team or show them an error. Rows are then copied into Excel one at a time (Excel doesn't like several writers at once), and any that fail are retried: by the next registration, by a run that keeps going until the queue is empty, and by a daily safety-net job. Organisers can download everything from the store at any time.

The server step (`api/register.ts`, rules in `src/lib/registration.ts`, store in `src/lib/store.ts`):

- rejects bots with Cloudflare Turnstile (an invisible "are you human" check)
- limits each network to 60 registrations per 10 minutes (generous, because a campus Wi-Fi or a Jio connection is shared by many students), refuses huge or malformed requests, and refuses calls from other websites
- checks every field again: lengths, email and phone formats, allowed values, team size matching the number of people, unique emails and phone numbers, both consent boxes
- enforces the registration dates with the server's clock
- creates the team ID and the IST timestamp itself
- defuses spreadsheet formulas: any cell starting with `=`, `+`, `-` or `@` gets a leading apostrophe so Excel shows it as text
- refuses a second team from the same team leader
- refuses a team name another team already has. Capitals, spaces and punctuation are ignored, so "Night Owls" and "night-owls" count as the same name. The name is reserved in the safety store with an atomic "first one wins" step, so two teams submitting the same name at the same instant can't both get it. The daily job also reserves the names of any teams registered before this check existed
- never logs anyone's personal details

The Power Automate link is a server secret (`REGISTER_FLOW_URL`), so it never appears in the page.

## Run it

Use Node 24 (see `.nvmrc`).

```bash
npm install
npm run dev        # http://localhost:4322 (form shows the team card without sending anything)
npm test           # 31 tests: security, validation, unique team names, and load tests (150 teams at once, flaky Excel)
npm run build      # production build in dist/
```

## Where things live

| What | File |
| --- | --- |
| Dates, the three themes and their briefs, timeline, FAQ, privacy notice details | `src/data/event.ts` (the themes are the `themes` list) |
| Logos of Universal AI University and AI Pulse | `public/logos/` |
| College and city suggestions | `public/directory/` |
| The page | `src/pages/index.astro` |
| Form logic in the browser | `src/scripts/register.ts` |
| Server step (Vercel function) | `api/register.ts` |
| Server-side rules and the Excel row | `src/lib/registration.ts` |
| Safety store and copying to Excel | `src/lib/store.ts` |
| Organiser backup download | `api/export.ts` |
| Retry copying to Excel (daily job and by hand) | `api/deliver.ts` |
| Tests | `test/registration.test.ts`, `test/store.test.ts` |
| Security headers (CSP, framing, etc.) | `vercel.json` |
| Colours, fonts | `src/styles/global.css` |
| HawkAI mascot image | `public/hawkai.png` |
| Registration card (share image) | `src/scripts/card.ts` |

## Set up before 25 December

Do these in order. Use the university account for Microsoft steps.

### 1. Make the Excel sheet

1. In OneDrive, create a workbook called `Hawkathon Registrations.xlsx`. **Share it only with the organisers**, never "anyone with the link".
2. In row 1 type these 14 headers, one per column, exactly as written:

   `submittedAt, teamId, teamName, teamSize, category, college, round1, leaderName, leaderEmail, leaderPhone, members, food, consent, heardFrom`

3. Select columns A to N, then **Home > Number Format > Text**. This keeps phone numbers intact and stops anything typed from turning into a formula.
4. Select the header row, then **Insert > Table** and tick "My table has headers". In **Table Design**, rename the table to `Registrations`.
5. Turn on **Wrap Text** for the `members` column so each person shows on their own line.

What each column holds (`category` is the theme the team chose: Inclusive Bharat, Safe Bharat or Smarter Bharat): `members` lists the whole team, leader first, one line per person (name | email | phone | course, year | food). `college` contains the college name and city. `food` gives meal counts, like `Yes (Veg 2, Jain 1)`. `consent` records the team's agreement to share its details. `submittedAt` is in IST, like `21 Dec 2026, 4:12 pm`.

College and city suggestions use an AISHE institutional directory snapshot, the GeoNames India gazetteer, and the original curated suggestions. The college list loads on demand and each city lookup downloads only its first-letter file. Applicants can enter names missing from the list. Source details and licenses are in `public/directory/SOURCES.txt`.

### 2. Make the flow

1. Go to [make.powerautomate.com](https://make.powerautomate.com). **Create > Instant cloud flow**, trigger **When an HTTP request is received**, then **Create**. (It's a Premium trigger: use the university licence or the free Premium trial. The 90-day trial started near 21 December covers the February finale.)
2. In the trigger, set **Who can trigger the flow** to **Anyone**, and paste this into **Request Body JSON Schema**:

   ```json
   {
     "type": "object",
     "required": ["submittedAt", "teamId", "teamName", "teamSize", "category", "college", "round1", "leaderName", "leaderEmail", "leaderPhone", "members", "food", "consent", "heardFrom"],
     "properties": {
       "submittedAt": { "type": "string" },
       "teamId": { "type": "string" },
       "teamName": { "type": "string" },
       "teamSize": { "type": "string" },
       "category": { "type": "string" },
       "college": { "type": "string" },
       "round1": { "type": "string" },
       "leaderName": { "type": "string" },
       "leaderEmail": { "type": "string" },
       "leaderPhone": { "type": "string" },
       "members": { "type": "string" },
       "food": { "type": "string" },
       "consent": { "type": "string" },
       "heardFrom": { "type": "string" }
     }
   }
   ```

3. In the trigger's **Settings**: turn on **Secure inputs** and **Secure outputs** (so the flow's run history doesn't show people's details). Leave **Concurrency control off**: Power Automate refuses to save it together with a Response step, and it isn't needed, because the site's server already sends rows to the flow one at a time.
4. **+ New step > Excel Online (Business) > Add a row into a table.** Location: OneDrive for Business. Document library: OneDrive. File: `Hawkathon Registrations.xlsx`. Table: `Registrations`. Fill each of the 14 boxes with the matching item from the trigger's dynamic content. In this step's **Settings**, turn on **Secure inputs** too.
5. **+ New step > Response.** Status code `200`. Body: `{"ok": true}`. (The Response must come after "Add a row", so the site only says "registered" once the row is saved.)
6. **Save**, then copy the trigger's **HTTP URL**. Treat it like a password: don't paste it in chats, documents or code. It goes only into Vercel (next steps). If it ever leaks, delete the trigger, add a new one (that gives a new URL) and update Vercel.

### 3. Set up the human check (Cloudflare Turnstile, free)

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com) and open **Turnstile > Add widget**.
2. Name it `Hawkathon`, add the site's domain (for example `hawkathon.fridayy.site`, plus the `*.vercel.app` address while testing), mode **Managed**.
3. Copy the **Site key** and the **Secret key**.

### 4. Deploy on Vercel

1. Import this repository in Vercel. It detects Astro; keep the defaults (Node 24 comes from `package.json`).
2. **Add the safety store:** in the Vercel project, **Storage > Create > Upstash for Redis** (free plan). Pick the **Mumbai (ap-south-1)** region, connect it to the project for Production. This adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically.
3. **Settings > Environment Variables**:

   | Name | Value | Environments | Sensitive |
   | --- | --- | --- | --- |
   | `REGISTER_FLOW_URL` | the Power Automate HTTP URL | **Production only** | yes |
   | `TURNSTILE_SECRET_KEY` | Turnstile secret key | Production (and Preview if you test there) | yes |
   | `PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key | Production and Preview | no |
   | `ADMIN_PASSWORD` | a long password for organisers (16+ characters, e.g. four random words and a number) | Production | yes |
   | `CRON_SECRET` | another long random string (Vercel uses it to run the daily job) | Production | yes |

   Keeping `REGISTER_FLOW_URL` on Production only means preview deployments can never write real rows. In production, the server refuses all registrations if `TURNSTILE_SECRET_KEY` is missing, so a forgotten key can't leave the sheet unprotected.
4. Redeploy. Then check:
   - Open `https://<your site>/api/register` in a browser. It should say `{"ok":false,"error":"Use POST."}`, which means the server step is running.
   - Register a test team (on or after 25 December, or temporarily change `registration.opens`), check the row appears in the sheet, then delete the test row.
   - Open `https://<your site>/api/export`, enter any username and the `ADMIN_PASSWORD`: a spreadsheet of all registrations downloads.
5. Set `site` in `astro.config.mjs` to the real address, and use the same address for the hackathon's `rsvp` in the AI Pulse website (`website/src/content/events/2027-02-hackathon.md`).

## Enable My Team and Round 1

My Team uses the team leader’s registration email and the existing Upstash registrations. Verify that a registration appears in the organiser export before enabling sign-in. Rows stored only in Excel need to be reconciled with the registration store before those teams can sign in.

In `npm run dev`, register a test team and open My Team from the same tab. The local demo code is `123456`. The preview stores test teams and submissions in that tab and sends no emails.

1. Create a dedicated Supabase project for Hawkathon. Enable email sign-in, email confirmation, and the Turnstile CAPTCHA provider using the existing site’s matching keys. Set the email OTP expiry to 10 minutes and review the project’s authentication rate limits for launch traffic. [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha)
2. Verify an approved sending domain with Brevo and Resend. Set both provider API keys and the same verified sender address as `OTP_FROM_EMAIL` in Vercel. The send hook reserves up to 280 Brevo attempts and 100 Resend attempts in any rolling 24 hours. These budgets assume the provider accounts have capacity for this site. Resend is used when Brevo runs out of reserved attempts or explicitly rejects a send.
3. In Vercel, set `TEAM_PORTAL_ORIGIN` to the exact HTTPS origin, without a trailing slash, and set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SEND_EMAIL_HOOK_SECRET`. In Supabase, enable the HTTP Send Email Hook with the same secret and the production URL ending in `/api/send-team-code`. The hook verifies each request and delivers signup and sign-in codes to registered leaders. [Supabase Send Email Hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)
4. Test sign-in and access with two organiser test teams. Verify delivery through each provider, that one team cannot see another team’s details, and that a submission survives signing out and back in. My Team is linked from the homepage. Team leaders can choose to stay signed in for 21 days on a trusted device.
5. Set `ROUND_1_OPENS_AT` and `ROUND_1_CLOSES_AT` to the agreed timestamps with the IST offset and redeploy to open submissions on schedule. Each team has one saved submission in Upstash and can update it before the deadline. The current submission form takes shareable HTTPS links for decks and videos.
6. Use `/organisers/` with the existing organiser password to download the submissions CSV for judging. After Round 1 closes, enter the complete set of finalist team IDs and publish. Each finalist must have submitted in Round 1, with up to 14 teams from each theme. Publishing replaces the public list at `/results/` and updates each signed-in team’s result. The public list contains only team names, IDs and themes.
7. Finalists can save their team's Veg and Jain meal counts in My Team. Organisers can download **Finalist meals CSV** from the organiser page. Empty cells mean that the team has not submitted its counts. The registration export keeps its existing columns for the Excel workflow.

## Running registrations

- **Backup download (any time):** `https://<your site>/api/export`, then any username and the `ADMIN_PASSWORD`. It lists every registration, with an `inExcel` column showing `yes` or `waiting`. Download it daily during registrations as an extra backup.
- **Rows waiting for Excel:** if `inExcel` shows `waiting` for long, check the Power Automate flow's run history, fix it, then open `https://<your site>/api/deliver` (same password) to copy everything waiting straight away. It shows how many were copied and how many are still waiting. It also runs by itself every day at 9:00 am IST.
- **Load:** the site's pages are served from Vercel's worldwide network (about 150 KB per first visit; Vercel's free plan includes about 100 GB a month, roughly 650,000 first visits). If a post goes viral, watch **Usage** in Vercel; switching to Pro for December to February removes the risk of the free plan pausing the site.

- **Duplicates:** the server blocks quick double submissions, but the same person could still end up in two teams. Before Round 1, use **Conditional Formatting > Highlight Duplicate Values** on `leaderEmail` and search `members` for repeated emails.
- **Privacy:** the notice on the form says data is kept until two months after the finale (`privacy.keepUntil` in `src/data/event.ts`) and gives `aipulse@universalai.in` as the contact (`privacy.contact`). When that date comes, delete the Excel rows and the safety store (Vercel > Storage > the Upstash database > Delete), and remove the `ADMIN_PASSWORD`. Delete the sheet's rows when that time comes, and only share it with the organising team.
