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

async function refresh() {
  const version = ++requestVersion;
  try {
    const url = new URL('/api/workbook', location.origin);
    if (fileVersion !== undefined) url.searchParams.set('version', fileVersion);
    const response = await fetch(url, { cache: 'no-store' });
    if (version !== requestVersion) return;
    if (response.status === 401 || response.status === 403) {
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
