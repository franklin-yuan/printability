const gallery = document.querySelector('.gallery');
const photos = [...gallery.querySelectorAll('figure')];
const controls = document.querySelector('#controls');
let current = 0;

function showPhoto(index) {
  current = (index + photos.length) % photos.length;
  photos.forEach((photo, i) => photo.hidden = i !== current);
}

showPhoto(0);
controls.hidden = false;
gallery.setAttribute('aria-live', 'polite');
controls.firstElementChild.onclick = () => showPhoto(current - 1);
controls.lastElementChild.onclick = () => showPhoto(current + 1);
gallery.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') showPhoto(current - 1);
  if (event.key === 'ArrowRight') showPhoto(current + 1);
});

const examples = document.querySelector('#requests');
const requests = [...examples.querySelectorAll('button')];
const captions = document.querySelectorAll('#workflow article');
const screens = document.querySelectorAll('.screens img');
requests.forEach((button, index) => {
  button.onclick = () => {
    requests.forEach((item, i) => {
      item.setAttribute('aria-pressed', String(i === index));
      captions[i].hidden = screens[i].hidden = i !== index;
    });
  };
});
examples.hidden = false;

// Links still open the original WEBP files if the dialog API is unavailable.
const viewer = document.querySelector('#viewer');
if (typeof viewer.showModal === 'function') {
  const rack = document.querySelector('#see-rack');
  const expanded = viewer.querySelector('img');
  const caption = viewer.querySelector('small');
  const sequence = [document.querySelector('.hero img'), ...photos.map(figure => figure.querySelector('img'))];
  const descriptions = [
    'Invention Studio · Georgia Tech',
    'The ESP32-S3 gateway sends each light its status over ESP-NOW.',
    'A technician can mark the machine out of service at the rack.',
    'A XIAO ESP32-C3 reads the switch and drives the eight LEDs.'
  ];
  let position = 0;
  function display(index) {
    position = (index + sequence.length) % sequence.length;
    expanded.src = sequence[position].src;
    expanded.alt = sequence[position].alt;
    caption.textContent = descriptions[position];
  }
  function enlarge(index) {
    display(index);
    viewer.showModal();
  }
  rack.hidden = false;
  rack.onclick = () => enlarge(0);
  photos.forEach((figure, index) => {
    const link = figure.querySelector('a');
    link.setAttribute('aria-haspopup', 'dialog');
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      enlarge(index + 1);
    };
  });
  viewer.querySelector('#close-viewer').onclick = () => viewer.close();
  viewer.querySelector('.photo-nav button:first-child').onclick = () => display(position - 1);
  viewer.querySelector('.photo-nav button:last-child').onclick = () => display(position + 1);
  viewer.onkeydown = event => {
    if (event.key === 'ArrowLeft') display(position - 1);
    if (event.key === 'ArrowRight') display(position + 1);
  };
  viewer.onclick = event => {
    if (event.target === viewer) viewer.close();
  };
}
