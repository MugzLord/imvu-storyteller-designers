const log = (text, cls) => { const line = document.createElement('div'); line.textContent = text; if (cls) line.className = cls; document.getElementById('log').appendChild(line); };
const step = async (body) => {
  const response = await fetch('/api/vh/move', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
  return data;
};
document.getElementById('go').onclick = async (event) => {
  const button = event.target;
  button.disabled = true;
  document.getElementById('log').textContent = '';
  try {
    const { tables } = await step({ step: 'begin', token: document.getElementById('code').value });
    for (const name of tables) {
      let offset = 0, total = 0;
      while (offset !== null) { const result = await step({ step: 'table', name, offset }); total += result.count; offset = result.next; }
      log(`✓ ${name}: ${total}`);
    }
    const { keys } = await step({ step: 'blobs' });
    let n = 0;
    for (const key of keys) { await step({ step: 'blob', key }); n++; if (n % 5 === 0 || n === keys.length) log(`✓ images: ${n} of ${keys.length}`); }
    if (!keys.length) log('✓ images: none');
    await step({ step: 'volunteers' });
    log('✓ volunteer profile photos');
    await step({ step: 'finish' });
    log('All done! You can close this page.', 'done');
  } catch (error) {
    log('Stopped: ' + error.message + ' (you can tap Start again)', 'err');
    button.disabled = false;
  }
};
