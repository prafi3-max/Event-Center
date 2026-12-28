import { button, dashboard, db, el, loginUrl, report, signOut, url } from './supabase-client.js';

// Public pages remain browsable without a session. Only the database grants access to records.
export function setupNavigation() {
  const nav = document.querySelector('[data-account-nav]');
  const service = document.body.dataset.service;
  const planning = document.querySelectorAll('[data-start]');
  const login = el('a', 'Login', 'login-btn');
  login.href = loginUrl(service);
  const bookings = el('a', 'My Bookings');
  bookings.href = url('pages/dashboard/my-bookings.html');
  const account = el('a', 'Dashboard', 'login-btn');
  const logout = button('Sign out', signOut, 'ec-signout');
  logout.dataset.logout = '';

  let currentId;
  function render(session) {
    const id = session?.user.id ?? null;
    if (id === currentId) return;
    currentId = id;
    document.querySelector('dialog[data-booking]')?.close();
    for (const link of planning) {
      link.href = id ? dashboard('customer') : loginUrl('services');
    }
    if (!id) {
      nav.replaceChildren(login);
      return;
    }

    account.href = dashboard('customer');
    nav.replaceChildren(bookings, account, logout);
    // Keep database requests outside the Supabase Auth callback.
    setTimeout(async () => {
      if (id !== currentId) return;
      const { data } = await db.from('profiles').select('role').eq('id', id).maybeSingle();
      if (id === currentId && data?.role) account.href = dashboard(data.role);
    }, 0);
  }

  if (!db) {
    render(null);
    report(Error('config'));
    return;
  }
  db.auth.onAuthStateChange((_, session) => render(session));
  window.addEventListener('pagehide', () => document.querySelector('dialog[data-booking]')?.close());
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
}
