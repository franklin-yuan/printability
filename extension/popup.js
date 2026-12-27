const byId = id => document.getElementById(id);
const statusLine = byId('status');

async function run(action) {
  try {
    await action();
  } catch (error) {
    statusLine.textContent = error.message || 'Reopen Printability after refreshing the dashboard.';
  }
}

byId('settings').onclick = () => run(() => chrome.runtime.openOptionsPage());

run(async () => {
  const tabs = await chrome.tabs.query({url:'https://cloud.3dprinteros.com/*'});
  const dashboards = tabs.filter(tab => tab.url?.includes('#/printers'));
  const tab = dashboards.find(tab => tab.active) || dashboards[0];
  if (!tab) {
    statusLine.textContent = 'Open the Printers page and sign in to search by material and color.';
    return;
  }

  const link = byId('dashboard');
  link.textContent = 'Go to open dashboard →';
  link.onclick = event => {
    event.preventDefault();
    run(async () => {
      await chrome.tabs.update(tab.id, {active:true});
      await chrome.windows.update(tab.windowId, {focused:true});
      window.close();
    });
  };
  byId('refresh').hidden = false;
  byId('refresh').onclick = () => run(async () => {
    await chrome.tabs.reload(tab.id);
    statusLine.textContent = 'Refreshing the Printers page…';
    byId('voice').disabled = true;
  });

  const info = await chrome.tabs.sendMessage(tab.id, {type:'panel-status'}).catch(() => null);
  if (!info?.ok) {
    statusLine.textContent = 'Refresh the dashboard to load Printability.';
    return;
  }
  statusLine.textContent = info.count
    ? info.free + ' of ' + info.count + ' printers available on the dashboard.'
    : 'Dashboard open. Waiting for printer data.';
  const reply = await chrome.runtime.sendMessage({type:'select-voice-source',tabId:tab.id});
  if (!reply?.ok) throw Error(reply?.error || 'Could not select dashboard.');
  byId('voice').disabled = false;
  byId('voice').onclick = () => run(async () => {
    await chrome.sidePanel.open({tabId:tab.id});
    statusLine.textContent = 'Voice panel opened on the Printers page.';
  });
});
