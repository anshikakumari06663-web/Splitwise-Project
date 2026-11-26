const KEY = 'expenseSplitter';
const $ = id => document.getElementById(id);
const rupees = p => '₹' + (p / 100).toFixed(2);

// ---------- State ----------
// store = { groups: [{ id, name, friends, expenses }], activeId }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.groups) && s.groups.length) return s;
    if (s && Array.isArray(s.friends) && Array.isArray(s.expenses)) {
      // migrate old single-group data
      const id = Date.now();
      return { groups: [{ id, name: 'My group', friends: s.friends, expenses: s.expenses }], activeId: id };
    }
  } catch (e) {}
  const id = Date.now();
  return { groups: [{ id, name: 'My group', friends: [], expenses: [] }], activeId: id };
}
let store = load();
// `state` always points at the active group
let state = store.groups.find(g => g.id === store.activeId) || store.groups[0];
const save = () => localStorage.setItem(KEY, JSON.stringify(store));
const showError = (id, msg) => { $(id).textContent = msg; };

// ---------- Actions ----------
function switchGroup(id) {
  store.activeId = id;
  state = store.groups.find(g => g.id === id);
  $('participants').innerHTML = '';   // so checkboxes reset for the new group
  showError('memberError', '');
  showError('expenseError', '');
  save(); render();
}

function addGroup() {
  const name = $('groupName').value.trim();
  showError('groupError', '');
  if (!name) return showError('groupError', 'Group name cannot be empty.');
  if (store.groups.some(g => g.name.toLowerCase() === name.toLowerCase()))
    return showError('groupError', 'A group with that name already exists.');
  const g = { id: Date.now(), name, friends: [], expenses: [] };
  store.groups.push(g);
  $('groupName').value = '';
  switchGroup(g.id);
}

function addFriend() {
  const name = $('friendName').value.trim();
  showError('memberError', '');
  if (!name) return showError('memberError', 'Name cannot be empty.');
  if (state.friends.some(f => f.toLowerCase() === name.toLowerCase()))
    return showError('memberError', 'That name is already in the group.');
  if (state.friends.length >= 10)
    return showError('memberError', 'A group can have at most 10 members.');
  state.friends.push(name);
  $('friendName').value = '';
  save(); render();
}

function removeFriend(name) {
  const used = state.expenses.some(e => e.paidBy === name || e.participants.includes(name));
  if (used) return showError('memberError', `${name} has expenses, so they can't be removed.`);
  state.friends = state.friends.filter(f => f !== name);
  showError('memberError', '');
  save(); render();
}

function addExpense() {
  showError('expenseError', '');
  const desc = $('desc').value.trim();
  const raw = $('amount').value.trim();
  const paidBy = $('paidBy').value;
  const participants = [...document.querySelectorAll('#participants input:checked')].map(c => c.value);

  if (state.friends.length < 2) return showError('expenseError', 'Add at least 2 members first.');
  if (!desc) return showError('expenseError', 'Enter a title.');
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0)
    return showError('expenseError', 'Amount must be a positive number with at most 2 decimals.');
  if (!paidBy) return showError('expenseError', 'Choose who paid.');
  if (participants.length === 0) return showError('expenseError', 'Select at least one person to split with.');

  state.expenses.push({ id: Date.now(), desc, amount: Math.round(Number(raw) * 100), paidBy, participants });
  $('desc').value = '';
  $('amount').value = '';
  save(); render();
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter(e => e.id !== id);
  save(); render();
}

// ---------- Calculations (all money in paise) ----------
function getSummary() {
  const s = {};
  state.friends.forEach(f => (s[f] = { paid: 0, share: 0 }));
  for (const e of state.expenses) {
    const n = e.participants.length;
    const base = Math.floor(e.amount / n);
    let rem = e.amount - base * n;           // leftover paise go to the first few people
    s[e.paidBy].paid += e.amount;
    e.participants.forEach(p => { s[p].share += base + (rem-- > 0 ? 1 : 0); });
  }
  return s;
}

// Greedy settle inside one zero-sum group: needs at most (size - 1) payments
function greedy(group) {
  const cr = group.filter(g => g.amt > 0).map(g => ({ ...g }));
  const db = group.filter(g => g.amt < 0).map(g => ({ name: g.name, amt: -g.amt }));
  const out = [];
  while (cr.length && db.length) {
    cr.sort((a, b) => b.amt - a.amt);
    db.sort((a, b) => b.amt - a.amt);
    const pay = Math.min(cr[0].amt, db[0].amt);
    out.push({ from: db[0].name, to: cr[0].name, amount: pay });
    cr[0].amt -= pay; db[0].amt -= pay;
    if (cr[0].amt === 0) cr.shift();
    if (db[0].amt === 0) db.shift();
  }
  return out;
}

// Exact minimum: split people into the MAX number of zero-sum groups (bitmask DP)
function minimalPayments(nets) {
  const names = Object.keys(nets).filter(n => nets[n] !== 0);
  const n = names.length;
  if (n === 0) return [];
  const amt = names.map(x => nets[x]);
  const size = 1 << n;
  const sum = new Array(size).fill(0);
  const dp = new Array(size).fill(0);
  const last = new Array(size).fill(-1);

  for (let mask = 1; mask < size; mask++) {
    let best = -1, bestBit = -1;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const prev = mask ^ (1 << i);
        sum[mask] = sum[prev] + amt[i];
        if (dp[prev] > best) { best = dp[prev]; bestBit = i; }
      }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
    last[mask] = bestBit;
  }

  // rebuild the ordering, then cut it wherever the running total hits zero
  const order = [];
  for (let mask = size - 1; mask; mask ^= 1 << last[mask]) order.push(last[mask]);
  order.reverse();

  const payments = [];
  let group = [], run = 0;
  for (const i of order) {
    group.push({ name: names[i], amt: amt[i] });
    run += amt[i];
    if (run === 0) { payments.push(...greedy(group)); group = []; }
  }
  return payments;
}

