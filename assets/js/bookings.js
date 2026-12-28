import { $, db, button, el, guard, notice, report, result } from './supabase-client.js';

const view = document.body.dataset.view;
const admin = view === 'admin';
const customer = view === 'customer';
const transitions = {
  pending: ['accepted', 'rejected', 'cancelled'],
  accepted: ['in_progress', 'cancelled'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  rejected: [],
};
const labels = {
  accepted: 'Accept',
  rejected: 'Reject',
  cancelled: 'Cancel',
  in_progress: 'Start work',
  completed: 'Complete',
};
const label = (s) => s.replace(/[_-]/g, ' ');
const size = 12;
let page = 0,
  version = 0,
  user,
  packages,
  managers = [];
const addOption = (target, value, title) => $(target).add(new Option(title, value));

async function update(name, args, id) {
  const changed = await result(db.rpc(name, args));
  if (changed !== id) throw Error('no_change');
  await load('Changes saved.');
}

function render(b) {
  const item = packages.get(b.package_id);
  const card = el('article', null, 'ec-panel');
  const period = b.event_date + (b.check_out ? ' to ' + b.check_out : '');
  card.append(
    el('span', label(b.status), 'ec-tag'),
    el('h2', item.name),
    el('p', period),
    el('p', b.event_type + ' · ' + b.guest_count + ' guests'),
    el('p', b.name),
    el('p', b.phone + ' · ' + b.email),
    el('small', 'Reference ' + b.id)
  );
  if (b.price_inr != null)
    card.append(el('p', '₹' + b.price_inr.toLocaleString('en-IN') + ' / ' + item.unit));
  const actions = el('div', null, 'ec-controls');
  const next = transitions[b.status];
  if (admin && next.length) {
    const select = el('select');
    select.setAttribute('aria-label', 'Assign manager');
    select.add(new Option('Choose manager', ''));
    for (const m of managers) select.add(new Option(m.full_name + ' · ' + m.id.slice(0, 8), m.id));
    select.value = b.manager_id || '';
    actions.append(
      select,
      button('Assign', async () => {
        if (!select.value) throw Error('invalid_manager');
        await update('assign_manager', { p_id: b.id, p_manager: select.value }, b.id);
      })
    );
  }
  for (const status of next) {
    if (customer && status !== 'cancelled') continue;
    actions.append(
      button(labels[status], async () => {
        if (['rejected', 'cancelled'].includes(status) && !confirm(labels[status] + ' this booking?'))
          return;
        await update('transition_booking', { p_id: b.id, p_previous: b.status, p_next: status }, b.id);
      })
    );
  }
  const history = el('ol');
  actions.append(
    button(
      'History',
      async () => {
        const entries = await result(
          db
            .from('booking_history')
            .select('status,created_at,manager_id')
            .eq('booking_id', b.id)
            .order('id')
        );
        history.replaceChildren(
          ...entries.map((h) =>
            el(
              'li',
              new Date(h.created_at).toLocaleString() +
                ' · ' +
                label(h.status) +
                (h.manager_id ? ' · assigned' : '')
            )
          )
        );
      },
      'ec-link'
    )
  );
  card.append(actions, history);
  return card;
}

async function load(success = '') {
  const token = ++version;
  notice('Loading bookings…');
  $('cards').replaceChildren();
  $('totals')?.remove();
  $('prev').disabled = $('next').disabled = true;
  $('stats').textContent = $('page').textContent = '';
  let query = db
    .from('bookings')
    .select(
      'id,package_id,name,email,phone,event_type,event_date,check_out,guest_count,status,manager_id,price_inr',
      { count: 'exact' }
    );
  if (customer) query = query.eq('user_id', user.id);
  if (view === 'manager') query = query.eq('manager_id', user.id);
  if ($('status').value) query = query.eq('status', $('status').value);
  if ($('search').value.trim()) query = query.ilike('name', '%' + $('search').value.trim() + '%');
  if ($('service').value)
    query = query.in(
      'package_id',
      [...packages.values()].filter((p) => p.service === $('service').value).map((p) => p.id)
    );
  const [bookings, totals] = await Promise.all([
    query
      .order('created_at', { ascending: false })
      .order('id')
      .range(page * size, (page + 1) * size - 1),
    customer ? [] : result(db.rpc('booking_totals')),
  ]);
  const { data, error, count } = bookings;
  if (token !== version) return;
  if (error) throw error;
  if (!data.length && page > 0) {
    page = 0;
    return load(success);
  }
  $('stats').textContent = count + ' matching bookings';
  if (!customer) {
    const summary = el('div', null, 'ec-controls');
    summary.append(el('strong', 'All bookings'));
    for (const state of Object.keys(transitions)) {
      const total = totals.find((row) => row.state === state)?.total || 0;
      summary.append(el('span', label(state) + ' ' + total, 'ec-tag'));
    }
    $('stats').after(summary);
    summary.id = 'totals';
  }
  $('prev').disabled = page === 0;
  $('next').disabled = (page + 1) * size >= count;
  $('page').textContent = 'Page ' + (page + 1);
  if (!data.length) $('cards').append(el('p', 'No matching bookings.'));
  else $('cards').append(...data.map(render));
  notice(success);
}

async function staff() {
  managers = await result(
    db.from('profiles').select('id,full_name').eq('role', 'manager').order('full_name')
  );
}
function bind(id, action) {
  $(id).onsubmit = async (event) => {
    event.preventDefault();
    const submit = $(id).querySelector('button');
    submit.disabled = true;
    try {
      await action();
    } catch (error) {
      report(error);
    } finally {
      submit.disabled = false;
    }
  };
}

function adminTools() {
  bind('roles', async () => {
    const id = $('person').value.toLowerCase();
    if (!confirm('Set ' + id + ' to ' + $('role').value + '?')) return;
    await result(db.rpc('set_staff_role', { p_user: id, p_role: $('role').value }));
    await staff();
    await load('Role updated.');
  });
  for (const p of packages.values()) addOption('item', p.id, p.name);
  $('item').onchange = () => {
    const p = packages.get($('item').value);
    $('price').value = p.price_inr ?? '';
    $('price').disabled = p.price_inr == null;
    $('inventory').value = p.inventory ?? '';
    $('inventory').disabled = p.service !== 'rooms';
    $('active').checked = p.active;
  };
  $('item').onchange();
  bind('catalog', async () => {
    const id = $('item').value;
    const values = { active: $('active').checked };
    if (!$('price').disabled) values.price_inr = Number($('price').value);
    if (!$('inventory').disabled) values.inventory = Number($('inventory').value);
    const updated = await result(
      db.from('packages').update(values).eq('id', id).select('id,active,inventory,price_inr').single()
    );
    Object.assign(packages.get(id), updated);
    notice('Package saved.');
    $('notice').scrollIntoView();
  });
}

guard(customer ? null : view, async (profile) => {
  user = profile;
  const items = await result(
    db.from('packages').select('id,service,name,price_inr,unit,inventory,active').order('name')
  );
  packages = new Map(items.map((item) => [item.id, item]));
  for (const service of new Set(items.map((item) => item.service)))
    addOption('service', service, label(service));
  for (const status of Object.keys(transitions)) addOption('status', status, label(status));
  if (admin) {
    await staff();
    adminTools();
  }
  bind('filters', () => {
    page = 0;
    return load();
  });
  for (const id of ['status', 'service']) $(id).onchange = () => $('filters').requestSubmit();
  for (const [id, delta] of [
    ['prev', -1],
    ['next', 1],
  ])
    $(id).onclick = () => {
      page += delta;
      load().catch((error) => report(error));
    };
  await load();
});
