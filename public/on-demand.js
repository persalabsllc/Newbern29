// A normal link still opens the Reel when JavaScript is disabled.
const poster = document.querySelector('.play-episode');
const share = document.querySelector('#share-episode');
const message = document.querySelector('#share-status');
const screen = poster.parentElement;

function play() {
  if (!poster.isConnected) return;
  const portrait = screen.classList.contains('portrait');
  const src = new URL('https://www.facebook.com/plugins/video.php');
  src.search = new URLSearchParams({
    href: poster.href, show_text:'false', width:portrait?'267':'560',
    height:portrait?'476':'315', autoplay:'true', allowfullscreen:'true'
  });
  const frame = document.createElement('iframe');
  frame.title = poster.dataset.title+' on Facebook';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.src = src;
  poster.replaceWith(frame);
  frame.focus({preventScroll:true});
}

poster.addEventListener('click', event=>{
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  play();
});

// Episode cards are explicit playback requests. Shared links open on the cover.
function handlePlayRequest() {
  if (location.hash!=='#watch-video') return;
  history.replaceState(null,'',location.pathname+location.search);
  play();
  screen.scrollIntoView({block:'start',behavior:'instant'});
}
window.addEventListener('hashchange',handlePlayRequest);
handlePlayRequest();

share.hidden = false;
share.addEventListener('click', async ()=>{
  const url = new URL(share.dataset.url,location.origin).href;
  if (navigator.share) {
    try {
      await navigator.share({title:poster.dataset.title+' | New Bern 29 TV',url});
      return;
    } catch (error) {
      if (error.name==='AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    message.textContent = 'Link copied';
    setTimeout(()=>{message.textContent='';},3500);
  } catch {
    window.prompt('Copy this episode link',url);
  }
});
