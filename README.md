# New Bern 29 TV

Local television website for New Bern, North Carolina. The public pages cover viewing information, a seven-day TV guide, weather, public notices, the community calendar and station information. No contact details or demo programs are published.

## Development and production

Use Node.js 22 or later. Run `npm ci`, then `npm start` to serve http://127.0.0.1:4173. Run `npm test` for automated checks and `npm run build` to generate the site in `dist/`.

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

## FCC public notice for application 0000312092

The [filing summary](https://newbern29.com/public-notice) links to the proposed New Bern LPTV station’s application in FCC LMS. The separate [FCC Applications page](https://newbern29.com/fcc-applications) contains the dated inactive statement or the formal online notice. Both pages work without JavaScript.

1. Check the FCC acceptance-for-filing public notice for file 0000312092, facility 800943. Confirm the direct LMS link opens the correct application for a signed-out visitor. The station uses 29 as its brand. The filing specifies physical channel 11.
2. On the date the FCC releases the acceptance public notice, or within five business days after release, set `acceptanceReleaseDate` in [fcc.mjs](fcc.mjs) to the release date in YYYY-MM-DD format. Keep the filing date of December 30, 2026 in the notice text. This is a manual change. The site does not monitor FCC releases.
3. Run `npm test` and `npm run build`, deploy to production, then follow the FCC Applications link on the homepage and verify the notice and LMS link. Record the start time and keep dated screenshots.
4. Keep the formal notice online for at least 30 consecutive days from actual posting. It does not expire automatically. Before removing it, confirm the posting period is complete and no other application requires notice, clear `acceptanceReleaseDate`, set `inactiveUpdated` to the new update date and deploy again.

See [47 CFR § 73.3580](https://www.ecfr.gov/current/title-47/chapter-I/subchapter-C/part-73/subpart-H/section-73.3580), especially (b)(2) and (c)(1)(i).