// ---------- Rendering ----------
function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function render() {
  // groups dropdown
  const gs = $('groupSelect');
  gs.innerHTML = '';
  store.groups.forEach(g => { const o = el('option', g.name); o.value = g.id; gs.appendChild(o); });
  gs.value = state.id;

  // keep current form selections
  const old = [...document.querySelectorAll('#participants input')];
  const known = new Set(old.map(c => c.value));
  const checked = new Set(old.filter(c => c.checked).map(c => c.value));
  const oldPaidBy = $('paidBy').value;

  // members
  $('memberCount').textContent = `(${state.friends.length}/10)`;
  const fl = $('friendList');
  fl.innerHTML = '';
  if (!state.friends.length) fl.appendChild(el('li', 'No members yet', 'muted'));
  state.friends.forEach(f => {
    const li = el('li');
    li.appendChild(el('span', f));
    const b = el('button', 'Remove', 'small danger');
    b.addEventListener('click', () => removeFriend(f));
    li.appendChild(b);
    fl.appendChild(li);
  });

  // paid by + participants
  const pb = $('paidBy');
  pb.innerHTML = '';
  state.friends.forEach(f => { const o = el('option', f); o.value = f; pb.appendChild(o); });
  if (state.friends.includes(oldPaidBy)) pb.value = oldPaidBy;

  const parts = $('participants');
  parts.innerHTML = '';
  state.friends.forEach(f => {
    const label = el('label', undefined, 'chip');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = f;
    box.checked = !known.has(f) || checked.has(f);
    label.appendChild(box);
    label.appendChild(document.createTextNode(f));
    parts.appendChild(label);
  });

  // balances table
  const summary = getSummary();
  const nets = {};
  const body = $('balanceBody');
  body.innerHTML = '';
  let total = 0;
  state.friends.forEach(f => {
    const { paid, share } = summary[f];
    const net = paid - share;
    nets[f] = net;
    total += net;
    const tr = el('tr');
    tr.appendChild(el('td', f));
    tr.appendChild(el('td', rupees(paid)));
    tr.appendChild(el('td', rupees(share)));
    const label = net > 0 ? `gets back ${rupees(net)}` : net < 0 ? `owes ${rupees(-net)}` : 'settled';
    tr.appendChild(el('td', label, net > 0 ? 'pos' : net < 0 ? 'neg' : 'muted'));
    body.appendChild(tr);
  });
  $('netTotal').textContent = state.friends.length ? `Net total: ${rupees(total)}` : '';

  // settle up
  const sl = $('settlements');
  sl.innerHTML = '';
  const payments = minimalPayments(nets);
  if (!payments.length) sl.appendChild(el('li', 'Everyone is settled up', 'muted'));
  payments.forEach(p => sl.appendChild(el('li', `${p.from} pays ${p.to} ${rupees(p.amount)}`)));

  // expenses, newest first
  const ul = $('expenseList');
  ul.innerHTML = '';
  if (!state.expenses.length) ul.appendChild(el('li', 'No expenses yet', 'muted'));
  [...state.expenses].reverse().forEach(e => {
    const li = el('li');
    const info = el('div');
    info.appendChild(el('strong', `${e.desc} · ${rupees(e.amount)}`));
    info.appendChild(el('div', `Paid by ${e.paidBy} · Split: ${e.participants.join(', ')}`, 'muted'));
    li.appendChild(info);
    const b = el('button', 'Delete', 'small danger');
    b.addEventListener('click', () => deleteExpense(e.id));
    li.appendChild(b);
    ul.appendChild(li);
  });
}

// ---------- Wire up ----------
$('addGroupBtn').addEventListener('click', addGroup);
$('groupName').addEventListener('keydown', e => { if (e.key === 'Enter') addGroup(); });
$('groupSelect').addEventListener('change', () => switchGroup(Number($('groupSelect').value)));

let delArmed = false;
$('deleteGroupBtn').addEventListener('click', () => {
  const btn = $('deleteGroupBtn');
  showError('groupError', '');
  if (store.groups.length === 1) return showError('groupError', 'You need at least one group.');
  if (!delArmed) {
    delArmed = true;
    btn.textContent = 'Click again to confirm';
    setTimeout(() => { delArmed = false; btn.textContent = 'Delete this group'; }, 3000);
    return;
  }
  delArmed = false;
  btn.textContent = 'Delete this group';
  store.groups = store.groups.filter(g => g.id !== state.id);
  switchGroup(store.groups[0].id);
});

$('addFriendBtn').addEventListener('click', addFriend);
$('friendName').addEventListener('keydown', e => { if (e.key === 'Enter') addFriend(); });
$('addExpenseBtn').addEventListener('click', addExpense);

let armed = false;
$('resetBtn').addEventListener('click', () => {
  const btn = $('resetBtn');
  if (!armed) {
    armed = true;
    btn.textContent = 'Click again to confirm';
    setTimeout(() => { armed = false; btn.textContent = 'Reset group'; }, 3000);
    return;
  }
  armed = false;
  btn.textContent = 'Reset group';
  state.friends = [];
  state.expenses = [];
  save(); render();
});

render();