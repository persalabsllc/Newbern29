const one = selector => document.querySelector(selector);
if (one('#radar')) import('./local-weather.js').catch(()=>{
  const note=document.createElement('p');
  note.textContent='Radar and local alerts could not load. Check the National Weather Service for updates.';
  one('#radar').append(note);
});
const timeZone = 'America/New_York';
const dayFormat = new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone});
const timeFormat = new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZone,timeZoneName:'short'});
const isoDay = new Intl.DateTimeFormat('en-CA',{timeZone});
const degree = value => Number.isFinite(value) ? Math.round(value) + '°' : '';

function weatherIcon(key) {
  const sun = '<circle cx="24" cy="24" r="10" fill="#ffbd2f"/><path d="M24 3v5m0 32v5M3 24h5m32 0h5M9 9l4 4m22 22 4 4M9 39l4-4m22-22 4-4" stroke="#ffaf18" stroke-width="3.6" stroke-linecap="round"/>';
  const moon = '<path d="M29 5a19 19 0 1 0 14 25A17 17 0 0 1 29 5" fill="#f7c952"/>';
  const cloud = '<path d="M13 38a10 10 0 0 1-1-20 13.5 13.5 0 0 1 26 3 8.6 8.6 0 0 1-1 17Z" fill="#bad7f2"/><path d="M14 23a9 9 0 0 0-9.4 10.6A10 10 0 0 1 12 18a13.5 13.5 0 0 1 26 3c-6-9-19-7-24 2" fill="#e4f2ff"/>';
  const icons = {
    sun, moon, cloud,
    partly:'<g transform="translate(0 -2) scale(.72)">' + sun + '</g><g transform="translate(5 9) scale(.9)">' + cloud + '</g>',
    'partly-night':'<g transform="scale(.8)">' + moon + '</g><g transform="translate(6 10) scale(.87)">' + cloud + '</g>',
    storm:'<g transform="translate(0 -7)">' + cloud + '</g><path d="M26 21L14 36h9l-3 11 14-17h-9z" fill="#ffb20e"/>',
    rain:'<g transform="translate(0 -7)">' + cloud + '</g><path d="M14 36l-3 7m14-7-3 7m14-7-3 7" stroke="#3c9fec" stroke-width="3" stroke-linecap="round"/>',
    snow:'<g transform="translate(0 -7)">' + cloud + '</g><g fill="#5ca4e7"><circle cx="12" cy="38" r="2.5"/><circle cx="24" cy="42" r="2.5"/><circle cx="36" cy="38" r="2.5"/></g>',
    fog:'<path stroke="#8eb5d5" stroke-width="4" stroke-linecap="round" d="M6 12h26M12 20h30M6 28h22m-14 8h24"/>',
    temperature:'<path d="M19 27V10a5 5 0 0 1 10 0v17a9 9 0 1 1-10 0Z" fill="none" stroke="#669ece" stroke-width="3"/><path d="M24 17v18" stroke="#ec4052" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="35" r="5" fill="#ec4052"/>'
  };
  return '<svg class="wx" viewBox="0 0 48 48" aria-hidden="true">' + (icons[key] || icons.temperature) + '</svg>';
}
const part = (tag,text) => Object.assign(document.createElement(tag),{textContent:text});
function render({current,days}) {
  const location = one('#weather-place');
  const temp = one('#temp');
  const box = one('#observation');
  const today = isoDay.format();
  const forecast = one('#forecast');
  const valid = current && Number.isFinite(current.temp) && Date.now() - Date.parse(current.time) < 7500000;
  temp.classList.toggle('loaded',Boolean(valid));
  temp.textContent = valid ? degree(current.temp) + 'F' : 'New Bern';
  location.textContent = valid ? 'New Bern, NC' : 'Local weather';
  one('#icon-now').innerHTML = valid ? weatherIcon(current.icon) : '<svg class="icon"><use href="#pin"/></svg>';
  one('.weather-link').setAttribute('aria-label','New Bern weather' + (valid ? ', ' + temp.textContent : ''));
  if (!box) return;
  one('#as-of').textContent = valid ? 'New Bern • Observed at ' + timeFormat.format(new Date(current.time)) : 'New Bern, North Carolina';

  if (valid) {
    const reading = part('div','');
    reading.className = 'reading';
    reading.innerHTML = weatherIcon(current.icon);
    reading.append(part('strong',degree(current.temp) + 'F'));
    box.replaceChildren(reading,part('b',current.condition || 'New Bern, NC'));
    const details = [];
    if (current.wind != null) details.push('Wind ' + current.wind + ' mph');
    if (current.humidity != null) details.push('Humidity ' + current.humidity + '%');
    if (details.length) box.append(part('small',details.join(' • ')));
  } else {
    box.replaceChildren(part('p','Current conditions unavailable'));
  }
  forecast.replaceChildren();
  for (const day of days || []) {
    if (day.date < today) continue;
    const name = day.date === today ? (day.high === null ? 'Tonight' : 'Today') : dayFormat.format(new Date(day.date+'T12:00:00Z'));
    const cell = part('div','');
    cell.className = 'day';
    const temps = part('strong',degree(day.high));
    if (day.low != null) temps.append(part('span',degree(day.low)));
    temps.setAttribute('aria-label',[(day.high != null ? 'High '+degree(day.high) : ''),(day.low != null ? 'Low '+degree(day.low) : '')].join(' '));
    cell.append(part('b',name));
    cell.insertAdjacentHTML('beforeend',weatherIcon(day.icon));
    cell.append(temps,part('small',day.condition));
    forecast.append(cell);
  }
  if (!forecast.children.length) {
    const fallback = part('p','Forecast temporarily unavailable. ');
    const link = document.createElement('a');
    link.href=one('#radar')?'#hourly':'/weather';
    link.textContent=one('#radar')?'Check the hourly outlook':'Open local weather';
    fallback.append(link);
    forecast.append(fallback);
  }
}

let last = 0;
export async function refreshWeather() {
  if (Date.now() - last < 60000) return;
  last = Date.now();
  try {
    const response = await fetch('/api/weather',{signal:AbortSignal.timeout(11000)});
    render(await response.json());
  } catch {
    render({});
  }
}
