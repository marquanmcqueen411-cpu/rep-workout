// Stand-in for a pre-2.3.3 client: cache-first SW, no update checker, no reg.update().
const APP_VERSION = '2.3.2';
document.getElementById('appVer').textContent = 'Forge v' + APP_VERSION;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !refreshing) { refreshing = true; location.reload(); }
  });
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
}
