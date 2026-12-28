import config from './config.js';
if (config.support) {
  const link = document.createElement('a');
  link.href = 'mailto:' + config.support;
  link.textContent = config.support;
  document
    .getElementById('contact')
    .replaceChildren('For changes, privacy or deletion requests, contact ', link);
} else if (!config.production) {
  document.getElementById('contact').textContent =
    'This local test site uses sample inventory. No public support address has been configured.';
}
