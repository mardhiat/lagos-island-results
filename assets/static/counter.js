const form = document.querySelector('#counter-form');
const button = form.querySelector('button');
form.addEventListener('submit', async event => {
  event.preventDefault();
  button.disabled = true;
  try {
    const response = await fetch('/api/counter-access', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    location.replace('/');
  } catch (error) {
    document.querySelector('#status').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
