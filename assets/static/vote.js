const get = name => document.getElementById(name);
const gate = get('phone-form');
const ballot = get('vote-form');
const phone = get('phone');
const ward = get('ward');
const unit = get('unit');
const status = get('status');
let acceptedPhone = '';
let busy = false;
let open = false;

function message(text, error = false) {
  status.textContent = text;
  status.toggleAttribute('data-error', error);
}

function controls() {
  phone.disabled = !open || busy;
  get('continue').disabled = !open || busy;
  ballot.hidden = !acceptedPhone;
  get('ballot-fields').disabled = !acceptedPhone || busy;
  unit.disabled = !ward.value;
}

async function post(url, body) {
  const response = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request unsuccessful.'), { status: response.status });
}

phone.addEventListener('input', () => {
  acceptedPhone = '';
  ballot.reset();
  controls();
  message('');
});
ward.addEventListener('change', () => { unit.value = ''; controls(); });

gate.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !open) return;
  const number = phone.value;
  acceptedPhone = '';
  busy = true;
  controls();
  message('Checking your phone number…');
  try {
    await post('/api/vote/access', { phone: number });
    acceptedPhone = number;
    message('Select your ward, polling unit and one party.');
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    controls();
    if (acceptedPhone) ward.focus();
  }
});

ballot.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !acceptedPhone) return;
  const payload = { phone: acceptedPhone, ward: ward.value, unit: unit.value,
    party: ballot.querySelector('input[name="party"]:checked')?.value };
  busy = true;
  controls();
  message('Submitting your vote…');
  try {
    await post('/api/vote/cast', payload);
    open = false;
    acceptedPhone = '';
    gate.reset();
    ballot.reset();
    message('Your vote was recorded.');
  } catch (error) {
    if (error.status === 409) acceptedPhone = '';
    message(error.message, true);
  } finally {
    busy = false;
    controls();
  }
});

try {
  const response = await fetch('/api/options');
  if (!response.ok) throw new Error();
  const data = await response.json();
  data.wards.forEach(value => ward.add(new Option(value, value)));
  data.units.forEach(value => unit.add(new Option(value, value)));
  for (const value of data.parties) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    Object.assign(input, { type: 'radio', name: 'party', value, required: true });
    label.append(input, document.createTextNode(value));
    get('party-choices').append(label);
  }
  open = data.votingOpen;
  controls();
  message(open ? '' : 'Voting is closed.');
} catch {
  message('Unable to load voting. Refresh to try again.', true);
}
