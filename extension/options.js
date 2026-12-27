const tokenInput = document.querySelector('#token');
const save = document.querySelector('#save');
const statusLine = document.querySelector('#status');
const copy = document.querySelector('#copy');
const id = document.querySelector('#extension-id');
id.textContent = chrome.runtime.id;

function notify(text, state = '') {
  statusLine.dataset.state = state;
  statusLine.textContent = text;
}
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(chrome.runtime.id);
    copy.textContent = 'Extension ID copied';
  } catch {
    window.getSelection().selectAllChildren(id);
    copy.textContent = 'ID selected · press Ctrl+C';
  }
};
chrome.storage.local.get('printyConnection').then(({printyConnection}) => {
  if (printyConnection?.token && !tokenInput.value) {
    tokenInput.value = printyConnection.token;
    notify('A code is saved. Test it again or paste a replacement.');
  }
}).catch(() => notify('Could not read settings. Reload the extension.', 'error'));

document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  const token = tokenInput.value.trim();
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(token)) {
    notify('Paste the connection code from the helper.', 'error');
    return;
  }
  save.disabled = tokenInput.disabled = true;
  notify('Checking the helper on this computer…');
  try {
    const reply = await chrome.runtime.sendMessage({type:'test-connection',token});
    if (!reply?.ok) throw Error(reply?.error || 'Could not reach the helper.');
    await chrome.storage.local.set({printyConnection:{token}});
    notify('Connection saved. ' + (reply.configured ? 'Voice is configured.' : 'Voice is optional.') +
      (reply.hardware?.connected ? ' USB gateway connected.' : ' No USB gateway connected.'), 'success');
  } catch (error) {
    notify(error.message + ' Saved settings have not changed.', 'error');
  } finally {
    save.disabled = tokenInput.disabled = false;
  }
};
