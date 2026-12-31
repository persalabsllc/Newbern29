import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadPrograms, nowNext, guideDays, onDay} from '../public/programs.js';

const evening = {title:'A', start:'2027-01-01T23:00:00-05:00', end:'2027-01-02T00:00:00-05:00'};
const midnight = {title:'B', start:evening.end, end:'2027-01-02T01:00:00-05:00'};

test('loads a secure stream and sorts listings', async t => {
  const streamUrl = 'https://example.org/feed.m3u8';
  t.mock.method(globalThis, 'fetch', async () => Response.json({streamUrl, programs:[midnight, evening]}));
  assert.deepEqual(await loadPrograms(), {streamUrl, programs:[evening, midnight]});
});

test('rejects invalid stream URLs, times without time zones, and overlaps', async t => {
  const responses = [
    {streamUrl:'javascript:alert(1)', programs:[]},
    {programs:[{...evening, start:'2027-01-01T23:00:00'}]},
    {programs:[evening, evening]}
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(responses.shift()));
  while (responses.length) await assert.rejects(loadPrograms());
});

test('now and next switch at airtime, with no invented entries for an empty schedule', () => {
  const pair = [evening, midnight];
  assert.deepEqual(nowNext(pair, Date.parse(evening.start)), {now:evening, next:midnight});
  assert.deepEqual(nowNext(pair, Date.parse(evening.end)), {now:midnight, next:null});
  assert.deepEqual(nowNext([]), {now:null, next:null});
});

test('uses Eastern dates and counts overnight shows on both days unless ending at midnight', () => {
  const overnight = {...evening, end:midnight.end};
  assert.deepEqual(onDay([evening, midnight], '2027-01-01'), [evening]);
  assert.deepEqual(onDay([evening, midnight], '2027-01-02'), [midnight]);
  assert.deepEqual(onDay([overnight], '2027-01-02'), [overnight]);
});

test('seven distinct Eastern dates across the spring and fall clock changes', () => {
  for (const date of ['2027-03-14', '2027-11-07']) {
    const week = guideDays(Date.parse(date+'T03:00:00Z'));
    assert.equal(week[1].key, date);
    assert.equal(new Set(week.map(d => d.key)).size, 7);
  }
});
