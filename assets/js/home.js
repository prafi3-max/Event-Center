import { setupNavigation } from './navigation.js';

setupNavigation();

const menu = document.getElementById('menu');
const sections = document.getElementById('sections');
menu.onclick = () => menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') !== 'true');
sections.onclick = () => menu.setAttribute('aria-expanded', 'false');
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    menu.setAttribute('aria-expanded', 'false');
    menu.focus();
  }
});
