# Hawkathon website

The registration site for Hawkathon, the flagship hackathon of Universal AI University, run by AI Pulse. Built with [Astro](https://astro.build), one static page, no database. Every registration is saved as a row in an Excel sheet in your university OneDrive.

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

The form sends one JSON object per registration to a Power Automate flow. The flow adds it as a row to an Excel table.

### 1. Make the Excel sheet

1. Sign in to OneDrive with the university account and create a workbook called `Hawkathon Registrations.xlsx`.
2. In row 1 type these headers, one per column, exactly as written:

   `submittedAt, registrationId, fullName, email, phone, fromUai, university, city, course, year, teamName, teamSize, track, round1, food, diet, heardFrom`

3. Select the header row, then **Insert > Table** and tick "My table has headers". With the table selected, open **Table Design** and rename it to `Registrations`.

### 2. Make the flow

1. Go to [make.powerautomate.com](https://make.powerautomate.com) with the same account.
2. **Create > Instant cloud flow**, pick the trigger **When an HTTP request is received**, then **Create**.
3. In the trigger, set **Who can trigger the flow** to **Anyone**, and paste this into **Request Body JSON Schema**:

   ```json
   {
     "type": "object",
     "properties": {
       "submittedAt": { "type": "string" }, "registrationId": { "type": "string" },
       "fullName": { "type": "string" }, "email": { "type": "string" }, "phone": { "type": "string" },
       "fromUai": { "type": "string" }, "university": { "type": "string" }, "city": { "type": "string" },
       "course": { "type": "string" }, "year": { "type": "string" },
       "teamName": { "type": "string" }, "teamSize": { "type": "string" }, "track": { "type": "string" },
       "round1": { "type": "string" }, "food": { "type": "string" }, "diet": { "type": "string" },
       "heardFrom": { "type": "string" }
     }
   }
   ```

4. **+ New step > Excel Online (Business) > Add a row into a table.** Location: OneDrive for Business. Document library: OneDrive. File: `Hawkathon Registrations.xlsx`. Table: `Registrations`. Each column now shows a box: fill each with the matching item from the trigger's dynamic content (fullName into fullName, and so on).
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
