import config from './config.js';
if (config.support) {
  const link = document.createElement('a');
  link.href = 'mailto:' + config.support;
  link.textContent = config.support;
  document
    .getElementById('contact')
    .replaceChildren('For changes, privacy or deletion requests, contact ', link);
}
