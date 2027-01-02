import {uploadPresigned} from '@vercel/blob/client';
import {fileProblem,formats} from './upload-rules.mjs';

const byId = id => document.getElementById(id);
const form = byId('submission');
const fields = form.querySelector('fieldset');
const picker = byId('media');
const drop = byId('drop-zone');
const list = byId('file-list');
const progress = byId('transfer').querySelector('progress');
const status = byId('progress-text');
const problem = byId('file-error');
const error = byId('send-error');
const endpoint = '/api/upload';
let selection = [];
let batch = null;
let controller;

function fileInfo(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const type = Object.hasOwn(formats,file.type) ? file.type :
    Object.keys(formats).find(key=>formats[key]===ext) || (ext==='jpeg'?'image/jpeg':'');
  return {name:file.name,type,size:file.size};
}
function render() {
  batch = null;
  error.textContent = problem.textContent = status.textContent = '';
  list.replaceChildren();
  selection.forEach((file,i)=>{
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = file.name;
    const size = document.createElement('small');
    size.textContent = file.size>=1e6 ? (file.size/1e6).toFixed(1)+' MB' : Math.ceil(file.size/1000)+' KB';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label','Remove '+file.name);
    remove.onclick = ()=>{
      selection.splice(i,1);
      render();
      (list.children[Math.min(i,selection.length-1)]?.lastChild || picker).focus();
    };
    row.append(name,size,remove);
    list.append(row);
  });
}
function add(files) {
  if (fields.disabled || !files.length) return;
  const next = [...selection,...files];
  const message = fileProblem(next.map(fileInfo));
  if (message) {
    problem.textContent = message+' No new files were added.';
    return;
  }
  selection = next;
  render();
}
picker.onchange = ()=>{ add([...picker.files]); picker.value=''; };
drop.ondragover = e=>{ e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = ()=>drop.classList.remove('over');
drop.ondrop = e=>{
  e.preventDefault();
  drop.classList.remove('over');
  add([...e.dataTransfer.files]);
};
byId('stop').onclick = ()=>controller?.abort();

class SubmitError extends Error {}
async function post(body,signal) {
  const response = await fetch(endpoint,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal
  });
  const result = await response.json();
  if (!response.ok) {
    if ([409,410,422].includes(response.status)) batch = null;
    throw new SubmitError(result.error || 'We couldn’t confirm delivery. Please try again.');
  }
  return result;
}

form.onsubmit = async e=>{
  e.preventDefault();
  if (fields.disabled) return;
  const files = selection.map(fileInfo);
  problem.textContent = fileProblem(files);
  if (problem.textContent) { picker.focus(); return; }
  const data = new FormData(form);
  const payload = {
    action:'start',files,name:data.get('name'),email:data.get('email'),phone:data.get('phone'),
    note:data.get('note'),rebroadcast:data.has('rebroadcast')
  };
  const key = JSON.stringify(payload);
  fields.disabled = true;
  error.textContent = '';
  controller = new AbortController();
  const {signal} = controller;
  progress.value = 0;
  byId('transfer').hidden = false;
  byId('stop').hidden = false;
  status.textContent = 'Preparing your files…';
  status.scrollIntoView({block:'nearest'});
  try {
    if (batch?.key!==key) batch = {...await post(payload,signal),key,next:0};
    const total = files.reduce((n,file)=>n+file.size,0);
    let completed = files.slice(0,batch.next).reduce((n,file)=>n+file.size,0);
    for (let i=batch.next;i<files.length;i++) {
      const update = loaded=>{
        if (signal.aborted) return;
        progress.value = Math.floor(100*(completed+loaded)/total);
        status.textContent = 'Sending file '+(i+1)+' of '+files.length+' · '+progress.value+'%';
      };
      update(0);
      await uploadPresigned(batch.paths[i],selection[i],{
        access:'private',handleUploadUrl:endpoint,clientPayload:batch.id,contentType:files[i].type,
        multipart:files[i].size>8_000_000,abortSignal:signal,onUploadProgress:({loaded})=>update(loaded)
      });
      batch.next++;
      completed += files[i].size;
    }
    signal.throwIfAborted();
    progress.value = 100;
    byId('stop').hidden = true;
    status.textContent = 'Confirming delivery…';
    const result = await post({action:'finish',id:batch.id},signal);
    if (result.ok!==true) throw new Error('Missing receipt');
    form.reset();
    selection = [];
    batch = null;
    form.hidden = true;
    byId('summary').textContent = 'New Bern 29 received your '+(files.length===1?'file':'files')+'. '+
      (result.rebroadcast?'You gave us permission to rebroadcast.':'Your submission is for private review only.');
    byId('reference').textContent = 'Confirmation number '+result.reference;
    byId('received').hidden = false;
    byId('received').focus();
  } catch (err) {
    status.textContent = '';
    if (signal.aborted) {
      batch = null;
      status.textContent = 'Upload canceled. Your files are still selected.';
    } else {
      error.textContent = err instanceof SubmitError ? err.message : 'We couldn’t confirm delivery. Check your connection and try again.';
      error.scrollIntoView({block:'nearest'});
      if (batch && batch.next<files.length) batch = null;
    }
  } finally {
    controller = null;
    byId('transfer').hidden = true;
    fields.disabled = false;
  }
};
fields.disabled = false;
