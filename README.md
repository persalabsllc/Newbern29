# New Bern 29 TV

Local television website for New Bern, North Carolina. The public pages cover viewing information, a seven-day TV guide, weather, public notices, the community calendar and station information. No contact details or demo programs are published.

## Development and production

Use Node.js 22 or later. Run `npm ci`, then `npm start` to serve http://127.0.0.1:4173. Run `npm test` for automated checks and `npm run build` to generate the seven pages in `dist/`.

Vercel builds the production site from `main`. The build in `build.mjs` combines the public files, station information and navigation. The serverless functions are in `api/`. No API keys are required. The production domain is newbern29.com.

## Turning on the stream and listings

Edit [public/programs.json](public/programs.json) and deploy to update the schedule or player.

- Set `streamUrl` to the public HTTPS HLS playlist ending in `.m3u8` or a direct browser-compatible video URL. Never publish a private key or an encoder ingest address. Allow access from your website on both the playlist and segments. An empty string keeps the prelaunch screen visible.
- In `programs`, add one object per broadcast containing a `title`, `start`, `end` and optional `description`. Use ISO 8601 times with an explicit offset, for example `2027-01-15T18:00:00-05:00`. Listings must have a positive duration and cannot overlap. The schedule uses America/New_York time, even when a viewer is elsewhere.
- Confirm the launch date, channel and coverage before updating the antenna instructions, station copy and prelaunch text in `build.mjs`. There is no broadcast stream or published programming at launch of this website.

## Local information

- Weather uses NWS observations from KEWN and the MHX 45,74 forecast grid. Alternate NWS endpoints handle feed failures. Conditions and forecasts are checked independently for freshness.
- Calendar entries come from public Visit New Bern event metadata. The site links back to each event and offers iCalendar downloads.
- New Bern and Craven County public notices link directly to city headlines and the county news feed. Source links remain available if a feed is offline.

The homepage uses one AI-generated waterfront illustration. Inter is bundled under the [SIL Open Font License](public/assets/inter-license.txt). HLS.js is loaded only for streams that need it. Its license is included in the build.
