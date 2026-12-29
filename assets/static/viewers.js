const form = document.querySelector('#viewer-form');
const email = document.querySelector('#viewer-email');
const list = document.querySelector('#viewer-list');
const status = document.querySelector('#viewer-status');
const add = document.querySelector('#add-viewer');
const linkField = document.querySelector('#private-link');
const linkLabel = document.querySelector('#private-link-label');
const copy = document.querySelector('#copy-results');
copy.hidden = true;

async function issueLink(address, role) {
  const response = await fetch('/api/viewer-links', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: address, role }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not create the private link.');
  linkField.value = data.link;
  linkLabel.hidden = false;
  copy.hidden = false;
  render(data.viewers);
  status.textContent = 'Private link ready. Copy it and send it to this person.';
}

async function request(method = 'GET', address) {
  const response = await fetch('/api/viewers', address ? {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: address }),
  } : undefined);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Staff access could not be updated.');
  return data.viewers;
}

function render(viewers) {
  list.replaceChildren(...viewers.map(({ email: address, role }) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = address + (role === 'counter' ? ' · Vote counter' : ' · Results viewer');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + address);
    remove.addEventListener('click', async () => {
      remove.disabled = true;
      try {
        render(await request('DELETE', address));
        linkField.value = '';
        linkLabel.hidden = true;
        copy.hidden = true;
        status.textContent = 'Staff access removed.';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        remove.disabled = false;
      }
    });
    row.append(label);
    const replace = document.createElement('button');
    replace.type = 'button';
    replace.textContent = 'New link';
    replace.setAttribute('aria-label', 'Create a new link for ' + address);
    replace.addEventListener('click', async () => {
      if (!window.confirm('Create a new link and invalidate the previous link for this person?')) return;
      replace.disabled = true;
      try { await issueLink(address, role); } catch (error) { status.textContent = error.message; }
      finally { replace.disabled = false; }
    });
    row.append(replace);
    row.append(remove);
    return row;
  }));
}

document.addEventListener('owner-results-ready', async () => {
  try { render(await request()); } catch (error) { status.textContent = error.message; }
}, { once: true });

form.addEventListener('submit', async event => {
  event.preventDefault();
  add.disabled = true;
  try {
    await issueLink(email.value, document.querySelector('#staff-role').value);
    email.value = '';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    add.disabled = false;
  }
});

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(linkField.value);
    status.textContent = 'Private link copied.';
  } catch {
    linkField.focus();
    linkField.select();
  }
});

const closeAccess = document.querySelector('#results-sign-out');
closeAccess.hidden = false;
closeAccess.addEventListener('click', async () => {
  const res = await fetch('/api/results-sign-out', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  if (res.ok) location.reload();
});
