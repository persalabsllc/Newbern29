const zone = 'America/New_York';
const eastern = options => new Intl.DateTimeFormat('en-US', {timeZone: zone, ...options});
const calendar = eastern({year:'numeric', month:'2-digit', day:'2-digit'});
function dateKey(value = Date.now()) {
  const parts = Object.fromEntries(calendar.formatToParts(value).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const weekday = eastern({weekday:'short'});
const monthDay = eastern({month:'short', day:'numeric'});
const clock = eastern({hour:'numeric', minute:'2-digit'});

export async function loadPrograms() {
  const response = await fetch('/programs.json', {cache:'no-cache'});
  if (!response.ok) throw new Error('TV listings unavailable');
  const {streamUrl = '', programs} = await response.json();
  if (typeof streamUrl !== 'string' || (streamUrl && new URL(streamUrl).protocol !== 'https:')) {
    throw new Error('Use an HTTPS stream');
  }
  if (!Array.isArray(programs)) throw new Error('Missing TV listings');
  const zoned = text => typeof text === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(text);
  for (const item of programs) {
    if (!item?.title?.trim() || !zoned(item.start) || !zoned(item.end) ||
        !(Date.parse(item.start) < Date.parse(item.end))) throw new Error('Invalid TV listing');
  }
  programs.sort((a,b) => Date.parse(a.start) - Date.parse(b.start));
  if (programs.some((p,i) => i && Date.parse(p.start) < Date.parse(programs[i-1].end))) {
    throw new Error('Overlapping TV listings');
  }
  return {streamUrl, programs};
}

export function nowNext(programs, time = Date.now()) {
  return {
    now: programs.find(p => Date.parse(p.start) <= time && time < Date.parse(p.end)) ?? null,
    next: programs.find(p => Date.parse(p.start) > time) ?? null
  };
}

// Step through calendar dates at UTC noon so DST never duplicates or skips a day.
export function guideDays(time = Date.now()) {
  const noon = Date.parse(dateKey(time) + 'T12:00:00Z');
  return Array.from({length:7}, (_,i) => {
    const date = noon + i * 86400000;
    return {key:dateKey(date), label:i ? weekday.format(date) : 'Today', date:monthDay.format(date)};
  });
}

export function onDay(programs, key) {
  // Include shows that continue past midnight, but exclude an exact midnight end.
  return programs.filter(p => dateKey(Date.parse(p.start)) <= key &&
    dateKey(Date.parse(p.end) - 1) >= key);
}

function node(tag, text = '', className = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function emptyState(day, failed) {
  const box = node('div', '', 'guide-empty');
  const link = node('a', 'How to watch');
  link.href = '/watch';
  box.append(
    node('h3', failed ? 'TV guide unavailable' : 'No listings for ' + day.date),
    node('p', failed ? 'Please try again in a few minutes.' : 'Check back here for confirmed programs and airtimes.'),
    link
  );
  return box;
}

function listing(item, day, {now, next}) {
  const row = node('article', '', 'guide-row');
  const start = Date.parse(item.start);
  const time = node('time', dateKey(start) < day.key ? 'Continues' : clock.format(start));
  time.dateTime = item.start;
  time.title = clock.format(start) + ' – ' + clock.format(Date.parse(item.end)) + ' ET';
  const info = node('div');
  if (item === now || item === next) info.append(node('span', item === now ? 'Now on air' : 'Up next', 'guide-badge'));
  info.append(node('h3', item.title));
  if (item.description) info.append(node('p', item.description));
  row.append(time, info);
  return row;
}

export function renderGuide(container, data) {
  const programs = data?.programs ?? [];
  const buttons = node('div', '', 'guide-days');
  const list = node('div', '', 'guide-list');
  buttons.setAttribute('role', 'group');
  buttons.setAttribute('aria-label', 'TV guide dates');
  list.setAttribute('aria-live', 'polite');
  container.replaceChildren(buttons, list);
  let days = [], selected, status;

  function show(day) {
    selected = day;
    Array.from(buttons.children).forEach((b,i) => b.setAttribute('aria-pressed', String(day === days[i])));
    const items = onDay(programs, day.key);
    list.replaceChildren(...(items.length ? items.map(p => listing(p, day, status)) : [emptyState(day, !data)]));
  }

  function refresh() {
    const before = status;
    status = nowNext(programs);
    if (days[0]?.key !== dateKey()) {
      days = guideDays();
      buttons.replaceChildren(...days.map(day => {
        const b = node('button');
        b.type = 'button';
        b.append(node('strong', day.label), node('span', day.date));
        b.onclick = () => show(day);
        return b;
      }));
      show(days.find(d => d.key === selected?.key) || days[0]);
    } else if (status.now !== before.now || status.next !== before.next) {
      show(selected);
    }
  }

  refresh();
  const timer = setInterval(refresh, 15000);
  return () => clearInterval(timer);
}
