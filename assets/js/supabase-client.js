import config from './config.js';
export const db = config.key && window.supabase?.createClient(config.url, config.key);
export const $ = (id) => document.getElementById(id);
export const url = (path) => new URL('../../' + path, import.meta.url).href;
export const routes = {
  admin: 'admin-dashboard',
  manager: 'event-manager-dashboard',
  customer: 'dashboard',
};
export const dashboard = (role) => url('pages/dashboard/' + routes[role] + '.html');

export function loginUrl(next, packageId) {
  const target = new URL(url('pages/auth/auth.html'));
  if (next) target.searchParams.set('next', next);
  if (packageId) target.searchParams.set('package', packageId);
  return target.href;
}

// Build destinations from known pages. Never navigate to a user-supplied URL.
export function afterLogin(role, params) {
  const next = params.get('next');
  if (next === 'my-bookings') return url('pages/dashboard/my-bookings.html');
  if (next === 'services') return dashboard('customer');
  const services = [
    'catering',
    'decoration',
    'dj',
    'event-manager',
    'makeup',
    'mehendi',
    'photography',
    'rooms',
    'transport',
    'venue',
  ];
  if (!services.includes(next)) return dashboard(role);
  const target = new URL(url('pages/services/' + next + '.html'));
  if (params.has('package')) target.searchParams.set('package', params.get('package'));
  return target.href;
}

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(text, action, className = 'ec-button') {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', async () => {
    node.disabled = true;
    try {
      await action();
    } catch (error) {
      report(error);
    } finally {
      node.disabled = false;
    }
  });
  return node;
}

export function notice(message = '', error = false, target = $('notice')) {
  target.textContent = message;
  target.classList.toggle('ec-error', error);
  if (error) target.scrollIntoView({ block: 'center' });
}

export function report(error, target) {
  const messages = {
    unavailable: 'These dates are unavailable. Choose another date or package.',
    capacity_exceeded: 'The guest count exceeds capacity.',
    reserved_inventory: 'Existing reservations need more rooms. Keep enough units for those bookings.',
    stale_status: 'This request changed. Refresh to see its current status.',
    invalid_transition: 'That change is no longer available. Refresh the list.',
    invalid_manager: 'Choose an active manager.',
    reassign_first: 'Reassign active bookings first.',
    no_change: 'No change was saved. Refresh and try again.',
    not_allowed: 'Your account cannot make this change.',
    23505: 'You already have a request for this service and date. Check My Bookings.',
    23514: 'Check the contact details, dates, and guest count.',
    invalid_credentials: 'Check your email and password.',
    email_not_confirmed: 'Confirm your email before signing in.',
    over_email_send_rate_limit: 'Wait before requesting another email.',
    weak_password: 'Choose a stronger password.',
    config: 'The booking service is not configured. Please try again later.',
    session: 'Your session expired. Sign in again.',
    timeout: 'The booking service took too long to respond. Please try again.',
  };
  notice(
    messages[error?.code] ||
      messages[error?.message] ||
      'Could not complete this request. Check your connection and try again.',
    true,
    target
  );
}

export async function result(query) {
  const { data, error } = await query;
  if (error) throw error;
  if (data == null) throw Error('no_change');
  return data;
}

export async function account(requiredRole, login = loginUrl()) {
  if (!db) throw Error('config');
  const session = await result(db.auth.getSession());
  if (!session.session) {
    location.replace(login);
    return null;
  }
  const { data, error } = await db.auth.getUser();
  if (error) {
    // A temporary network failure should leave the user's session available for a retry.
    if (error.status !== 401 && !['user_not_found', 'session_not_found', 'bad_jwt'].includes(error.code))
      throw error;
    await signOut();
    location.replace(login);
    return null;
  }
  const { user } = data;
  const profile = await result(
    db.from('profiles').select('id,full_name,role').eq('id', user.id).single()
  );
  if (requiredRole && profile.role !== requiredRole) {
    location.replace(dashboard(profile.role));
    return null;
  }
  return { ...profile, email: user.email };
}

export async function signOut() {
  const { error } = await db.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function guard(role, init) {
  try {
    const user = await account(
      role,
      loginUrl(document.body.dataset.view === 'customer' ? 'my-bookings' : null)
    );
    if (!user) return;
    db.auth.onAuthStateChange((_, session) => {
      if (session?.user.id !== user.id) {
        $('protected').hidden = true;
        location.replace(loginUrl());
      }
    });
    window.addEventListener('pagehide', () => {
      $('protected').hidden = true;
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload();
    });
    const logout = document.querySelector('[data-logout]');
    logout.onclick = async () => {
      logout.disabled = true;
      try {
        await signOut();
      } catch (error) {
        report(error);
        logout.disabled = false;
      }
    };
    $('protected').hidden = false;
    notice();
    await init(user);
  } catch (error) {
    report(error);
    if ($('protected').hidden) {
      $('notice').append(
        ' ',
        button('Try again', () => location.reload(), 'ec-link')
      );
    }
  }
}
