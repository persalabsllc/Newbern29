# New Bern 29 TV

Local television website for New Bern, North Carolina. The public pages cover on-demand shows, viewing information, a seven-day TV guide, weather, public notices, the community calendar and station information. No contact details or demo programs are published.

## Development and production

Use Node.js 22 or later. Run `npm ci`, then `npm start` to serve http://127.0.0.1:4173. Run `npm test` for automated checks and `npm run build` to generate the site in `dist/`.

Vercel builds the production site from `main`. The build in `build.mjs` combines the public files, station information and navigation. The serverless functions are in `api/`. The upload endpoint uses a project-connected private Vercel Blob store. The production domain is newbern29.com.

## Viewer submissions

The [upload page](https://newbern29.com/upload) accepts up to five images or videos (250 MB each, 500 MB combined). Name, email, phone, message and the unchecked rebroadcast option are independent and optional. Uploads never enter the public catalog automatically.

In the Vercel project, open Storage → newbern29-submissions → Manage Blobs → `inbox`. A folder ends with the confirmation number the viewer receives. Look for the server-created receipt alongside the numbered originals. A folder without a receipt is incomplete. In `00-REVIEW-ONLY.json` the viewer has given no broadcast permission. In `00-REBROADCAST-YES.json` the viewer has checked the permission box. The record includes the text shown, the viewer's choice, timestamps, any supplied details, original filenames and corresponding stored paths. Check the source and rights before use. Keep contact details private and treat files as untrusted.

The project uses Blob OIDC, `BLOB_STORE_ID` and `BLOB_WEBHOOK_PUBLIC_KEY`. Server-issued upload grants are confined to each assigned path, size and content type. The browser sends originals directly to private storage, with multipart transfers above 8 MB. Session records and unfinished uploads have a one-day expiration. The server checks sizes, types and file signatures before removing expiration for completed files and saving a receipt. Completed submissions remain until station staff remove them. Review storage usage periodically.

Run `npm test` without storage access. The local page and validation work with `npm start`. Completing a real upload requires the project connection or a separate private test store and matching server credentials. Do not commit credentials or viewer submissions.

## On Demand

The public catalog at [newbern29.com/on-demand](https://newbern29.com/on-demand) is curated in [episodes.json](episodes.json). Only include public videos with embedding enabled. The site serves cover images and loads Facebook's player after a visitor chooses to play an episode. Live TV configuration remains separate.

1. Open the posted Reel on the [station Facebook page](https://www.facebook.com/people/New-Bern-29-tv/61598065120093/) and verify its title and runtime. Open any share link first to get the full Reel address. Copy the digits after /reel/ as a quoted string in the reel field.
2. Add a 16:9 WebP cover in public/assets/shows/ named for the new episode ID. Use a unique lowercase slug with hyphens. The build generates JPEG share previews automatically. Keep photo attributions in the About page’s Sources and imagery section up to date.
3. Copy an episode entry to the top of the episodes list and replace its values. Use the original show ID and episode number. Mark vertical shorts with portrait set to true and omit the number only for standalone shorts. Use titleCard for centered lettering so the play button sits to the side.
4. To add a series, include its title, genre, ID and description in shows and supply a separate landscape cover named for the show ID. The first three episodes populate the homepage. Change featured to select the opening video. Keep existing IDs stable for shared links.
5. Run npm test and npm run build. Check the show filter, cover, player and Facebook link in a signed-out browser. If a Reel becomes private, remove the entry and update featured if necessary. Remove a show with no remaining episodes.

## Turning on the stream and listings

Edit [public/programs.json](public/programs.json) and deploy to update the schedule or player.

- Set `streamUrl` to the public HTTPS HLS playlist ending in `.m3u8` or a direct browser-compatible video URL. Never publish a private key or an encoder ingest address. Allow access from your website on both the playlist and segments. An empty string keeps the prelaunch screen visible.
- In `programs`, add one object per broadcast containing a `title`, `start`, `end` and optional `description`. Use ISO 8601 times with an explicit offset, for example `2027-01-15T18:00:00-05:00`. Listings must have a positive duration and cannot overlap. The schedule uses America/New_York time, even when a viewer is elsewhere.
- Confirm the launch date, channel and coverage before updating the antenna instructions, station copy and prelaunch text in `build.mjs`. The over-the-air signal and live stream are still in development.

## Local information

- Weather uses NWS observations from KEWN and the MHX 45,74 forecast grid. Alternate NWS endpoints handle feed failures. Conditions and forecasts are checked independently for freshness.
- Calendar entries come from public Visit New Bern event metadata. The site links back to each event and offers iCalendar downloads.
- New Bern and Craven County public notices link directly to city headlines and the county news feed. Source links remain available if a feed is offline.

## Station branding and maps

The header uses `brand.svg` on a light background and the player and footer use `brand-light.svg` on dark backgrounds. The holding screen on the viewing page uses an AI-generated waterfront illustration. [Inter](public/assets/inter-license.txt) and [Montserrat](public/assets/montserrat-license.txt) are bundled under the SIL Open Font License. The build includes the HLS.js license and the player loads HLS.js only for streams that need it.

The two original maps were rendered using the U.S. Census Bureau’s 2025 TIGER/Line water, road and place data. The homepage artwork in `two-rivers.webp` shows downtown New Bern in perspective. Its rings are decorative.

The north-up map in `signal-area.webp` shows the modeled 48 dBµV/m F(50,90) contour for the proposed 600 W RF 11 facility, using the “Bridgeton • 600 W” polygon from the station’s channel study. It estimates reception and is shared by the homepage and the viewing page. The 1728 × 1128 image uses a local azimuthal equidistant projection centered on 35.125° N, 77.00138889° W at 15 pixels per kilometer. If the proposal changes, update the contour, distance text and accessible description together. Keep the SVG town labels and scale in `build.mjs` aligned with the image.

## FCC public notice for application 0000312092

The [filing summary](https://newbern29.com/public-notice) links to the proposed New Bern LPTV station’s application in FCC LMS. The separate [FCC Applications page](https://newbern29.com/fcc-applications) contains the dated inactive statement or the formal online notice. Both pages work without JavaScript.

1. Check the FCC acceptance-for-filing public notice for file 0000312092, facility 800943. Confirm the direct LMS link opens the correct application for a signed-out visitor. The station uses 29 as its brand. The filing specifies physical channel 11.
2. On the date the FCC releases the acceptance public notice, or within five business days after release, set `acceptanceReleaseDate` in [fcc.mjs](fcc.mjs) to the release date in YYYY-MM-DD format. Keep the filing date of December 30, 2026 in the notice text. This is a manual change. The site does not monitor FCC releases.
3. Run `npm test` and `npm run build`, deploy to production, then follow the FCC Applications link on the homepage and verify the notice and LMS link. Record the start time and keep dated screenshots.
4. Keep the formal notice online for at least 30 consecutive days from actual posting. It does not expire automatically. Before removing it, confirm the posting period is complete and no other application requires notice, clear `acceptanceReleaseDate`, set `inactiveUpdated` to the new update date and deploy again.

See [47 CFR § 73.3580](https://www.ecfr.gov/current/title-47/chapter-I/subchapter-C/part-73/subpart-H/section-73.3580), especially (b)(2) and (c)(1)(i).
