import {consent,reviewOnly,formats} from './upload-rules.mjs';

export function uploadPage(icon) {
  return `<div class="wrap section send-media">
    <noscript>Please enable JavaScript to send photos and videos.</noscript>
    <form id="submission" method="post" action="/api/upload">
      <fieldset disabled>
        <div class="media-source">
          <div class="title-row"><h2>Your files</h2></div>
          <label id="drop-zone">
            <input id="media" type="file" multiple accept="${Object.keys(formats).join(',')},.heic,.heif,.mov,.m4v" aria-label="Choose photos or videos" aria-describedby="file-hint">
            <svg class="media-art" viewBox="0 0 112 80" fill="none" aria-hidden="true">
              <g transform="rotate(-12 42 40)" stroke="#1857a7" stroke-width="3" stroke-linejoin="round">
                <rect x="8" y="10" width="68" height="53" rx="6" fill="white"/>
                <circle cx="26" cy="25" r="5" fill="#c4dfff"/>
                <path d="m9 52 20-15 10 8 16-19 20 22v13H10z" fill="#cee4ff"/>
              </g>
              <g transform="rotate(8 76 46)">
                <rect x="43" y="23" width="63" height="46" rx="7" fill="#092f71" stroke="#fff" stroke-width="3"/>
                <path d="M69 35l17 11-17 11Z" fill="white"/>
              </g>
            </svg>
            <span class="button dark">${icon('upload')}Choose files</span>
            <span class="drag-hint">or drop photos and videos here</span>
          </label>
          <p id="file-hint">Up to 5 files · 250 MB each · 500 MB total</p>
          <p class="formats">JPG, PNG, HEIC, HEIF, WebP, GIF, AVIF, MP4, MOV, M4V or WebM</p>
          <ul id="file-list" aria-label="Selected files"></ul>
          <p id="file-error" role="alert"></p>
        </div>
        <div class="media-details">
          <div class="title-row"><h2>Details</h2><span>Optional</span></div>
          <label>Message<textarea rows="3" name="note" maxlength="1500" placeholder="Anything you’d like us to know?"></textarea></label>
          <label>Name<input name="name" autocomplete="name" maxlength="100"></label>
          <div class="contact-fields">
            <label>Email<input type="email" name="email" autocomplete="email" maxlength="254"></label>
            <label>Phone<input type="tel" name="phone" autocomplete="tel" maxlength="40"></label>
          </div>
          <label class="permission">
            <input type="checkbox" name="rebroadcast" autocomplete="off">
            <span><strong>Rebroadcast permission <small>(optional)</small></strong>${consent}
            <span>${reviewOnly}</span></span>
          </label>
          <button class="button red" type="submit">Send to New Bern 29 ${icon('arrow')}</button>
        </div>
      </fieldset>
      <div id="transfer" hidden>
        <progress aria-label="Upload progress" max="100" value="0"></progress>
        <button type="button" id="stop">Cancel upload</button>
      </div>
      <p role="status" id="progress-text"></p>
      <p role="alert" id="send-error"></p>
    </form>
    <section id="received" tabindex="-1" hidden>
      ${icon('check')}<h2>Thanks for sharing.</h2>
      <p id="summary"></p><p id="reference"></p>
      <a class="button dark" href="/upload">Send more files</a>
    </section>
  </div>`;
}

export const uploadCallout = icon => `<section class="send-banner">
  <div class="wrap"><div><h2>Share your photos &amp; videos</h2>
    <p>Send files directly to the New Bern 29 team. Your name and contact details are optional.</p></div>
    <a class="button red" href="/upload">${icon('upload')}Upload files</a>
  </div>
</section>`;
