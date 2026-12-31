// Proposed New Bern LPTV station. See 47 CFR 73.3580 and the posting steps in README.md.
// Enter the date of the FCC acceptance public notice only after checking the actual release.
const acceptanceReleaseDate = '';
const inactiveUpdated = '2026-12-30';
const applicationId = '8a179945a2c8099801a2c9380a41018e';
export const applicationHref = 'https://enterpriseefiling.fcc.gov/dataentry/public/tv/draftCopy.html?displayType=html&amp;appKey='+applicationId+'&amp;id='+applicationId+'&amp;goBack=N';
export const fileNumber = '0000312092';
const easternDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/New_York'});

export function noticePage(released = acceptanceReleaseDate, now = new Date()) {
  if (released) {
    const date = new Date(released + 'T00:00:00Z');
    if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== released ||
        released < '2026-12-30' || released > easternDate.format(now)) {
      throw new Error('Check the FCC acceptance notice date. It must be a valid date between filing and today in New Bern.');
    }
  }
  const lastUpdated = new Date(inactiveUpdated+'T12:00:00Z').toLocaleDateString('en-US', {timeZone:'America/New_York',dateStyle:'long'});
  const body = released ? `
    <p>On December 30, 2026, Craven County SBA, Inc., applicant for a new low power television station on Channel 11, New Bern, North Carolina, filed an application with the Federal Communications Commission for a construction permit.</p>
    <p>Members of the public wishing to view this application or obtain information about how to file comments and petitions on the application can visit <a href="${applicationHref}">FCC application ${fileNumber}</a>.</p>` : `
    <p>There are currently no pending applications subject to the FCC’s online public notice posting requirement.</p>
    <p>Last updated <time datetime="${inactiveUpdated}">${lastUpdated}</time></p>`;
  // The notice has its own minimal document. Keep unrelated content and navigation off this page.
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>FCC Applications | New Bern 29 TV</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <main class="wrap notice" aria-label="FCC Applications">${body}
  </main>
</body>
</html>`;
}
