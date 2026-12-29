import { $, db, account, afterLogin, loginUrl, notice, report, result } from './supabase-client.js';

const callback = loginUrl();
const params = new URLSearchParams(location.search);
const formUrl = loginUrl(params.get('next'), params.get('package'));
const labels = {
  login: 'Sign in',
  signup: 'Create account',
  forgot: 'Send reset link',
  reset: 'Save new password',
};
let mode = 'login',
  busy = false,
  lastEmail = '',
  timer;
const recovery = params.has('reset') || location.hash.includes('type=recovery');
const invalidLink = location.hash.includes('error=') || location.search.includes('error=');

function show(next) {
  mode = next;
  $('auth').hidden = $('switch').hidden = false;
  $('auth').reset();
  $('heading').textContent = $('submit').textContent = labels[mode];
  $('submit').disabled = busy;
  for (const field of ['name', 'email', 'password', 'confirm']) {
    const visible = {
      name: mode === 'signup',
      email: mode !== 'reset',
      password: mode !== 'forgot',
      confirm: ['signup', 'reset'].includes(mode),
    }[field];
    $(field).parentElement.hidden = !visible;
    $(field).required = visible;
    $(field).disabled = !visible;
  }
  $('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  $('password').minLength = mode === 'login' ? 1 : 10;
  $('password').placeholder = mode === 'login' ? '' : 'At least 10 characters';
  $('signup').hidden = $('forgot').hidden = mode !== 'login';
  $('login').hidden = mode === 'login';
  $('resend').hidden = true;
  notice();
}

function navigate() {
  show(['#signup', '#forgot'].includes(location.hash) ? location.hash.slice(1) : 'login');
}

function cooldown() {
  let wait = 60;
  clearInterval(timer);
  $('resend').hidden = false;
  $('resend').disabled = true;
  $('resend').textContent = 'Resend in 60s';
  timer = setInterval(() => {
    $('resend').textContent = --wait ? 'Resend in ' + wait + 's' : 'Resend email';
    if (!wait) {
      clearInterval(timer);
      $('resend').disabled = false;
    }
  }, 1000);
}

async function withTimeout(promise, ms = 10000) {
  let id;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        id = setTimeout(() => reject(Error('timeout')), ms);
      }),
    ]);
  } finally {
    clearTimeout(id);
  }
}

async function route() {
  const profile = await withTimeout(account());
  if (profile) location.replace(afterLogin(profile.role, params));
}
async function init() {
  if (!db) throw Error('config');
  const { session } = await withTimeout(result(db.auth.getSession()));
  if (invalidLink || (recovery && !session)) {
    show('forgot');
    notice('This link has expired or is invalid. Request a new email.', true);
  } else if (recovery) {
    history.replaceState({}, '', callback);
    show('reset');
  } else if (session) return await route();
  else navigate();
  // Auth clears the token fragment after consuming a confirmation or recovery link.
  // Only explicit navigation should switch forms after that.
  for (const id of ['login', 'forgot', 'signup']) {
    $(id).onclick = (event) => {
      event.preventDefault();
      if (busy) return;
      if (mode === 'reset') {
        location.replace(callback);
        return;
      }
      history.replaceState({}, '', formUrl + '#' + id);
      show(id);
    };
  }
  db.auth.onAuthStateChange((event, next) => {
    if (!busy && event === 'SIGNED_IN' && next && mode !== 'reset') {
      location.replace(formUrl);
    } else if (event === 'SIGNED_OUT' && mode === 'reset') {
      show('forgot');
      notice('Your reset session expired. Request another link.', true);
    }
  });
}
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
$('resend').onclick = async () => {
  cooldown();
  const { error } = await db.auth.resend({
    type: 'signup',
    email: lastEmail,
    options: { emailRedirectTo: callback },
  });
  if (error) report(error);
  else notice('Check your inbox for the confirmation link.');
};
$('auth').onsubmit = async (event) => {
  event.preventDefault();
  if (busy || !db) return;
  const email = $('email').value.trim(),
    password = $('password').value;
  if ($('confirm').required && password !== $('confirm').value)
    return notice('Passwords do not match.', true);
  if (mode === 'signup' && !$('name').value.trim()) return notice('Enter your name.', true);
  busy = $('submit').disabled = true;
  notice('Please wait…');
  try {
    if (mode === 'forgot') {
      await result(db.auth.resetPasswordForEmail(email, { redirectTo: callback + '?reset=1' }));
      notice('If you have an account, check your inbox for a reset link.');
    } else if (mode === 'signup') {
      const { session } = await result(
        db.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: $('name').value.trim() },
            emailRedirectTo: callback,
          },
        })
      );
      if (session) return await route();
      lastEmail = email;
      history.replaceState({}, '', formUrl);
      show('login');
      $('email').value = email;
      notice('Check your inbox and follow the link to confirm your email.');
      cooldown();
    } else {
      if (mode === 'reset') await result(db.auth.updateUser({ password }));
      else await result(db.auth.signInWithPassword({ email, password }));
      await route();
    }
  } catch (error) {
    if (error.code === 'email_not_confirmed') {
      lastEmail = email;
      $('resend').hidden = false;
    }
    report(error);
  } finally {
    busy = $('submit').disabled = false;
  }
};
init().catch((error) => {
  $('heading').textContent = 'Account unavailable';
  $('retry').hidden = false;
  $('retry').onclick = () => location.reload();
  report(error);
});
