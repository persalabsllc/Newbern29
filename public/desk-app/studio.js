// The office owns sign-in and notification routing. All studio data stays in this session.
export function createStudio({$,el,api,note,go,show,date,age,link,active,getData,visible}) {
  const editor=$('editor'), review=$('review'), form=$('composeForm'), publish=$('publishForm');
  const keys=['morning','midday','evening','web','facebook'];
  const editable=['queued','rendering','scheduled','ready'];
  const processing=['queued','rendering','scheduled','publishing'];
  const needsReview=['held','failed','check'];
  const names={video:'Narrated video',graphic:'Graphic',text:'Text'};
  const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'long',month:'long',day:'numeric'});
  let studio=null, sequence=0, reading=false, saving=false, dirty=false, edited=false, reviewId='';
  let shown=6, slotVersion='', jobVersion='', reviewVersion='';
  const page=()=>getData()?.facebook;
  const pick=id=>studio?.jobs.find(job=>job.id===id);
  const channels=job=>[job.web?'Today & Tomorrow':'',job.facebook?'Facebook':''].filter(Boolean).join(' + ');
  const expiry=job=>job.slot?(job.asOf||job.created)+30*60000:job.created+7*86400000;
  const expired=job=>Date.now()>=expiry(job);
  function button(text,run,cls='') {
    const btn=el('button',cls,text);
    btn.type='button';
    btn.onclick=run;
    return btn;
  }
  function message(id,txt='') {
    $(id).textContent=txt;
    show(id,!!txt);
  }
  function mediaURL(url) {
    if(!url) return '';
    try {
      const u=new URL(url,location.origin);
      return u.origin===location.origin&&u.pathname==='/api/media'&&!u.username&&!u.password?u.href:'';
    } catch { return ''; }
  }
  function clock(value) {
    const [hour,minute]=value.split(':');
    return (+hour%12||12)+':'+minute+' '+(+hour<12?'AM':'PM');
  }
  function checked() {
    return Object.fromEntries(keys.map(key=>[key,!!$('schedule').elements[key]?.checked]));
  }
  function changed() {
    if(!studio) return;
    const draft=checked();
    dirty=keys.some(key=>!!studio.settings[key]!==draft[key]);
    $('saveSchedule').disabled=!dirty||saving;
    show('undoSchedule',dirty);
    const count=keys.slice(0,3).filter(key=>draft[key]).length;
    const pieces=[];
    if(dirty) pieces.push('Unsaved changes.');
    if(!count) pieces.push('Automatic editions are off.');
    else if(!draft.web&&!draft.facebook) pieces.push('No delivery destination selected.');
    else pieces.push(count+' automatic edition'+(count===1?'':'s')+' · '+channels(draft));
    if(draft.facebook&&!page()?.enabled) pieces.push('Facebook is paused or disconnected. See Alerts & Page.');
    $('scheduleNote').textContent=pieces.join(' ');
    $('scheduleNote').classList.toggle('attention',dirty||draft.facebook&&!page()?.enabled);
    for(const input of $('slots').querySelectorAll('input')) {
      input.nextElementSibling.textContent=input.checked?'On':'Off';
    }
  }
  function restore() {
    if(!studio)return;
    for(const key of keys) {
      const input=$('schedule').elements[key];
      if(input) input.checked=!!studio.settings[key];
    }
    changed();
  }
  function schedule() {
    const version=JSON.stringify(studio.slots);
    if(version!==slotVersion) {
      slotVersion=version;
      $('slots').replaceChildren(...studio.slots.map(slot=>{
        const box=el('div','slot '+slot.id), top=el('div','line'), label=el('label','switch');
        const input=el('input');
        input.type='checkbox'; input.name=slot.id;
        input.setAttribute('aria-label','Automate '+slot.title);
        label.append(input,el('span'));
        top.append(el('time','',clock(slot.time)),label);
        const preview=button('Private preview',()=>runPreview(slot));
        preview.setAttribute('aria-label','Private preview of '+slot.title);
        box.append(top,el('h3','',slot.title),preview);
        return box;
      }));
    }
    $('scheduling').disabled=saving;
    // A refresh may have arrived while an editor was choosing a schedule.
    if(!dirty)restore();else changed();
  }
  function weather() {
    const day=studio.today, wx=studio.weather||{};
    $('studioWhen').textContent=(day?eastern.format(new Date(day+'T12:00:00Z'))+' · ':'')+'Eastern time';
    const sky=$('sky');
    sky.replaceChildren();
    const now=wx.now;
    const temp=n=>Number.isFinite(n)?Math.round(n)+'°':'';
    const cell=(label,value,detail)=>{
      const box=el('div');
      box.append(el('span','',label),el('b','',value),el('small','',detail));
      sky.append(box);
    };
    cell('New Bern now',temp(now?.temp)?temp(now.temp)+'F':'Unavailable',
      [now?.summary,now?.at?age(now.at):''].filter(Boolean).join(' · '));
    for(const d of wx.days||[]) {
      const temps=[temp(d.high),temp(d.low)].filter(Boolean).join(' / ');
      const desc=[d.summary,Number.isFinite(d.rain)?d.rain+'% precip.':''].filter(Boolean).join(' · ');
      cell(d.date===day?'Today':'Tomorrow',temps||'Unavailable',desc);
    }
    const holder=$('inputHealth').querySelector('div');
    holder.replaceChildren(...(studio.health||[]).map(feed=>{
      const row=el('div','line fine');
      row.append(el('span','',feed.label),el('span',feed.ok?'':'attention',feed.ok?age(feed.at):'Unavailable'));
      return row;
    }));
    show('inputHealth',!!holder.children.length);
  }
  function overview() {
    const data=getData();
    if(!data) return;
    const done=new Set(data.done);
    const leads=data.items.filter(x=>!done.has(x.id)).sort((a,b)=>
      Number(active(b))-Number(active(a))||Math.max(b.changed||0,b.found||0)-Math.max(a.changed||0,a.found||0)
    ).slice(0,3);
    const holder=$('headlines');
    holder.replaceChildren(...leads.map(x=>{
      const row=el('article');
      const meta=el('div','meta');
      meta.append(el('span','tag '+(active(x)?'breaking':''),active(x)?'Priority':'Lead'),el('span','',x.label));
      const actions=el('div','row');
      actions.append(link('Source',x.url),draftButton(x));
      row.append(meta,el('h3','',x.title),actions);
      return row;
    }));
    if(!leads.length) holder.append(el('p','fine','No open leads on the wire.'));
    changed();
    if(review.open) destinations();
  }
  function draftButton(item) {
    const btn=button('Draft',()=>openEditor(null,item));
    btn.setAttribute('aria-label','Start draft from '+item.label);
    return btn;
  }

  function itemCard(job) {
    const card=el('article','job'), meta=el('div','meta');
    const state=job.rehearsal?'rehearsal':job.status==='ready'&&expired(job)?'expired':job.status;
    meta.append(el('span','tag '+state,state),el('span','',names[job.kind]||'Briefing'),el('time','',date(job.created)));
    card.append(meta,el('h3','',job.title));
    const label=job.rehearsal?'Private rehearsal only':job.auto?'Automatic':job.slot?'Slot preview':'Manual';
    const destination=channels(job);
    const info=[label,job.due&&processing.includes(job.status)?'Due '+date(job.due):'',destination||'Private'].filter(Boolean);
    card.append(el('p','fine',info.join(' · ')));
    if(job.webAt||job.fbAt) card.append(el('p','fine',[
      job.webAt?'Website '+date(job.webAt):'',job.fbAt?'Facebook '+date(job.fbAt):''
    ].filter(Boolean).join(' · ')));
    if(job.note)card.append(el('p','fine attention',job.note));
    if(job.status==='check')card.append(el('p','fine attention','Check the Page before taking any further action. Delivery is uncertain.'));
    const actions=el('div','row');
    if(job.script||job.mediaUrl) actions.append(button(state==='ready'?'Review & publish':'Preview',()=>openReview(job.id),state==='ready'?'primary':''));
    if(job.script&&!job.rehearsal)actions.append(button('Edit a copy',()=>openEditor(job)));
    if(editable.includes(job.status))actions.append(button('Cancel',()=>cancel(job),'right cancel'));
    if(job.webAt)actions.append(link('Open guide',location.origin+'/today'));
    if(actions.children.length)card.append(actions);
    return card;
  }
  function queue() {
    if(!studio)return;
    const all=[...studio.jobs].sort((a,b)=>b.created-a.created);
    const mode=$('jobFilter').value;
    const list=all.filter(job=>mode==='all'||mode===job.status||mode==='review'&&needsReview.includes(job.status)||mode==='open'&&processing.includes(job.status));
    const version=JSON.stringify([mode,shown,list,list.filter(job=>job.status==='ready'&&expired(job)).length]);
    if(jobVersion!==version) {
      jobVersion=version;
      const holder=$('jobs');
      holder.replaceChildren(...list.slice(0,shown).map(itemCard));
      if(!list.length)holder.append(el('p','empty',all.length?'No items match this filter.':'Run a private preview or create your first draft.'));
      const reviewCount=all.filter(job=>needsReview.includes(job.status)).length;
      $('queueCount').textContent=list.length+' item'+(list.length===1?'':'s')+(reviewCount?' · '+reviewCount+' to review':'');
      show('moreJobs',shown<list.length);
    }
    if(review.open) reviewItem();
  }
  function paint(result) {
    if(!result?.settings||!Array.isArray(result.jobs)||!Array.isArray(result.slots))throw Error('Studio data is unavailable.');
    studio=result;
    schedule();weather();queue();
    message('studioIssue');
    $('compose').disabled=false;
  }
  async function refresh() {
    if(!visible()||reading||saving)return;
    const ticket=++sequence;
    reading=true;
    $('refreshStudio').disabled=true;
    try {
      const next=await api('studio',{op:'read'});
      if(ticket===sequence&&getData())paint(next);
    } catch(error) {
      if(ticket===sequence&&!error.locked)message('studioIssue',error.message+(studio?' Showing your last refresh.':' Try refreshing the queue.'));
    } finally {
      if(sequence===ticket){reading=false;$('refreshStudio').disabled=false;}
    }
  }
  async function change(payload,success,after) {
    if(saving||!getData())return;
    const ticket=++sequence;
    saving=true;reading=false;
    lockButtons(true);
    const target=editor.open?'editorError':review.open?'reviewError':'studioIssue';
    message(target);
    try {
      const next=await api('studio',payload);
      if(ticket!==sequence||!getData())return;
      if(payload.op==='settings')dirty=false;
      if(['create','preview'].includes(payload.op))$('jobFilter').value='all';
      paint(next);
      after?.();
      note(success);
    } catch(error) {
      if(ticket===sequence&&!error.locked) {
        const msg=error.message||'Unable to confirm the change. Refresh the queue before retrying.';
        message(target,msg);
        if(!editor.open&&!review.open)note(msg);
      }
    } finally {
      if(ticket===sequence){saving=false;lockButtons(false);changed();if(review.open)destinations();}
    }
  }
  function lockButtons(locked) {
    for(const id of ['scheduling','compose','saveDraft','clearDraft','sendDraft','refreshStudio']) $(id).disabled=locked;
    for(const input of document.querySelectorAll('#jobs button, #editor input, #editor select, #editor textarea, #studio dialog .close'))input.disabled=locked;
  }
  function runPreview(slot) {
    change({op:'preview',slot:slot.id},'Private preview requested. Check the queue for its status.',focusQueue);
  }
  function cancel(job) {
    if(!confirm('Cancel “'+job.title+'”? This stops this item only.'))return;
    change({op:'cancel',id:job.id},'Cancellation recorded.');
  }
  function focusQueue() {
    if(visible())$('queueCount').scrollIntoView({block:'center'});
  }
  function resetEditor() {
    form.reset();edited=false;
    $('mapFields').open=false;
    message('wireWarning');message('editorError');adjustFormat();
  }
  function openEditor(job=null,lead=null) {
    if(saving||!getData())return;
    if((job||lead)&&edited&&!confirm('Replace the unsaved draft in your editor?'))return;
    if(!visible())go('studio');
    if(job||lead) {
      resetEditor();
      if(job){
        $('kind').value=job.kind;
        $('draftTitle').value=job.title;
        $('draftScript').value=job.script||'';
        $('draftSource').value=job.source||'';
        if(Number.isFinite(job.lat)&&Number.isFinite(job.lon)) {
          $('draftLat').value=job.lat;$('draftLon').value=job.lon;$('mapFields').open=true;
        }
        message('wireWarning','Editing a copy. The original stays unchanged. Recheck the facts and dates before publishing.');
      } else {
        const privateTip=lead.source==='inbox';
        $('kind').value='text';
        $('draftTitle').value=privateTip?'':String(lead.title||'').slice(0,100);
        message('wireWarning',privateTip?'Private submission. Verify facts and rebroadcast permission. No submission details were copied.':'Private wire lead. Check the headline against the original source and remove personal details. The story and source fields are blank for your reporting.');
      }
      edited=true;
    }
    adjustFormat();
    editor.showModal();
    $('draftTitle').focus();
  }
  function adjustFormat() {
    const kind=$('kind').value, graphic=kind==='graphic', max=graphic?180:2200;
    $('draftLabel').textContent=graphic?'Graphic text':kind==='text'?'Update':'Narration';
    const script=$('draftScript');
    script.maxLength=max;
    $('charCount').textContent=script.value.length+' / '+max+(kind==='video'?' · 400 words max':'');
    $('charCount').classList.toggle('attention',script.value.length>max);
    show('mapFields',kind!=='text');
  }
  function submitEditor(e) {
    e.preventDefault();
    const kind=$('kind').value, title=$('draftTitle').value.trim(), script=$('draftScript').value.trim(), source=$('draftSource').value.trim();
    const fail=txt=>message('editorError',txt);
    if(!title||!script)return fail('Add a headline and story text.');
    if(title.length>100||script.length>$('draftScript').maxLength||source.length>64)return fail('Shorten the copy to the field limits before creating this draft.');
    const payload={op:'create',kind,title,script};
    if(kind==='video'&&script.split(/\s+/).length>400)return fail('Shorten the narration to 400 words or fewer.');
    if(source)payload.source=source;
    const lat=$('draftLat').value,lon=$('draftLon').value;
    if(kind!=='text'&&(lat||lon)){
      if(!lat||!lon||Math.abs(+lat)>90||Math.abs(+lon)>180)return fail('Enter both latitude and longitude or clear both coordinates.');
      Object.assign(payload,{lat:+lat,lon:+lon});
    }
    change(payload,'Private draft submitted. Review it before publishing.',()=>{editor.close();resetEditor();focusQueue();});
  }
  function openReview(id) {
    if(saving||!pick(id))return;
    reviewId=id;reviewVersion='';
    publish.reset();message('reviewError');
    review.showModal();reviewItem();
  }
  function reviewItem() {
    const job=pick(reviewId);
    if(!job){review.close();return;}
    const version=JSON.stringify([job.title,job.script,job.mediaUrl,job.kind,job.source,job.audio]);
    if(reviewVersion!==version) {
      reviewVersion=version;
      const holder=$('reviewCopy');
      holder.replaceChildren(el('h3','',job.title));
      const src=mediaURL(job.mediaUrl);
      if(src){
        const video=job.kind==='video',media=el(video?'video':'img');
        if(video){
          media.controls=true;media.playsInline=true;media.preload='metadata';
          media.setAttribute('aria-label',job.title);
        } else media.alt=job.title;
        media.onerror=()=>{if(media.isConnected)media.replaceWith(el('p','attention','Preview unavailable. Refresh the queue before publishing.'));};
        media.src=src;
        const open=el('a','','Open media ↗');
        open.href=src;open.target='_blank';open.rel='noopener noreferrer';
        holder.append(media,open);
      }
      if(job.kind==='video'&&job.audio===false)holder.append(el('p','fine attention','This render has no narration.'));
      if(job.script)holder.append(el('p','copy',job.script));
      if(job.source)holder.append(el('p','fine','Source · '+job.source));
      holder.append(el('p','fine'));
    }
    const meta=$('reviewCopy').lastElementChild;
    meta.textContent=[job.rehearsal?'Private rehearsal only':job.status,job.note,!job.rehearsal&&job.status==='ready'?(expired(job)?'Publishing window expired':'Publish by '+date(expiry(job))+' ET'):''].filter(Boolean).join(' · ');
    destinations();
  }
  function destinations() {
    const job=pick(reviewId);
    const ready=job&&job.status==='ready'&&!expired(job)&&!job.auto&&!job.rehearsal;
    show('publishForm',ready);
    const fb=publish.elements.facebook,web=publish.elements.web;
    if(!page()?.enabled)fb.checked=false;
    fb.disabled=!page()?.enabled||saving;web.disabled=saving;
    $('pageNote').textContent=page()?.enabled?page().name:'Enable in Alerts & Page';
    $('sendDraft').disabled=!ready||saving||!(fb.checked||web.checked);
  }
  function send(e) {
    e.preventDefault();
    const job=pick(reviewId);
    destinations();
    if(!job||$('sendDraft').disabled)return;
    const payload={op:'publish',id:job.id,web:publish.elements.web.checked,facebook:publish.elements.facebook.checked};
    if(!confirm('Publish “'+job.title+'” publicly to '+channels(payload)+' on the next desk run?'))return;
    change(payload,'Publication requested. Check delivery in the queue.',()=>review.close());
  }
  function leave() {
    if(editor.open)editor.close();
    if(review.open)review.close();
    $('reviewCopy').replaceChildren();
    reviewId='';reviewVersion='';
  }
  function clear() {
    sequence++;saving=false;reading=false;dirty=false;studio=null;shown=6;slotVersion='';jobVersion='';
    leave();resetEditor();publish.reset();$('schedule').reset();lockButtons(false);
    $('scheduling').disabled=true;
    for(const id of ['slots','sky','jobs','queueCount','headlines','scheduleNote','studioIssue','reviewError'])$(id).replaceChildren();
    $('inputHealth').querySelector('div').replaceChildren();
    $('inputHealth').open=false;
    $('jobFilter').value='all';
    $('pageNote').textContent='';
    $('studioWhen').textContent='Checking the schedule…';
  }
  $('schedule').onchange=changed;
  $('undoSchedule').onclick=restore;
  $('schedule').onsubmit=e=>{
    e.preventDefault();
    const settings=checked();
    if(!dirty||!studio)return;
    const enabled=keys.slice(0,3).filter(k=>settings[k]);
    if(enabled.length&&!channels(settings))return note('Select a destination or turn off all three editions.');
    const destinations=channels(settings);
    if(enabled.length&&!confirm('Save automatic publication for '+enabled.join(', ')+' to '+destinations+'?'+(settings.facebook&&!page()?.enabled?' Facebook delivery requires Page publishing to be enabled.':'')))return;
    change({op:'settings',settings},'Schedule saved.');
  };
  $('refreshStudio').onclick=refresh;
  $('compose').onclick=()=>openEditor();
  $('openWire').onclick=()=>{go('wire');window.scrollTo(0,0);};
  $('jobFilter').onchange=()=>{shown=6;queue();};
  $('moreJobs').onclick=()=>{shown+=6;queue();};
  form.oninput=()=>{edited=true;adjustFormat();};
  form.onsubmit=submitEditor;
  $('kind').onchange=adjustFormat;
  $('clearDraft').onclick=()=>{if(!edited||confirm('Clear this unsaved draft?'))resetEditor();};
  publish.onchange=destinations;
  publish.onsubmit=send;
  for(const dialog of [editor,review]){
    dialog.querySelector('.close').onclick=()=>dialog.close();
    dialog.oncancel=e=>{if(saving)e.preventDefault();};
  }
  review.onclose=()=>{reviewId='';reviewVersion='';$('reviewCopy').replaceChildren();publish.reset();};
  // Only poll rapidly while the operator is watching an item move through production.
  setInterval(()=>{
    if(!document.hidden&&visible()&&studio?.jobs.some(item=>processing.includes(item.status)))refresh();
  },12000);
  return {refresh,overview,draftButton,clear,leave};
}
