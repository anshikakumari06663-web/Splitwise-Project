// ---------- State + persistence ----------
let state = JSON.parse(localStorage.getItem('splitwise')) || { friends: [], expenses: [] };

const $ = id => document.getElementById(id);
const save = () => localStorage.setItem('splitwise', JSON.stringify(state));
const rupees = paise => '₹' + (paise / 100).toFixed(2);

// ---------- Actions ----------
function addFriend() {
  const name = $('friendName').value.trim();
  if (!name) return alert('Enter a name');
  if (state.friends.some(f => f.toLowerCase() === name.toLowerCase())) {
    return alert('That friend is already added');
  }
  state.friends.push(name);
  $('friendName').value = '';
  save();
  render();
}

function addExpense() {
  const desc = $('desc').value.trim();
  const amount = Math.round(parseFloat($('amount').value) * 100); // store as paise
  const paidBy = $('paidBy').value;
  const participants = [...document.querySelectorAll('#participants input:checked')].map(c => c.value);

  if (!desc) return alert('Enter a description');
  if (!(amount > 0)) return alert('Enter an amount greater than 0');
  if (!paidBy) return alert('Add a friend first and choose who paid');
  if (participants.length === 0) return alert('Select at least one person to split with');

  state.expenses.push({ id: Date.now(), desc, amount, paidBy, participants });
  $('desc').value = '';
  $('amount').value = '';
  save();
  render();
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter(e => e.id !== id);
  save();
  render();
}

// ---------- Calculations ----------
function getBalances() {
  const bal = {};
  state.friends.forEach(f => (bal[f] = 0));

  for (const e of state.expenses) {
    const n = e.participants.length;
    const share = Math.floor(e.amount / n);
    let remainder = e.amount - share * n; // leftover paise
    bal[e.paidBy] += e.amount;
    e.participants.forEach(p => {
      bal[p] -= share + (remainder-- > 0 ? 1 : 0);
    });
  }
  return bal;
}

function settle(balances) {
  const creditors = [];
  const debtors = [];
  const payments = [];

  for (const [name, amt] of Object.entries(balances)) {
    if (amt > 0) creditors.push({ name, amt });
    else if (amt < 0) debtors.push({ name, amt: -amt });
  }

  while (creditors.length && debtors.length) {
    creditors.sort((a, b) => b.amt - a.amt);
    debtors.sort((a, b) => b.amt - a.amt);
    const c = creditors[0];
    const d = debtors[0];
    const pay = Math.min(c.amt, d.amt);
    payments.push({ from: d.name, to: c.name, amount: pay });
    c.amt -= pay;
    d.amt -= pay;
    if (c.amt === 0) creditors.shift();
    if (d.amt === 0) debtors.shift();
  }
  return payments;
}

// ---------- Rendering ----------
function makeLi(text, className) {
  const li = document.createElement('li');
  const span = document.createElement('span');
  span.textContent = text;
  if (className) span.className = className;
  li.appendChild(span);
  return li;
}

function render() {
  // remember current selections before rebuilding
  const oldBoxes = [...document.querySelectorAll('#participants input')];
  const known = new Set(oldBoxes.map(c => c.value));
  const checked = new Set(oldBoxes.filter(c => c.checked).map(c => c.value));
  const oldPaidBy = $('paidBy').value;

  // friends
  const friendList = $('friendList');
  friendList.innerHTML = '';
  if (state.friends.length === 0) friendList.appendChild(makeLi('No friends yet', 'empty'));
  state.friends.forEach(f => friendList.appendChild(makeLi(f)));

  // paid-by dropdown
  const paidBy = $('paidBy');
  paidBy.innerHTML = '';
  state.friends.forEach(f => {
    const opt = document.createElement('option');
    opt.value = f;
    opt.textContent = f;
    paidBy.appendChild(opt);
  });
  if (state.friends.includes(oldPaidBy)) paidBy.value = oldPaidBy;

  // participant checkboxes (new friends are ticked by default)
  const parts = $('participants');
  parts.innerHTML = '';
  state.friends.forEach(f => {
    const label = document.createElement('label');
    label.className = 'chk';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = f;
    box.checked = !known.has(f) || checked.has(f);
    label.appendChild(box);
    label.appendChild(document.createTextNode(f));
    parts.appendChild(label);
  });

  // balances
  const balances = getBalances();
  const balList = $('balances');
  balList.innerHTML = '';
  if (state.friends.length === 0) balList.appendChild(makeLi('Nothing to show', 'empty'));
  for (const [name, amt] of Object.entries(balances)) {
    if (amt > 0) balList.appendChild(makeLi(`${name} is owed ${rupees(amt)}`, 'owed'));
    else if (amt < 0) balList.appendChild(makeLi(`${name} owes ${rupees(-amt)}`, 'owes'));
    else balList.appendChild(makeLi(`${name} is settled up`, 'empty'));
  }

  // settlements
  const setList = $('settlements');
  setList.innerHTML = '';
  const payments = settle(balances);
  if (payments.length === 0) setList.appendChild(makeLi('All settled!', 'empty'));
  payments.forEach(p => setList.appendChild(makeLi(`${p.from} pays ${p.to} ${rupees(p.amount)}`)));

  // expense history
  const expList = $('expenseList');
  expList.innerHTML = '';
  if (state.expenses.length === 0) expList.appendChild(makeLi('No expenses yet', 'empty'));
  state.expenses.forEach(e => {
    const li = makeLi(`${e.desc} - ${rupees(e.amount)} paid by ${e.paidBy} (split: ${e.participants.join(', ')})`);
    const btn = document.createElement('button');
    btn.textContent = 'Delete';
    btn.className = 'del';
    btn.addEventListener('click', () => deleteExpense(e.id));
    li.appendChild(btn);
    expList.appendChild(li);
  });
}

// ---------- Wire up ----------
$('addFriendBtn').addEventListener('click', addFriend);
$('addExpenseBtn').addEventListener('click', addExpense);
$('friendName').addEventListener('keydown', e => { if (e.key === 'Enter') addFriend(); });

render(); // shows saved data after refresh