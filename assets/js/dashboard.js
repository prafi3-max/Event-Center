import { $, db, dashboard, guard, result, el, report, notice } from './supabase-client.js';

guard(null, (user) => {
  if (user.role !== 'customer') {
    $('staff').hidden = false;
    $('staff').href = dashboard(user.role);
  }
  const form = el('form', null, 'ec-controls');
  const name = el('input');
  Object.assign(name, { value: user.full_name, required: true, maxLength: 100, autocomplete: 'name' });
  name.setAttribute('aria-label', 'Full name');
  const save = el('button', 'Save name', 'ec-button');
  const message = el('span');
  message.setAttribute('role', 'status');
  form.append(name, save, message);
  form.onsubmit = async (event) => {
    event.preventDefault();
    save.disabled = true;
    try {
      await result(
        db
          .from('profiles')
          .update({ full_name: name.value.trim() })
          .eq('id', user.id)
          .select('id')
          .single()
      );
      notice('Name saved.', false, message);
    } catch (error) {
      report(error, message);
    } finally {
      save.disabled = false;
    }
  };
  $('profile').append(
    el('h2', 'Your profile'),
    el('p', user.email),
    el('small', 'Account ID ' + user.id),
    form
  );
});
