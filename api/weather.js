// Downtown New Bern, NC. Recheck this grid at api.weather.gov/points/35.1085,-77.0441.
const forecastURL = 'https://api.weather.gov/gridpoints/MHX/45,74/forecast';
const source = 'National Weather Service';
const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' });

async function read(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'New Bern 29 TV (https://newbern29.com)' },
    signal: AbortSignal.timeout(4000)
  });
  if (!response.ok) throw new Error(`NWS returned ${response.status}`);
  return url.endsWith('.xml') ? response.text() : response.json();
}

function fresh(time, maxHours) {
  const age = Date.now() - Date.parse(time);
  return age >= -300000 && age <= maxHours * 3600000;
}

function rounded(value) {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? Math.round(number) : null;
}

function icon(condition, night) {
  if (!condition) return null;
  if (/thunder|storm|tornado|hurricane/i.test(condition)) return 'storm';
  if (/snow|sleet|freezing|ice|flurr|wintry/i.test(condition)) return 'snow';
  if (/rain|shower|drizzle/i.test(condition)) return 'rain';
  if (/fog|mist|haze|smoke/i.test(condition)) return 'fog';
  if (/partly|few clouds|scattered|mostly (sunny|clear)/i.test(condition)) return night ? 'partly-night' : 'partly';
  if (/sunny|clear|fair/i.test(condition)) return night ? 'moon' : 'sun';
  return 'cloud';
}

async function observation(backup) {
  let time, temp, condition, night, wind, humidity;
  if (backup) {
    const xml = await read('https://forecast.weather.gov/xml/current_obs/KEWN.xml');
    const field = key => xml.match(new RegExp(`<${key}>([^<]*)</${key}>`))?.[1] || '';
    if (field('station_id') !== 'KEWN') return null;
    time = field('observation_time_rfc822');
    temp = rounded(field('temp_f'));
    wind = rounded(field('wind_mph'));
    humidity = rounded(field('relative_humidity'));
    condition = field('weather');
    night = field('icon_url_name').startsWith('n');
  } else {
    const { properties: p } = await read('https://api.weather.gov/stations/KEWN/observations/latest');
    time = p.timestamp;
    const celsius = p.temperature?.value;
    if (!Number.isFinite(celsius)) return null;
    temp = Math.round(celsius * 1.8 + 32);
    const speed = p.windSpeed?.value;
    wind = Number.isFinite(speed) ? Math.round(speed * 0.621371) : null;
    humidity = rounded(p.relativeHumidity?.value);
    condition = p.textDescription;
    night = p.icon?.includes('/night/');
  }
  if (temp === null || !fresh(time, 2)) return null;
  if (!condition || /^(null|unknown|n\/a)$/i.test(condition)) condition = '';
  return { temp, condition, icon: icon(condition, night), wind, humidity, time: new Date(time).toISOString(), source };
}

async function forecast(backup) {
  let periods;
  if (backup) {
    const { time, data, creationDate } = await read(
      'https://forecast.weather.gov/MapClick.php?lat=35.1085&lon=-77.0441&FcstType=json'
    );
    if (!fresh(creationDate, 24)) return null;
    periods = time.startValidTime.map((startTime, i) => ({
      startTime, isDaytime: time.tempLabel[i] === 'High',
      temperature: data.temperature[i], shortForecast: data.weather[i],
      probabilityOfPrecipitation: { value: data.pop?.[i] }
    }));
  } else {
    const { properties: p } = await read(forecastURL);
    if (!fresh(p.updateTime, 24) || p.units !== 'us') return null;
    periods = p.periods;
  }

  const today = localDay.format();
  const days = new Map();
  for (const period of periods) {
    // NWS timestamps already include the Eastern offset. Pair each day with its following night.
    const date = period.startTime.slice(0, 10);
    const temp = rounded(period.temperature);
    if (date < today || temp === null || !period.shortForecast) continue;
    const day = days.get(date) || { date, high: null, low: null };
    day[period.isDaytime ? 'high' : 'low'] = temp;
    if (period.isDaytime || !day.condition) {
      day.condition = period.shortForecast;
      day.icon = icon(day.condition, !period.isDaytime);
      day.rain = rounded(period.probabilityOfPrecipitation?.value);
    }
    days.set(date, day);
  }
  return days.size ? [...days.values()].slice(0, 5) : null;
}

// Keep observations and forecasts independent so either can survive an upstream outage.
async function withBackup(load) {
  return await load(false).catch(() => null) ?? load(true).catch(() => null);
}

export default async function handler(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }
  const [current, days] = await Promise.all([withBackup(observation), withBackup(forecast)]);
  const available = current || days;
  const ttl = current && days ? 300 : 60;
  res.setHeader('Cache-Control', `public, max-age=30, s-maxage=${ttl}, stale-while-revalidate=60`);
  return res.status(available ? 200 : 503).json({ current, days: days || [], source: available ? source : null });
}
