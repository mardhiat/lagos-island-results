const owner = location.pathname === '/owner';
const token = new URLSearchParams(location.hash.slice(1)).get('access');
const form = document.querySelector('#access-form');
const input = document.querySelector('#access-value');
const submit = document.querySelector('#access-submit');
const status = document.querySelector('#status');

form.hidden = !owner && !token;
if (owner) {
  document.querySelector('#access-title').textContent = 'Owner dashboard';
  document.querySelector('#access-description').textContent = 'Enter your private owner access key.';
  document.querySelector('#access-label').textContent = 'Owner access key';
  input.type = 'password';
  input.autocomplete = 'current-password';
  submit.textContent = 'Open dashboard';
} else if (token) {
  document.querySelector('#access-description').textContent = 'Enter the email address assigned to this link.';
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  status.textContent = 'Checking access…';
  try {
    const response = await fetch(owner ? '/api/owner-access' : '/api/viewer-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(owner ? { key: input.value } : { email: input.value, token }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Access could not be checked.');
    location.replace(result.destination);
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});
