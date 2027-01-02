// Keep shared links on the station's canonical domain without playback fragments.
export function shareLinks(path, title, appleMobile) {
  const url = new URL(path,'https://newbern29.com').href;
  const subject = title+' | New Bern 29 TV';
  const body = encodeURIComponent(subject+'\r\n'+url);
  return {
    url, subject,
    facebook: 'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url),
    sms: 'sms:'+(appleMobile?'&':'?')+'body='+body,
    email: 'mailto:?subject='+encodeURIComponent(subject)+'&body='+body
  };
}

function enableSharing() {
  const byId = id=>document.getElementById(id);
  const dialog = byId('share-dialog');
  if (!dialog?.showModal) return;
  const field = byId('share-url');
  const status = byId('share-status');
  const instagram = byId('share-instagram');
  const help = byId('instagram-help');
  const more = byId('share-more');
  const appleMobile = /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  let current;
  function showInstagram(visible) {
    instagram.setAttribute('aria-expanded',String(visible));
    help.hidden = !visible;
  }
  function open(button) {
    const {title,series,url,cover} = button.dataset;
    current = shareLinks(url,title,appleMobile);
    byId('share-title').textContent = title;
    byId('share-series').textContent = series;
    byId('share-art').src = cover;
    byId('share-download').href = cover.replace(/\.webp$/,'.jpg');
    byId('share-facebook').href = current.facebook;
    byId('share-sms').href = current.sms;
    byId('share-email').href = current.email;
    field.value = current.url;
    status.textContent = '';
    showInstagram(false);
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  function selectLink() {
    field.focus();
    field.select();
    field.setSelectionRange(0,field.value.length);
  }
  async function copy() {
    const selection = current;
    try {
      await navigator.clipboard.writeText(selection.url);
      if (current===selection) status.textContent = 'Link copied';
    } catch {
      if (current!==selection || !dialog.open) return;
      selectLink();
      status.textContent = 'Copy the selected link to share it.';
    }
  }
  for (const button of document.querySelectorAll('.share-trigger')) {
    button.hidden = false;
    button.addEventListener('click',()=>open(button));
  }
  field.addEventListener('click',selectLink);
  byId('share-copy').addEventListener('click',copy);
  instagram.addEventListener('click',()=>{
    showInstagram(true);
    copy();
  });
  byId('share-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{
    if (event.target===dialog) dialog.close();
  });
  more.hidden = typeof navigator.share!=='function';
  more.addEventListener('click',async ()=>{
    const {url,subject} = current;
    try {
      await navigator.share({title:subject,url});
    } catch (error) {
      if (error.name!=='AbortError') status.textContent='Choose a sharing option above or copy the link.';
    }
  });
}

if (typeof document!=='undefined') enableSharing();
