const tabs = document.querySelector('#sheet-tabs');
const table = document.querySelector('#worksheet');
const title = document.querySelector('#sheet-title');
const status = document.querySelector('#workbook-status');
const number = new Intl.NumberFormat('en-NG');
const finalSheet = 'Final Results';
let sheet = finalSheet;
let workbook;
let fileVersion;
let requestVersion = 0;

function makeRow(values, heading = false) {
  const tr = document.createElement('tr');
  values.forEach((value, index) => {
    const cell = document.createElement(heading || index === 0 ? 'th' : 'td');
    if (heading || index === 0) cell.scope = heading ? 'col' : 'row';
    cell.textContent = typeof value === 'number' ? number.format(value) : value;
    tr.append(cell);
  });
  return tr;
}

function render() {
  if (!workbook) return;
  const { rows } = workbook.find(item => item.name === sheet);
  const total = makeRow(rows.at(-1));
  total.className = 'total-row';
  table.tHead.replaceChildren(makeRow(rows[0], true));
  table.tBodies[0].replaceChildren(...rows.slice(1, -1).map(row => makeRow(row)), total);
  title.textContent = sheet;
  for (const button of tabs.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.textContent === sheet));
  }
}

const historyPanel = document.querySelector('#history');
const entries = document.querySelector('#entries');
const historyStatus = document.querySelector('#history-status');
const time = value => new Date(value).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' });

function renderHistory(history, parties) {
  historyPanel.hidden = false;
  entries.replaceChildren();
  if (!history.length) entries.textContent = 'No submissions yet.';
  for (const entry of history) {
    const item = document.createElement('article');
    const heading = document.createElement('h3');
    heading.textContent = 'Ward ' + entry.ward + ' · Unit ' + entry.unit + (entry.removed_at ? ' · Removed' : '');
    const details = document.createElement('p');
    details.textContent = [entry.first_name, entry.surname, entry.phone].filter(Boolean).join(' · ') +
      ' · ' + time(entry.updated_at);
    const scores = document.createElement('p');
    scores.textContent = parties.map((party, i) => party + ' ' + number.format(entry.scores[i])).join(' · ');
    item.append(heading, details, scores);
    if (entry.removed_at) {
      const removal = document.createElement('p');
      removal.textContent = 'Removed by ' + entry.removed_by + ' · ' + time(entry.removed_at);
      item.append(removal);
    } else {
      const button = document.createElement('button');
      button.textContent = 'Remove entry';
      button.addEventListener('click', async () => {
        if (!confirm('Remove the scores for ward ' + entry.ward + ', unit ' + entry.unit + ' and reopen this unit?')) return;
        button.disabled = true;
        try {
          const response = await fetch('/api/submissions', {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: entry.id }),
          });
          const result = await response.json();
          historyStatus.textContent = response.ok ? 'Entry removed. The unit is open for a new submission.' : result.error;
          await refresh();
        } catch {
          historyStatus.textContent = 'Check the submission history before trying again.';
        } finally {
          button.disabled = false;
        }
      });
      item.append(button);
    }
    entries.append(item);
  }
}

async function refresh() {
  const version = ++requestVersion;
  try {
    const url = new URL('/api/workbook', location.origin);
    if (fileVersion !== undefined) url.searchParams.set('version', fileVersion);
    const response = await fetch(url, { cache: 'no-store' });
    if (version !== requestVersion) return;
    if (response.status === 401 || response.status === 403) {
      historyPanel.hidden = true;
      entries.replaceChildren();
      workbook = undefined;
      fileVersion = undefined;
      tabs.replaceChildren();
      table.tHead.replaceChildren();
      table.tBodies[0].replaceChildren();
      document.querySelector('#viewer-access').hidden = true;
      status.textContent = 'Your account no longer has access to these results.';
      return;
    }
    if (!response.ok) throw new Error('Results unavailable');
    const data = await response.json();
    if (version !== requestVersion) return;
    if (data.sheets) {
      if (!workbook) {
        tabs.replaceChildren(...data.sheets.map(({ name }) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = name;
          button.addEventListener('click', () => { sheet = name; render(); });
          return button;
        }));
      }
      renderHistory(data.history, data.parties);
      workbook = data.sheets;
      render();
      fileVersion = data.version;
    }
    document.querySelector('#viewer-access').hidden = !data.canManageViewers;
    if (data.canManageViewers) document.dispatchEvent(new Event('owner-results-ready'));
    status.textContent = 'Read-only Excel workbook · Refreshes every 5 seconds.';
  } catch {
    if (version === requestVersion) status.textContent = 'Could not refresh results. Retryingâ€¦';
  }
}

void refresh();
setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
