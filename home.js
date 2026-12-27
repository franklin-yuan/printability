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
