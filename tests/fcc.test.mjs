import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applicationHref, noticePage} from '../fcc.mjs';

test('Before posting, the FCC page contains only a dated status', () => {
  const html = noticePage('');
  assert.match(html, /no pending applications subject to/);
  assert.match(html, /Last updated <time datetime="\d{4}-\d{2}-\d{2}">[A-Z][a-z]+ \d+, \d{4}<\/time>/);
  assert.doesNotMatch(html, /<nav|<a |<script|<footer|<img|<header|filed an application/);
});

test('A release in the future in New Bern or an invalid release date stops the build', () => {
  const now = new Date('2027-01-04T04:59:00Z');
  for (const bad of ['2027-01-04','2026-12-29','2026-11-31','unknown']) {
    assert.throws(()=>noticePage(bad,now),/acceptance notice date/);
  }
});

test('Once activated, only the proposed station notice and a direct public LMS link appear', () => {
  const html = noticePage('2027-01-04',new Date('2027-01-04T05:01:00Z'));
  assert.match(html,/On December 30, 2026, Craven County SBA, Inc\., applicant for a new low power television station on Channel 11, New Bern, North Carolina/);
  assert.match(html,/comments and petitions/);
  assert.match(html,/0000312092/);
  assert.doesNotMatch(html, /<nav|<script|<footer|<img|<header|<time|no pending/);
  assert.deepEqual([...html.matchAll(/<a href="([^"]+)"/g)].map(m=>m[1]), [applicationHref]);
  const url = new URL(applicationHref.replaceAll('&amp;','&'));
  assert.equal(url.origin+url.pathname,'https://enterpriseefiling.fcc.gov/dataentry/public/tv/draftCopy.html');
  assert.equal(url.searchParams.get('appKey'),'8a179945a2c8099801a2c9380a41018e');
  assert.equal(url.searchParams.get('id'),url.searchParams.get('appKey'));
});
