import test from 'node:test';
import assert from 'node:assert/strict';
import handler, {upcoming} from '../api/events.js';

const now = Date.parse('2026-12-31T18:00:00Z');
const event = {
  '@type':'Event', name:'New Year’s Eve Block Party', location:{name:'Downtown New Bern'},
  startDate:'2026-12-31T22:30:00.000Z', endDate:'2027-01-01T05:00:00.000Z',
  url:'https://visitnewbern.com/event-calendar/e/new-years-eve-block-party-6ad381de07cb5daf7db801ff/'
};

function calendar(...rows) {
  const mainEntity = {'@type':'ItemList',itemListElement:rows.map(row=>({item:{...event,...row}}))};
  return '<script type="application/ld+json">{"@type":"WebSite"}</script>' +
    '<script type="application/ld+json" id="events">' + JSON.stringify({mainEntity}) + '</script>';
}

test('listings are unique and chronological with local EST and EDT dates', () => {
  const data = upcoming(calendar(
    {startDate:'2027-07-02T00:00:00Z',endDate:undefined}, {}, {}, {startDate:'2027-01-01T00:00:00Z'}
  ), now);
  assert.deepEqual(data.map(e=>[e.date,e.time]), [
    ['2026-12-31','5:30 PM'], ['2026-12-31','7:00 PM'], ['2027-07-01','8:00 PM']
  ]);
  assert.equal(data[0].end,event.endDate);
  assert.equal(data[2].end,null);
});

test('ignore past, canceled, private and untrusted listings, and omit publisher copy', () => {
  const rows = [
    {url:'https://visitnewbern.com.example.org/event-calendar/e/other'},
    {eventStatus:'https://schema.org/EventCancelled'}, {location:{name:'Private residence'}},
    {startDate:'2026-12-31T17:00:00Z'}, {startDate:'unknown'}, {startDate:'2027-01-01T19:00'},
    {name:'<b>Music &amp; art</b>',description:'ignored',location:{address:{addressLocality:'New Bern'}}}
  ];
  const events = upcoming(calendar(...rows),now);
  assert.equal(events.length,1);
  assert.equal(events[0].venue,'New Bern');
  assert.equal(events[0].title,'Music & art');
  assert.equal('description' in events[0],false);
});

test('feed failure returns no data with link to source', async t => {
  t.mock.method(globalThis,'fetch',async()=>new Response('<html>unavailable</html>'));
  const response = {
    setHeader(key,value) { this[key]=value; },
    status(code) { this.code=code; return this; },
    json(data) { this.data=data; }
  };
  await handler({method:'GET'},response);
  assert.equal(response.code,503);
  assert.equal(response['Cache-Control'],'no-store');
  assert.deepEqual(response.data.events,[]);
  assert.equal(response.data.url,'https://visitnewbern.com/event-calendar/');
});
