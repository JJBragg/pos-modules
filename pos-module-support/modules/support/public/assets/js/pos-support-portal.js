// The customer portal's message box: files are read in the browser and posted
// as base64, like the desk's composer (pos-support-ticket.js), 10 MB in all,
// and a form is sent once. Without this script the text still sends.
(function () {
  const form = document.querySelector('[data-portal-compose]');
  if (!form) return;

  const MAX_BYTES = 10 * 1024 * 1024;
  const MAX_FILES = 20;
  const input = form.querySelector('[data-portal-files]');
  const list = form.querySelector('[data-portal-files-list]');
  const holder = form.querySelector('[data-portal-files-fields]');
  const error = form.querySelector('[data-portal-files-error]');
  const send = form.querySelector('[data-portal-send]');
  const sendLabel = form.querySelector('[data-portal-send-label]');
  let attached = [];
  let reading = Promise.resolve();
  let readFailed = false;
  let submitting = false;

  form.querySelectorAll('[data-portal-attach]').forEach((el) => { el.hidden = false; });

  const say = (message) => {
    error.textContent = message || '';
    error.hidden = !message;
  };
  const read = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const hidden = (name, value) => {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    return field;
  };
  const draw = () => {
    holder.textContent = '';
    list.textContent = '';
    attached.forEach((entry) => {
      holder.append(
        hidden('attachments[][filename]', entry.file.name),
        hidden('attachments[][content_type]', entry.file.type || 'application/octet-stream'),
        hidden('attachments[][content_base64]', entry.content),
      );
      const chip = document.createElement('span');
      chip.className = 'pos-support-chip';
      chip.textContent = entry.file.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'pos-support-chip-remove';
      remove.setAttribute('aria-label', `${form.dataset.removeFile} ${entry.file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        attached = attached.filter((other) => other !== entry);
        say('');
        draw();
        input.focus();
      });
      chip.append(remove);
      list.append(chip);
    });
  };

  input.addEventListener('change', () => {
    const chosen = Array.from(input.files);
    input.value = '';
    say('');
    readFailed = false;
    reading = reading.then(async () => {
      const total = attached.reduce((sum, entry) => sum + entry.file.size, 0) + chosen.reduce((sum, file) => sum + file.size, 0);
      if (total > MAX_BYTES || attached.length + chosen.length > MAX_FILES) {
        say(form.dataset.tooLarge);
        return;
      }
      for (const file of chosen) {
        // an empty file has nothing to send
        if (file.size > 0) attached.push({ file, content: await read(file) });
      }
      draw();
    }).catch(() => {
      readFailed = true;
      say(form.dataset.unreadable);
      draw();
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    submitting = true;
    send.disabled = true;
    const label = sendLabel.textContent;
    sendLabel.textContent = form.dataset.sending;
    await reading;
    if (readFailed) {
      // nothing is dropped silently: the customer sees why and sends again
      readFailed = false;
      submitting = false;
      send.disabled = false;
      sendLabel.textContent = label;
      return;
    }
    HTMLFormElement.prototype.submit.call(form);
  });

  // back from the next page: the browser may show this one as it was left
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) window.location.reload();
  });
})();
