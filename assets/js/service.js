import { $, db, account, el, button, loginUrl, notice, report, result, url } from './supabase-client.js';
import { setupNavigation } from './navigation.js';

const service = document.body.dataset.service;
const rooms = service === 'rooms';
const price = (item) =>
  item.price_inr == null
    ? 'Request a quote'
    : '₹' + item.price_inr.toLocaleString('en-IN') + ' / ' + item.unit;
const dateInIndia = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

function modal(item) {
  const dialog = el('dialog', null, 'ec-dialog');
  const title = el('h2', item.name);
  title.id = 'dialog-title';
  dialog.setAttribute('aria-labelledby', title.id);
  dialog.append(
    button('Close', () => dialog.close(), 'ec-link ec-close'),
    title,
    el('p', price(item))
  );
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  return dialog;
}

function venueList(items) {
  const search = () => {
    const city = $('city').value.trim().toLowerCase();
    $('venues').replaceChildren();
    for (const item of items) {
      const d = item.details;
      if (
        ![d.city, d.area, item.name].join(' ').toLowerCase().includes(city) ||
        item.capacity < Number($('capacity').value) ||
        ($('budget').value && item.price_inr > Number($('budget').value)) ||
        ($('type').value && d.type !== $('type').value) ||
        d.rating < Number($('rating').value)
      )
        continue;
      const card = el('article', null, 'venue-card');
      const details = d.type + ' · ' + item.capacity + ' guests';
      const address = d.area + ', ' + d.city;
      const controls = el('div', null, 'buttons');
      controls.append(
        button(
          'Details',
          () => {
            const dialog = modal(item);
            dialog.append(el('p', address), el('p', details), el('p', 'Rating ' + d.rating + ' / 5'));
            dialog.showModal();
          },
          'details-btn'
        ),
        button('Book now', () => book(item), 'book-btn')
      );
      card.append(
        el('div', d.icon, 'venue-image'),
        el('h2', item.name),
        el('p', address, 'location'),
        el('div', details, 'details'),
        el('div', price(item), 'price'),
        el('div', '★ ' + d.rating, 'rating'),
        controls
      );
      $('venues').append(card);
    }
    if (!$('venues').childElementCount) $('venues').append(el('p', 'No venues match your filters.'));
  };
  $('search').onclick = search;
  search();
}

async function book(item) {
  const user = await account(null, loginUrl(service, item.id));
  if (!user || document.querySelector('dialog[open]')) return;
  const dialog = modal(item);
  dialog.dataset.booking = '';
  const form = el('form', null, 'ec-form');
  const message = el('p');
  message.setAttribute('role', 'status');
  const fields = {};
  function field(label, name, type, options = {}) {
    const wrapper = el('label', label);
    const input = el('input');
    Object.assign(input, { name, type, required: true }, options);
    wrapper.append(input);
    form.append(wrapper);
    fields[name] = input;
    return input;
  }
  field('Full name', 'name', 'text', { value: user.full_name, autocomplete: 'name', maxLength: 100 });
  field('Phone', 'phone', 'tel', {
    autocomplete: 'tel',
    pattern: '[+]?[0-9]{7,15}',
    title: '7 to 15 digits, optionally starting with +',
  });
  field('Email', 'email', 'email', { autocomplete: 'email', value: user.email, maxLength: 254 });
  field('Event type', 'event', 'text', { maxLength: 80, placeholder: 'Wedding, birthday, conference…' });
  const start = field(rooms ? 'Check-in' : 'Event date', 'date', 'date', { min: dateInIndia() });
  const end = rooms ? field('Check-out', 'checkout', 'date', { min: start.min }) : null;
  field('Guests', 'guests', 'number', { min: 1, max: item.capacity || 100000 });
  const submit = el('button', 'Submit request', 'ec-button');
  form.append(submit);
  dialog.append(
    el('p', 'Requests need staff approval. You can track or cancel them in My Bookings.'),
    form,
    message
  );
  dialog.showModal();

  let version = 0;
  async function availability() {
    const current = ++version;
    notice('', false, message);
    if (end && start.value) {
      const tomorrow = new Date(start.value + 'T00:00:00Z');
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      end.min = tomorrow.toISOString().slice(0, 10);
    }
    if (!item.inventory || !start.validity.valid || (end && !end.validity.valid)) return;
    try {
      const free = await result(
        db.rpc('available', { p_package: item.id, p_start: start.value, p_end: end?.value || null })
      );
      if (current === version)
        notice(
          free
            ? 'Currently available, subject to approval.'
            : 'Choose another date. This period is full.',
          !free,
          message
        );
    } catch (error) {
      if (current === version) report(error, message);
    }
  }
  start.onchange = availability;
  if (end) end.onchange = availability;
  let requestId = crypto.randomUUID();
  form.oninput = () => {
    requestId = crypto.randomUUID();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    ++version;
    submit.disabled = true;
    form.inert = true;
    dialog.oncancel = (e) => e.preventDefault();
    dialog.querySelector('.ec-close').disabled = true;
    notice('Submitting…', false, message);
    try {
      const { session } = await result(db.auth.getSession());
      if (session?.user.id !== user.id) {
        dialog.close();
        report(Error('session'));
        return;
      }
      const reference = await result(
        db.rpc('request_booking', {
          p_request: requestId,
          p_package: item.id,
          p_name: fields.name.value,
          p_phone: fields.phone.value,
          p_email: fields.email.value,
          p_event: fields.event.value,
          p_date: start.value,
          p_checkout: end?.value || null,
          p_guests: Number(fields.guests.value),
        })
      );
      const link = el('a', 'View My Bookings');
      link.href = url('pages/dashboard/my-bookings.html');
      form.remove();
      notice('Request submitted. Pending approval. Reference ' + reference, false, message);
      dialog.append(link);
      if (service !== 'event-manager') {
        const manager = el('a', 'Request an event manager');
        manager.href = 'event-manager.html';
        dialog.append(el('br'), manager);
      }
      link.focus();
    } catch (error) {
      report(error, message);
    } finally {
      submit.disabled = form.inert = false;
      dialog.oncancel = null;
      dialog.querySelector('.ec-close').disabled = false;
    }
  };
}

async function init() {
  if (!db) throw Error('config');
  const items = await result(
    db
      .from('packages')
      .select('id,name,price_inr,unit,inventory,capacity,details')
      .eq('service', service)
      .eq('active', true)
      .order('id')
  );
  notice(items.length ? '' : 'This service is currently unavailable.');
  if (service === 'venue') venueList(items);
  if ($('explore')) $('explore').onclick = () => $('services').scrollIntoView();
  for (const node of document.querySelectorAll('[data-package]')) {
    const item = items.find((entry) => entry.id === node.dataset.package);
    if (!item) {
      node.textContent = 'Unavailable';
      continue;
    }
    const value = document.querySelector('[data-price="' + item.id + '"]');
    if (value) value.textContent = price(item);
    node.disabled = false;
    node.onclick = async () => {
      node.disabled = true;
      try {
        await book(item);
      } catch (error) {
        report(error);
      } finally {
        node.disabled = false;
      }
    };
  }
  const current = new URL(location.href);
  if (current.searchParams.has('package')) {
    const chosen = items.find((item) => item.id === current.searchParams.get('package'));
    current.searchParams.delete('package');
    history.replaceState({}, '', current);
    if (chosen) await book(chosen);
    else notice('That package is no longer available. Choose another option.', true);
  }
}
setupNavigation();
init().catch((error) => report(error));
