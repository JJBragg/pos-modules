// Ticket composer (05 §3): the email reply and internal note parts (add and
// remove), the submit label that says what happens, Add CC, saved replies,
// attachments, @mentions, the sending state, Ctrl/⌘+Enter and the
// unsaved-draft warning. Without this script both parts show and an empty
// one is skipped by the server.
// Files are read in the browser and posted as base64 (decision-9: outbound
// attachments, option A), capped at 10 MB in total.
(function () {
  const form = document.querySelector('[data-support-composer]');
  if (!form) return;

  const MAX_BYTES = 10 * 1024 * 1024;
  const body = form.querySelector('textarea[name="body"]');
  const note = form.querySelector('textarea[name="note"]');
  const replyOnly = form.querySelectorAll('[data-support-reply-only]');
  const send = form.querySelector('[data-support-send]');
  const sendLabel = form.querySelector('[data-support-send-label]');
  const thenStatus = form.querySelector('select[name="then_status"]');
  let reading = Promise.resolve();
  let submitting = false;

  // --- parts: each is open (its field is posted) or closed (an add button) ---
  const parts = {};
  form.querySelectorAll('[data-support-part]').forEach((el) => {
    const name = el.dataset.supportPart;
    parts[name] = {
      el,
      field: el.querySelector('textarea'),
      add: form.querySelector(`[data-support-part-add="${name}"]`),
      remove: el.querySelector('[data-support-part-remove]'),
    };
  });
  const isOpen = (name) => Boolean(parts[name]) && !parts[name].el.hidden;

  // The email is part of the submit when its part is open and has text. With
  // a note open, an empty reply is left out (the server does the same), so
  // the label, the status and the files follow the text, not the open part.
  const replyCounts = () => isOpen('reply') && (!isOpen('note') || body.value.trim() !== '');

  // "Then set status" starts on the server's choice for a reply; a note on its
  // own keeps the status unless the agent picks one (the server checks
  // then_status_picked too)
  const statusDefault = thenStatus ? thenStatus.value : '';
  const pickedField = form.querySelector('[data-support-status-picked]');
  let statusPicked = false;
  if (thenStatus) {
    thenStatus.addEventListener('change', () => {
      statusPicked = true;
      if (pickedField) pickedField.value = '1';
    });
  }

  const labelFor = () => {
    const reply = replyCounts();
    const withNote = isOpen('note');
    if (reply && withNote) return form.dataset.labelBoth;
    if (reply) return form.dataset.labelReply;
    if (withNote) return form.dataset.labelNote;
    return form.dataset.labelNone;
  };
  const sync = () => {
    const reply = isOpen('reply');
    replyOnly.forEach((el) => { el.hidden = !reply; });
    if (!submitting) {
      if (sendLabel) sendLabel.textContent = labelFor();
      send.disabled = !reply && !isOpen('note');
    }
    if (thenStatus && !statusPicked) thenStatus.value = replyCounts() ? statusDefault : '';
  };
  if (body) body.addEventListener('input', sync);
  const setOpen = (name, open, focus) => {
    const part = parts[name];
    if (!part) return;
    part.el.hidden = !open;
    // a closed part keeps its text but is not posted
    part.field.disabled = !open;
    if (part.add) part.add.hidden = open;
    sync();
    if (focus) (open ? part.field : part.add).focus();
  };
  Object.entries(parts).forEach(([name, part]) => {
    if (part.remove) {
      part.remove.hidden = false;
      part.remove.addEventListener('click', () => setOpen(name, false, true));
    }
    if (part.add) part.add.addEventListener('click', () => setOpen(name, true, true));
  });
  const nojs = form.querySelector('[data-support-nojs]');
  if (nojs) nojs.hidden = true;

  // a draft kept across the reload after a department change
  ['body', 'note'].forEach((name) => {
    const field = form.querySelector(`textarea[name="${name}"]`);
    const key = `pos-support-draft:${name}:${window.location.pathname}`;
    try {
      const draft = window.sessionStorage.getItem(key);
      if (field && draft && field.value.trim() === '') field.value = draft;
      window.sessionStorage.removeItem(key);
    } catch (error) { /* storage unavailable */ }
  });
  Object.entries(parts).forEach(([name, part]) => {
    setOpen(name, part.el.dataset.supportOpen === 'true' || part.field.value.trim() !== '', false);
  });

  // --- Add CC: the row shows when the ticket has CCs or the agent asks for it ---
  const ccRow = form.querySelector('[data-support-cc-row]');
  const addCc = form.querySelector('[data-support-add-cc]');
  if (ccRow && addCc) {
    const cc = ccRow.querySelector('input');
    if (cc && cc.value.trim() === '') {
      ccRow.hidden = true;
      addCc.hidden = false;
      addCc.addEventListener('click', () => {
        ccRow.hidden = false;
        addCc.hidden = true;
        addCc.setAttribute('aria-expanded', 'true');
        cc.focus();
      });
    }
  }

  const saved = form.querySelector('[data-support-saved]');
  if (saved) {
    saved.addEventListener('change', () => {
      const option = saved.selectedOptions[0];
      if (option && option.dataset.text) {
        body.value = body.value ? body.value + '\n\n' + option.dataset.text : option.dataset.text;
        sync();
        body.focus();
      }
      saved.value = '';
    });
  }

  const files = form.querySelector('[data-support-files]');
  const holder = form.querySelector('[data-support-files-fields]');
  const list = form.querySelector('[data-support-files-list]');
  const readFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const hidden = (name, value) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    return input;
  };
  // keep in step with lib/helpers/filesize.liquid, which labels the same
  // files once they are on the ticket
  const filesize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    const wholeKb = Math.round(kb);
    if (wholeKb < 1024) return `${wholeKb} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
  };
  const chip = (file) => {
    const item = document.createElement('span');
    item.className = 'pos-support-chip';
    item.textContent = `${file.name} · ${filesize(file.size)}`;
    return item;
  };

  // Every file chosen so far: choosing again adds to the list instead of
  // replacing it, and each chip has its own remove button. The posted fields
  // are rebuilt from this list.
  let attached = [];
  const renderAttached = () => {
    holder.textContent = '';
    if (list) list.textContent = '';
    attached.forEach((entry) => {
      holder.append(hidden('attachments[][filename]', entry.file.name));
      holder.append(hidden('attachments[][content_type]', entry.file.type || 'application/octet-stream'));
      holder.append(hidden('attachments[][content_base64]', entry.content));
      if (!list) return;
      const item = chip(entry.file);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'pos-support-chip-remove';
      remove.setAttribute('aria-label', `${form.dataset.removeFile || 'Remove'} ${entry.file.name}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        attached = attached.filter((other) => other !== entry);
        renderAttached();
        files.focus();
      });
      item.append(remove);
      list.append(item);
    });
  };

  // A refused or unreadable choice is explained at the file field; files
  // already attached stay. The message is shown once and not kept as a
  // validity error, so it never blocks sending the reply.
  const refuseFiles = (message) => {
    files.value = '';
    // the desk's inline message (pos-support-ui.js), not a browser bubble
    const fieldError = window.pos && window.pos.supportFieldError;
    if (fieldError) fieldError.show(files, message);
  };
  let readFailed = false;

  if (files) {
    files.addEventListener('change', () => {
      if (window.pos && window.pos.supportFieldError) window.pos.supportFieldError.clear(files);
      readFailed = false;
      const same = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
      const chosen = Array.from(files.files).filter((file) => !attached.some((entry) => same(entry.file, file)));
      // the same file can be chosen again after it was removed
      files.value = '';
      const total = attached.concat(chosen.map((file) => ({ file }))).reduce((sum, entry) => sum + entry.file.size, 0);
      if (total > MAX_BYTES) {
        refuseFiles(form.dataset.tooLarge || 'Attachments are limited to 10 MB in total.');
        return;
      }
      reading = reading.then(async () => {
        for (const file of chosen) {
          const content = await readFile(file);
          attached.push({ file, content });
        }
        renderAttached();
      }).catch(() => {
        readFailed = true;
        renderAttached();
      });
    });
  }

  // one submission only; wait until the attachments are read. Files belong to
  // the email: without a reply they are refused, never dropped silently.
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || (!isOpen('reply') && !isOpen('note'))) return;
    submitting = true;
    send.setAttribute('aria-busy', 'true');
    send.disabled = true;
    if (sendLabel) sendLabel.textContent = form.dataset.preparing || sendLabel.textContent;
    await reading;
    // a file that cannot be read is never dropped silently: nothing is sent
    // until the agent chooses the files again or removes them
    if (readFailed && isOpen('reply')) {
      readFailed = false;
      submitting = false;
      send.removeAttribute('aria-busy');
      sync();
      refuseFiles(form.dataset.unreadable || 'A file could not be read. Choose it again.');
      return;
    }
    if (attached.length > 0 && !replyCounts()) {
      submitting = false;
      send.removeAttribute('aria-busy');
      // the file field lives in the reply part: open it so the message shows
      if (!isOpen('reply')) setOpen('reply', true, false);
      sync();
      refuseFiles(form.dataset.filesNeedReply || 'Files are sent with the email reply. Write the reply, or remove the files.');
      body.focus();
      return;
    }
    if (sendLabel) sendLabel.textContent = form.dataset.sending || sendLabel.textContent;
    window.removeEventListener('beforeunload', warn);
    HTMLFormElement.prototype.submit.call(form);
  });

  // @mentions in an internal note: typing "@" and the start of a name lists
  // the colleagues who can see this ticket; choosing one writes their full
  // name, which is what the server matches (queries/notes/mentioned_ids).
  const mentions = form.querySelector('[data-support-mentions]');
  if (mentions && note) {
    const options = Array.from(mentions.querySelectorAll('[role="option"]'));
    let shown = [];
    let active = -1;
    let start = -1;
    note.setAttribute('aria-autocomplete', 'list');
    note.setAttribute('aria-controls', mentions.id);
    const close = () => {
      mentions.hidden = true;
      note.removeAttribute('aria-activedescendant');
      note.setAttribute('aria-expanded', 'false');
      shown = [];
      active = -1;
      start = -1;
    };
    const highlight = (index) => {
      active = index;
      shown.forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
      if (shown[index]) {
        note.setAttribute('aria-activedescendant', shown[index].id);
        shown[index].scrollIntoView({ block: 'nearest' });
      }
    };
    const choose = (option) => {
      const name = option.dataset.name;
      const before = note.value.slice(0, start);
      const after = note.value.slice(note.selectionStart);
      note.value = `${before}@${name} ${after.replace(/^\S*/, '')}`;
      const caret = before.length + name.length + 2;
      note.setSelectionRange(caret, caret);
      close();
      note.focus();
    };
    const update = () => {
      const upto = note.value.slice(0, note.selectionStart);
      const match = upto.match(/(?:^|\s)@([\p{L}\p{N}.'-]*(?: [\p{L}\p{N}.'-]*)?)$/u);
      if (!match) return close();
      const typed = match[1].toLowerCase();
      start = upto.length - match[1].length - 1;
      shown = options.filter((option) => {
        const name = option.dataset.name.toLowerCase();
        const matches = name.startsWith(typed) || name.split(' ').some((part) => part.startsWith(typed));
        option.hidden = !matches;
        return matches;
      });
      if (shown.length === 0) return close();
      mentions.hidden = false;
      note.setAttribute('aria-expanded', 'true');
      highlight(0);
    };
    note.addEventListener('input', update);
    note.addEventListener('blur', () => window.setTimeout(close, 150));
    options.forEach((option) => {
      // mousedown keeps the focus in the textarea
      option.addEventListener('mousedown', (event) => {
        event.preventDefault();
        choose(option);
      });
    });
    note.addEventListener('keydown', (event) => {
      if (mentions.hidden || shown.length === 0) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        highlight((active + step + shown.length) % shown.length);
      } else if ((event.key === 'Enter' || event.key === 'Tab') && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        choose(shown[active]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    });
  }

  [body, note].forEach((field) => {
    if (!field) return;
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        form.requestSubmit(send);
      }
    });
  });

  const unsent = () => [body, note].some((field) => field && !field.disabled && field.value.trim() !== '');
  const warn = (event) => {
    if (!unsent() || form.dataset.draftKept === 'true') return;
    event.preventDefault();
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', warn);
})();
