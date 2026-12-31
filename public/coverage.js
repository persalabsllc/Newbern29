// The underlying section is readable even when a browser can't open a dialog.
export function enableMap() {
  const dialog = document.getElementById('map-detail');
  if (!dialog?.showModal) return;
  const open = document.getElementById('expand-map');
  const viewport = dialog.querySelector('.map-viewport');
  open.hidden = false;
  open.addEventListener('click', () => {
    dialog.showModal();
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
    viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
  });
  dialog.querySelector('.dialog-head button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const {top, left, bottom, right} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
}
