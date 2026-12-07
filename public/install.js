const install = document.getElementById('installApp');
const share = document.getElementById('shareApp');
const message = document.getElementById('appMessage');
const standalone = matchMedia('(display-mode: standalone)');
let promptEvent;

function updateInstall() {
  install.hidden = !window.isSecureContext || standalone.matches || navigator.standalone === true;
}
updateInstall();
standalone.addEventListener('change',updateInstall);
window.addEventListener('beforeinstallprompt',event => {
  event.preventDefault();
  promptEvent = event;
  updateInstall();
});
window.addEventListener('appinstalled',() => {
  promptEvent = undefined;
  install.hidden = true;
  message.textContent = 'FitCoach installed.';
});
install.onclick = async () => {
  const event = promptEvent;
  promptEvent = undefined;
  if (event) {
    try { await event.prompt(); await event.userChoice; return; } catch {}
  }
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  document.getElementById('installSteps').textContent = appleMobile
    ? 'Open this link in Safari. Tap Share, then Add to Home Screen. Enable Open as Web App if shown, then tap Add.'
    : 'Open this link in Chrome or Edge. In the browser menu, choose Install app or Add to Home screen if available.';
  document.getElementById('installHelp').showModal();
};

const url = new URL('/',location.href);
share.hidden = url.protocol !== 'https:' || ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
share.onclick = async () => {
  if (navigator.share) {
    try { await navigator.share({title:'FitCoach AI',url:url.href}); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url.href); message.textContent = 'App link copied.'; }
  catch { message.textContent = 'Share this link: ' + url.href; }
};
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
