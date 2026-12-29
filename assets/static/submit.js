const get = id => document.getElementById(id);
const ward = get('ward');
const unit = get('unit');
const fields = get('scores');
const grid = get('score-grid');
const save = get('save');
const status = get('status');
get('close-access').addEventListener('click', async () => {
  const response = await fetch('/api/results-sign-out', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  if (response.ok) location.replace('/');
});

const inputs = [];
let busy = false;

function message(text, error = false) {
  status.textContent = text;
  status.toggleAttribute('data-error', error);
}

function controls() {
  ward.disabled = busy;
  unit.disabled = busy || !ward.value;
  fields.disabled = busy || !unit.value;
  save.disabled = busy || !unit.value;
}

function clearScores() {
  for (const input of inputs) input.value = '';
}

ward.addEventListener('change', () => {
  unit.value = '';
  clearScores();
  controls();
  message('Select a polling unit.');
});
unit.addEventListener('change', () => {
  clearScores();
  controls();
  message('');
});

get('score-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const payload = { ward: ward.value, unit: unit.value, scores: inputs.map(input => input.valueAsNumber) };
  const total = payload.scores.reduce((sum, score) => sum + score, 0);
  if (!window.confirm('Submit ' + total + ' votes for ward ' + payload.ward + ', unit ' + payload.unit +
      '? You can only submit this unit once.')) return;
  busy = true;
  controls();
  message('Submitting scores…');
  try {
    const response = await fetch('/api/submit', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to submit scores.');
    clearScores();
    unit.value = '';
    message('Scores submitted for ward ' + payload.ward + ', unit ' + payload.unit + '.');
  } catch (error) {
    message(error.message || 'Unable to submit scores.', true);
  } finally {
    busy = false;
    controls();
  }
});

try {
  const response = await fetch('/api/options');
  if (!response.ok) throw new Error('Options unavailable');
  const options = await response.json();
  options.wards.forEach(value => ward.add(new Option(value, value)));
  options.units.forEach(value => unit.add(new Option(value, value)));
  for (const party of options.parties) {
    const label = document.createElement('label');
    label.textContent = party;
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', inputMode: 'numeric', min: 0, max: 999999999, step: 1, required: true });
    inputs.push(input);
    label.append(input);
    grid.append(label);
  }
  controls();
  message('Select a ward to begin.');
} catch {
  message('Unable to load polling units. Refresh to try again.', true);
}
