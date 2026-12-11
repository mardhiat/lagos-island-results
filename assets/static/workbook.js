const source = document.querySelector('#results-source');
const tabs = document.querySelector('#sheet-tabs');
const table = document.querySelector('#worksheet');
const title = document.querySelector('#sheet-title');
const status = document.querySelector('#workbook-status');
const number = new Intl.NumberFormat('en-NG');
const finalSheet = 'Final Results';
let sheet = finalSheet;
let workbook;
let lastSnapshot = '';
let requestVersion = 0;
source.value = new URL(location.href).searchParams.get('source') === 'ballots' ? 'ballots' : 'reports';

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
  const { wards, units, parties, reports } = workbook;
  const zeros = () => parties.map(() => 0);
  const sum = scores => scores.reduce((total, value) => total + value, 0);
  let rows;
  if (sheet === finalSheet) {
    const totals = new Map(wards.map(ward => [ward, zeros()]));
    for (const { ward, scores } of reports) {
      scores.forEach((score, index) => { totals.get(ward)[index] += score; });
    }
    rows = wards.map(ward => [ward, ...totals.get(ward), sum(totals.get(ward))]);
  } else {
    const byUnit = new Map(reports.filter(report => report.ward === sheet).map(report => [report.unit, report.scores]));
    rows = units.map(unit => {
      const scores = byUnit.get(unit);
      return scores ? [unit, ...scores, sum(scores)] : [unit, ...parties.map(() => ''), ''];
    });
  }
  const grand = zeros();
  for (const row of rows) {
    parties.forEach((_, index) => { grand[index] += row[index + 1] || 0; });
  }
  const total = makeRow([sheet === finalSheet ? 'Constituency total' : 'Ward total', ...grand, sum(grand)]);
  total.className = 'total-row';
  table.tHead.replaceChildren(makeRow([sheet === finalSheet ? 'Ward' : 'Polling unit', ...parties, 'Total votes'], true));
  table.tBodies[0].replaceChildren(...rows.map(row => makeRow(row)), total);
  title.textContent = sheet;
  for (const button of tabs.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.textContent === sheet));
  }
}

async function refresh() {
  const version = ++requestVersion;
  try {
    const response = await fetch('/api/workbook?source=' + source.value, { cache: 'no-store' });
    if (version !== requestVersion) return;
    if (response.status === 401 || response.status === 403) {
      workbook = undefined;
      lastSnapshot = '';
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
    const snapshot = JSON.stringify(data);
    if (snapshot !== lastSnapshot) {
      lastSnapshot = snapshot;
      if (!workbook) {
        tabs.replaceChildren(...[...data.wards, finalSheet].map(name => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = name;
          button.addEventListener('click', () => { sheet = name; render(); });
          return button;
        }));
      }
      workbook = data;
      render();
    }
    document.querySelector('#viewer-access').hidden = !data.canManageViewers;
    if (data.canManageViewers) document.dispatchEvent(new Event('owner-results-ready'));
    status.textContent = 'Live results refresh every 5 seconds.';
  } catch {
    if (version === requestVersion) status.textContent = 'Could not refresh results. Retrying…';
  }
}

source.addEventListener('change', () => {
  const url = new URL(location.href);
  if (source.value === 'ballots') url.searchParams.set('source', 'ballots');
  else url.searchParams.delete('source');
  history.replaceState(null, '', url);
  lastSnapshot = '';
  table.tBodies[0].replaceChildren();
  status.textContent = 'Loading results…';
  void refresh();
});
void refresh();
setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
