# Hawkathon website

The registration site for Hawkathon 3.0, the flagship hackathon of Universal AI University (third edition), run by AI Pulse. Built with [Astro](https://astro.build), one static page, no database. Each team registers once, through its team leader, and is saved as one row in an Excel sheet in your university OneDrive.

Registration opens and closes automatically on the dates in `src/data/event.ts` (`registration.opens` / `registration.closes`). Team size limits are `teamMin` / `teamMax` there too.

## Run it

```bash
npm install
npm run dev        # http://localhost:4322
npm run build      # production build in dist/
```

While `PUBLIC_REGISTER_URL` is empty, `npm run dev` shows the registration card without sending anything, so you can try the form. A production build with no URL tells visitors registrations aren't open yet.

## Where things live

| What | File |
| --- | --- |
| Dates, problem statement categories and problem statements, timeline, FAQ | `src/data/event.ts` (see the note above `tracks` for adding more) |
| The page | `src/pages/index.astro` |
| Form logic (sending to Excel) | `src/scripts/register.ts` |
| Colours, fonts | `src/styles/global.css` |
| HawkAI mascot image (hero and registration card) | `public/hawkai.png` |
| Registration card (share image) | `src/scripts/card.ts` |

## Connect the form to Excel (Microsoft 365, university account)

Only the team leader registers. The form sends one JSON object per team to a Power Automate flow, which adds it as one row to an Excel table. That's 13 columns. The `members` cell lists the whole team, leader first, one line per person (name, email, phone, course and year, food preference). Turn on **Wrap Text** for that column to see each person on their own line. The `food` column gives the meal counts, for example `Yes (Veg 2, Jain 1)`. `submittedAt` is in India time, like `21 Dec 2026, 4:12 pm`.

### 1. Make the Excel sheet

1. Sign in to OneDrive with the university account and create a workbook called `Hawkathon Registrations.xlsx`.
2. In row 1 type these headers, one per column, exactly as written:

   `submittedAt, teamId, teamName, teamSize, category, college, round1, leaderName, leaderEmail, leaderPhone, members, food, heardFrom`

3. Select the header row, then **Insert > Table** and tick "My table has headers". With the table selected, open **Table Design** and rename it to `Registrations`.

### 2. Make the flow

1. Go to [make.powerautomate.com](https://make.powerautomate.com) with the same account.
2. **Create > Instant cloud flow**, pick the trigger **When an HTTP request is received**, then **Create**.
3. In the trigger, set **Who can trigger the flow** to **Anyone**, and paste this into **Request Body JSON Schema**:

   ```json
   {
     "type": "object",
     "properties": {
       "submittedAt": {
         "type": "string"
       },
       "teamId": {
         "type": "string"
       },
       "teamName": {
         "type": "string"
       },
       "teamSize": {
         "type": "string"
       },
       "category": {
         "type": "string"
       },
       "college": {
         "type": "string"
       },
       "round1": {
         "type": "string"
       },
       "leaderName": {
         "type": "string"
       },
       "leaderEmail": {
         "type": "string"
       },
       "leaderPhone": {
         "type": "string"
       },
       "members": {
         "type": "string"
       },
       "food": {
         "type": "string"
       },
       "heardFrom": {
         "type": "string"
       }
     }
   }
   ```

4. **+ New step > Excel Online (Business) > Add a row into a table.** Location: OneDrive for Business. Document library: OneDrive. File: `Hawkathon Registrations.xlsx`. Table: `Registrations`. Each column now shows a box: fill each with the matching item from the trigger's dynamic content (teamName into teamName, and so on, for all 13 columns).
5. **+ New step > Response.** Status code `200`. Add a header `Access-Control-Allow-Origin` with value `*`. Body: `{"ok": true}`.
6. **Save.** Open the trigger again and copy the **HTTP URL** it now shows.

### 3. Point the site at the flow

Create a `.env` file in this folder:

```bash
PUBLIC_REGISTER_URL=https://...the HTTP URL you copied...
```

Set the same variable in your host's settings (Vercel, Netlify or Cloudflare Pages), rebuild, and submit a test registration. A row should appear in the sheet within a few seconds.

### If the HTTP trigger is locked

"When an HTTP request is received" is a **Premium** trigger. If Power Automate shows a Premium badge and won't let you save:

- Check whether the university licence includes Premium (ask IT), or start the free Power Automate Premium trial from the banner. The trial covers registrations through the February finale.
- Otherwise, the site can send to a small serverless function that writes to the same Excel file through Microsoft Graph instead. That needs an app registration in Azure, which the university's IT may have to approve.

## Deploy

Vercel, Netlify or Cloudflare Pages all work. Build command `npm run build`, output folder `dist`, plus the `PUBLIC_REGISTER_URL` environment variable. Set `site` in `astro.config.mjs` to the real address, and use the same address for the hackathon's `rsvp` in the AI Pulse website (`website/src/content/events/2027-02-hackathon.md`).
