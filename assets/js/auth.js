import { $, db, account, dashboard, notice, report, result, url } from './supabase-client.js';

const callback = url('pages/auth/auth.html');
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
const recovery =
  new URLSearchParams(location.search).has('reset') || location.hash.includes('type=recovery');
const invalidLink = location.hash.includes('error=') || location.search.includes('error=');

function show(next) {
  mode = next;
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

async function route() {
  const profile = await account();
  if (profile) location.replace(dashboard(profile.role));
}
async function init() {
  if (!db) throw Error('config');
  const { session } = await result(db.auth.getSession());
  if (invalidLink || (recovery && !session)) {
    show('forgot');
    notice('This link has expired or is invalid. Request a new email.', true);
  } else if (recovery) {
    history.replaceState({}, '', callback);
    show('reset');
  } else if (session) await route();
  else navigate();
  // Auth clears the token fragment after consuming a confirmation or recovery link.
  // Only explicit navigation should switch forms after that.
  for (const id of ['login', 'forgot', 'signup']) {
    $(id).onclick = (event) => {
      event.preventDefault();
      if (busy) return;
      history.replaceState({}, '', callback + '#' + id);
      show(id);
    };
  }
}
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
      history.replaceState({}, '', callback);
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
    report(error);
  } finally {
    busy = $('submit').disabled = false;
  }
};
init().catch((reportError) => report(reportError));
