(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const format = options => new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', ...options});
  const clock = format({hour:'numeric', minute:'2-digit'});
  const month = format({month:'short', day:'numeric'});
  const weekday = format({weekday:'short', month:'short', day:'numeric'});
  const longDay = format({weekday:'long', month:'long', day:'numeric'});
  const eastern = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York'});
  const dateValue = iso => Date.parse(iso + 'T12:00:00Z');
  const validTime = value => Number.isFinite(value) && value > 0 && value < 8640000000000000;
  const when = ms => validTime(ms) ? month.format(ms) + ' · ' + clock.format(ms) : '';
  const rows = value => Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : [];
  const degree = value => Number.isFinite(value) ? Math.round(value) + '°' : '';
  let day = 'today', data = null, requested = new URLSearchParams(location.search).get('date');
  let loading = false, lastSuccess = 0, lastAttempt = 0, editionKey = '', selectedEdition = '', noticeTimeout;
  const feedback = $('#feedback');

  function el(tag, value, cls) {
    const element = document.createElement(tag);
    if (value != null) element.textContent = value;
    if (cls) element.className = cls;
    return element;
  }
  function icon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','icon');
    svg.setAttribute('aria-hidden','true');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href','#' + id);
    svg.append(use);
    return svg;
  }
  function safeURL(input, media = false) {
    if (!input || typeof input !== 'string') return '';
    try {
      const url = new URL(input, location.origin);
      if (url.username || url.password) return '';
      if (media) return url.origin === location.origin && url.pathname === '/api/media' ? url.href : '';
      if (url.origin === location.origin) {
        if (/^\/(?:events|traffic|notices)\/[a-f0-9]{20}$|^\/news\/(?:city|county)-[1-9]\d{0,8}$/.test(url.pathname))return url.href;
        return ['/','/james-city','/weather','/community','/local','/today','/upload','/on-demand'].includes(url.pathname) ? url.href : '';
      }
      return url.protocol === 'https:' ? url.href : '';
    } catch { return ''; }
  }
  function link(title, url) {
    const href = safeURL(url);
    if (!href) return el('span',title);
    const a = el('a',title);
    a.href = href;
    if(a.origin!==location.origin){a.target='_blank';a.rel='noopener noreferrer'}
    a.append(icon(a.origin === location.origin ? 'arrow' : 'out'));
    return a;
  }
  function stationPage(item,section){
    if(section==='alerts')return '/weather#alerts';
    if(!/^[a-f0-9]{20}$/.test(item.id||''))return '';
    if(section==='traffic')return '/traffic/'+item.id;
    if(section==='events'&&item.source==='Visit New Bern')return '/events/'+item.id;
    if(section==='services'){
      const city=item.url?.match(/^https:\/\/www\.newbernnc\.gov\/news_detail_T\d+_R([1-9]\d{0,8})\.php$/i);
      if(city)return '/news/city-'+city[1];
    }
    return ['events','services'].includes(section)?'/notices/'+item.id:'';
  }
  function feedbackText(value, url) {
    clearTimeout(noticeTimeout);
    feedback.textContent = value;
    if (url) {
      const a = el('a',url);
      a.href = url;
      feedback.append(a);
    }
    feedback.hidden = false;
    noticeTimeout = setTimeout(() => { feedback.hidden = true; }, url ? 30000 : 5000);
  }

  function weatherSymbol(label) {
    if (/thunder|storm|hurricane|tornado/i.test(label)) return 'storm';
    if (/snow|freez|sleet|ice|wintry|flurr/i.test(label)) return 'snow';
    if (/rain|shower|drizzle/i.test(label)) return 'rain';
    if (/fog|haze|smoke|mist/i.test(label)) return 'fog';
    if (/partly|few clouds|mostly sunny|scattered/i.test(label)) return 'partial';
    if (/sunny|fair/i.test(label)) return 'sun';
    if (/cloud|overcast/i.test(label)) return 'cloud';
    return 'temperature';
  }
  function weatherPanel(date) {
    const wx = data.weather || {};
    const forecast = rows(wx.days).find(item => item.date === date) || {};
    const current = day === 'today' && Number.isFinite(wx.now?.temp) && validTime(wx.now.at) && data.asOf - wx.now.at < 7200000 ? wx.now : null;
    const summary = (current || forecast).summary || '';
    const temp = current ? current.temp : (forecast.high ?? forecast.low);
    const heading = current ? 'New Bern now' : forecast.high != null ? 'New Bern high' : forecast.low != null ? 'New Bern low' : 'New Bern';
    const weather = $('#weather'), text = el('div');
    text.append(el('b',heading), el('span',summary || (temp != null ? (current ? 'Current conditions' : 'Forecast') : 'Forecast unavailable')));
    if (current) text.append(el('small','Observed ' + clock.format(current.at) + ' ET'));
    else if (validTime(wx.updated) && temp != null) text.append(el('small','Issued ' + when(wx.updated)));
    weather.replaceChildren(icon(weatherSymbol(summary)));
    if (Number.isFinite(temp)) weather.append(el('strong',degree(temp) + 'F'));
    weather.append(text);
    const metrics = $('#metrics');
    metrics.replaceChildren();
    function add(name,value) {
      if (!value) return;
      const cell = el('div',name);
      cell.append(el('strong',value));
      metrics.append(cell);
    }
    if (current) add('High',degree(forecast.high));
    if (current || forecast.high != null) add('Low',degree(forecast.low));
    if (Number.isFinite(forecast.rain)) add('Precip.',forecast.rain + '%');
    add('Sunrise',forecast.sunrise && '≈' + forecast.sunrise);
    add('Sunset',forecast.sunset && '≈' + forecast.sunset);
    $('#forecast-source').href = '/weather#alerts';
  }

  function briefing() {
    const area = $('#edition'), options = data.edition ? [data.edition,...rows(data.edition.previous)] : [];
    const edition = options.find(x=>x.id===selectedEdition)||options[0];
    const key = edition ? JSON.stringify([edition.id,options]) : '';
    // A background refresh should never restart the same video or close its transcript.
    if (editionKey === key) return;
    editionKey = key;
    area.replaceChildren();
    area.hidden = !edition;
    if (!edition) return;
    const {title,summary,script,slot,publishedAt} = edition;
    const label = ({morning:'Morning',midday:'Midday',evening:'Evening'})[slot] || 'Daily';
    const body = el('div');
    body.append(el('p',label + ' briefing','eyebrow'),el('h2',title || 'New Bern 29 TV'));
    if (validTime(publishedAt)) body.append(el('small','Published ' + when(publishedAt) + ' ET'));
    if (summary) body.append(el('p',summary));
    const media = safeURL(edition.videoUrl,true);
    if (media) {
      const video = el('video');
      video.setAttribute('aria-label',title || label + ' briefing');
      video.controls = true;
      video.preload = 'metadata';
      video.playsInline = true;
      video.addEventListener('error',() => {
        video.hidden = true;
        body.append(el('p','The video is temporarily unavailable.'));
        const transcript = body.querySelector('details');
        if (transcript) transcript.open = true;
      },{once:true});
      video.src = media;
      area.append(video);
    }
    if (script && script !== summary) {
      if (!summary && !media) body.append(el('p',script));
      else {
        const details = el('details');
        details.append(el('summary',media ? 'Read transcript' : 'Read full briefing'),el('p',script));
        body.append(details);
      }
    }
    if(options.length>1){
      const label=el('label','Watch another edition','choose-edition');
      const select=el('select');
      for(const entry of options){
        const item=el('option',entry.title+' · '+clock.format(entry.publishedAt)+' ET');
        item.value=entry.id;
        item.selected=entry.id===edition.id;
        select.append(item);
      }
      select.addEventListener('change',()=>{
        selectedEdition=select.value;
        briefing();
        area.querySelector('select')?.focus({preventScroll:true});
      });
      label.append(select);
      body.append(label);
    }
    area.append(body);
  }

  function article(item, section) {
    const entry = el('article'), body = el('div'), byline = el('div',null,'byline');
    const href=stationPage(item,section);
    const heading = el('h3',item.title);
    if(href){
      const title=el('a',item.title);
      title.href=href;
      heading.replaceChildren(title)
    }
    if (section === 'events') {
      const time = el('time',validTime(item.at) ? clock.format(item.at) : 'See listing');
      if (validTime(item.at)) time.dateTime = new Date(item.at).toISOString();
      entry.append(time);
      if (item.category === 'meeting') body.append(el('span','Public meeting','label'));
    } else if (section === 'traffic') {
      const tag = ({planned:'Scheduled',crash:'Crash',closure:'Closure'})[item.category] || 'Traffic';
      body.append(el('span',tag,item.category === 'planned' ? 'label' : 'label alert'));
    } else if (section === 'alerts') heading.prepend(icon('alert'));
    body.append(heading);
    if (item.body) body.append(el('p',item.body));
    if (section === 'updates') {
      const imgURL = safeURL(item.imageUrl,true);
      if (imgURL) {
        const image = el('img');
        image.src = imgURL;
        image.alt = item.title || 'New Bern 29 update';
        image.loading = 'lazy';
        image.addEventListener('error',() => image.remove(),{once:true});
        const a = el('a');
        a.href = imgURL;
        a.append(image);
        body.append(a);
      }
    }
    if (section !== 'events' && validTime(item.at)) byline.append(el('span',(section==='traffic'?'Updated ':'')+when(item.at) + ' ET'));
    if (section === 'alerts' && validTime(item.expires)) byline.append(el('span','Expires ' + when(item.expires) + ' ET'));
    if (section === 'traffic' && validTime(item.end)) byline.append(el('span','Scheduled end ' + when(item.end) + ' ET'));
    if(href){
      if(item.source)byline.append(el('span',item.source));
      byline.append(link(({traffic:'Map & details',alerts:'Full alert',events:'Event details',services:'Read notice'})[section],href));
    }else if (item.source || safeURL(item.url)) byline.append(link(item.source || 'Details',item.url));
    if (byline.children.length) body.append(byline);
    entry.append(body);
    return entry;
  }
  function sectionList(section,date,empty) {
    const area = $('#' + section), holder = area.querySelector('.items');
    const list = rows(data[section]).filter(item => {
      if (section === 'traffic' && validTime(item.end) && item.end < data.asOf) return false;
      if (section === 'traffic' && item.category === 'planned' && item.date < date && validTime(item.end)) return eastern.format(item.end) >= date;
      return (item.date || data.today) === date;
    });
    if (section === 'events') list.sort((a,b) => (a.at || Infinity)-(b.at || Infinity));
    const expanded = area.dataset.date === date && area.dataset.expanded === 'yes';
    area.dataset.date = date;
    area.dataset.expanded = expanded ? 'yes' : 'no';
    holder.replaceChildren();
    if (section === 'updates') area.hidden = !list.length;
    if (!list.length && empty) holder.append(el('p',empty,'quiet'));
    const limit = section === 'events' ? 5 : 4;
    const render = entries => entries.forEach(item => holder.append(article(item,section)));
    render(expanded ? list : list.slice(0,limit));
    if (list.length > limit && !expanded) {
      const button = el('button','Show ' + (list.length-limit) + ' more','more');
      button.addEventListener('click',() => {
        button.remove();
        const oldLength = holder.children.length;
        render(list.slice(limit));
        area.dataset.expanded = 'yes';
        const next = holder.children[oldLength];
        next.tabIndex = -1;
        next.focus({preventScroll:true});
      });
      holder.append(button);
    }
  }
  function warnings() {
    // Keep current official alerts visible to readers planning tomorrow, too.
    const container = $('#warnings');
    const list = rows(data.alerts).filter(item => !validTime(item.expires) || item.expires > data.asOf);
    container.hidden = !list.length;
    container.replaceChildren(...list.map(item => article(item,'alerts')));
    const failed = rows(data.health).some(row => row.id === 'nws' && !row.ok);
    if (failed) {
      container.hidden = false;
      const message = el('article');
      message.append(el('h3','Weather alert feed unavailable'),link('Check alerts at the National Weather Service','https://www.weather.gov/mhx/'));
      container.append(message);
    }
  }
  function directory() {
    const sources = rows(data.sources);
    const holder = $('#resources .items');
    const open = Array.from(holder.querySelectorAll('details[open]'),item => item.dataset.group);
    const categories = {schools:'Schools & delays',free:'Free things to do',restaurants:'Local restaurants',pets:'Lost & found pets',gas:'Gas prices',meals:'Meals & food assistance',jobs:'Local jobs',power:'Power outages',traffic:'Roads & travel',weather:'Weather & alerts',government:'City & county',events:'Things to do'};
    holder.replaceChildren();
    for (const [key, title] of Object.entries(categories)) {
      const group = sources.filter(item => item.category === key && safeURL(item.url));
      if (!group.length) continue;
      const details = el('details');
      details.dataset.group = key;
      details.open = open.includes(key);
      details.append(el('summary',title));
      for (const item of group) {
        const row = el('p');
        const internal={weather:'/weather',events:'/community',newbern:'/local',traffic:'/today#traffic'};
        const local=Object.hasOwn(internal,item.id)?internal[item.id]:null;
        const title=local?({newbern:'Local updates',traffic:'Craven County traffic reports',weather:'New Bern weather and radar',events:'Community calendar'})[item.id]:item.title;
        row.append(link(title || item.source,local||item.url));
        if (!local && item.body) row.append(item.body);
        details.append(row);
      }
      holder.append(details);
    }
    $('#resources').hidden = !holder.childElementCount;
    const health = rows(data.health);
    $('#health').hidden = !health.length;
    $('#health ul').replaceChildren(...health.map(item => {
      const row = el('li');
      row.append(link(item.label,item.url),el('span',item.ok ? when(item.at) || 'Available' : 'Unavailable',item.ok ? '' : 'alert'));
      return row;
    }));
  }

  function render() {
    const date = data[day];
    for (const key of ['today','tomorrow']) {
      const button = $('#' + key);
      button.setAttribute('aria-pressed',String(day === key));
      button.querySelector('span').textContent = weekday.format(dateValue(data[key]));
      button.disabled = false;
    }
    $('#share').disabled = false;
    const failed = id => data.offline || rows(data.health).some(source => source.id === id && !source.ok);
    const roads = failed('roads') ? 'Road reports are unavailable. Check DriveNC for the latest conditions.' :
      day === 'tomorrow' ? 'No planned road work listed for tomorrow. Check DriveNC before leaving.' :
      'No current road reports listed. Check DriveNC before leaving.';
    weatherPanel(date);
    warnings();
    briefing();
    sectionList('updates',date);
    sectionList('traffic',date,roads);
    if(failed('roads'))$('#traffic .items').append(link('Official DriveNC map','https://drivenc.gov/'));
    sectionList('services',date,data.offline ? 'Check Local Updates for city and county announcements.' : 'No notices listed for this date. See Local Updates for city and county announcements.');
    sectionList('events',date,failed('visit') ? 'Event listings are incomplete. Check the community calendar.' : 'No events listed for this date. Check the calendar for other days.');
    directory();
  }
  function select(key) {
    if (!data || day === key) return;
    day = key;
    const path = new URL(location.href);
    path.searchParams.set('date',data[key]);
    history.replaceState(null,'',path);
    render();
    $('#day-announcement').textContent = 'Showing ' + longDay.format(dateValue(data[key])) + '.';
  }
  function fallback() {
    const today = eastern.format(Date.now());
    data = {offline:true,today,tomorrow:eastern.format(dateValue(today) + 86400000)};
    render();
    $('#traffic .items').replaceChildren(el('p','Road reports are unavailable. Check DriveNC for the latest conditions.','quiet'));
    $('#services .items').replaceChildren(el('p','Check Local Updates for city and county announcements.','quiet'));
    $('#events .items').replaceChildren(el('p','Visit the calendar for upcoming events.','quiet'));
    $('#stamp').textContent = 'Updates unavailable';
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    lastAttempt = Date.now();
    $('#refresh').disabled = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),24000);
    try {
      const response = await fetch('/api/today',{cache:'no-store',signal:controller.signal});
      if (!response.ok) throw new Error('No guide');
      const next = await response.json();
      if (!validTime(next.asOf) || ![next.today,next.tomorrow].every(date => /^\d{4}-\d{2}-\d{2}$/.test(date) && validTime(dateValue(date)))) throw new Error('No guide');
      if (requested) {
        day = requested === next.tomorrow ? 'tomorrow' : 'today';
        if (![next.today,next.tomorrow].includes(requested)) feedbackText('That date is unavailable. Showing today’s guide.');
        requested = '';
      } else if (data && next.today !== data.today) {
        day = 'today';
        history.replaceState(null,'',location.pathname);
      }
      data = next;
      render();
      lastSuccess = Date.now();
      $('#stamp').textContent = 'Updated ' + clock.format(data.asOf) + ' ET';
      $('#problem').hidden = true;
    } catch {
      const usable = lastSuccess && Date.now() - lastSuccess < 15 * 60000;
      if (!usable) fallback();
      $('#problem').textContent = usable ? 'Refresh failed. Showing the last update from ' + when(data.asOf) + ' ET.' :
        'We couldn’t load the daily guide. Use the links below or try refreshing.';
      $('#problem').hidden = false;
    } finally {
      clearTimeout(timer);
      $('#refresh').disabled = false;
      loading = false;
    }
  }
  async function share() {
    const url = new URL('/today',location.origin);
    url.searchParams.set('date',data[day]);
    const title = 'New Bern 29 TV • ' + longDay.format(dateValue(data[day]));
    if (navigator.share) {
      try { await navigator.share({title,url:url.href}); return; }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url.href);
      feedbackText('Link copied.');
    } catch { feedbackText('Copy this link to share the guide. ',url.href); }
  }
  $('#today').addEventListener('click',() => select('today'));
  $('#tomorrow').addEventListener('click',() => select('tomorrow'));
  $('#refresh').addEventListener('click',refresh);
  $('#share').addEventListener('click',share);
  function autoRefresh() {
    if (document.visibilityState === 'visible' && Date.now() - lastAttempt >= 300000) refresh();
  }
  document.addEventListener('visibilitychange',autoRefresh);
  window.addEventListener('online',refresh);
  setInterval(autoRefresh,30000);
  refresh();
})();
