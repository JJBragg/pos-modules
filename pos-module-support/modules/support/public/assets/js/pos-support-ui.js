// Desk-wide behaviour: the desk's own form validation, confirmation before
// destructive actions (data-support-confirm on a button or form) and the
// mobile navigation drawer.
(function () {
  // Keyboard reach in Safari: with its default setting ("Press Tab to
  // highlight each item" off) Tab skips links, buttons, checkboxes, radio
  // buttons and file and colour inputs unless they carry an explicit
  // tabindex. Every such control in the desk gets tabindex="0", which changes
  // nothing in other browsers, where they are in the tab order already.
  // Elements with a tabindex of their own are left alone; in a radio group
  // only the checked radio (or the first) takes the stop, as browsers do.
  // Content added later (queue swaps, dropdown buttons) is covered too.
  const TAB_SKIPPED = 'a[href], button, summary, input[type="checkbox"], input[type="radio"], input[type="file"], input[type="color"], input[type="submit"], input[type="button"], input[type="reset"], input[type="image"]';
  const radioStop = (radio) => {
    if (!radio.name) return true;
    const scope = radio.form || document;
    const group = Array.from(scope.querySelectorAll('input[type="radio"]')).filter((other) => other.name === radio.name);
    const checked = group.find((other) => other.checked);
    return radio === (checked || group[0]);
  };
  const makeTabbable = (root) => {
    const found = root.matches && root.matches(TAB_SKIPPED) ? [root] : [];
    if (root.querySelectorAll) found.push(...root.querySelectorAll(TAB_SKIPPED));
    found.forEach((el) => {
      if (el.hasAttribute('tabindex') && !el.hasAttribute('data-support-tabbable')) return;
      if (el.type === 'radio') {
        el.setAttribute('data-support-tabbable', '');
        el.setAttribute('tabindex', radioStop(el) ? '0' : '-1');
        return;
      }
      el.setAttribute('data-support-tabbable', '');
      el.setAttribute('tabindex', '0');
    });
  };
  makeTabbable(document.body);
  new MutationObserver((records) => {
    records.forEach((record) => record.addedNodes.forEach((node) => {
      if (node.nodeType === 1) makeTabbable(node);
    }));
  }).observe(document.body, { childList: true, subtree: true });
  // the stop follows the checked radio of its group
  document.addEventListener('change', (event) => {
    const radio = event.target;
    if (!radio.matches || !radio.matches('input[type="radio"][data-support-tabbable]') || !radio.name) return;
    const scope = radio.form || document;
    scope.querySelectorAll('input[type="radio"][data-support-tabbable]').forEach((other) => {
      if (other.name === radio.name) other.setAttribute('tabindex', other === radio ? '0' : '-1');
    });
  });

  // Field validation: with JavaScript, forms skip the browser's bubbles
  // (novalidate) and show the desk's message under each field instead, tied
  // to it with aria-describedby and aria-invalid; the first one gets focus.
  // The rules are still the fields' own (required, type, min/max, pattern),
  // and without JavaScript the browser checks them as before.
  const texts = document.body.dataset;
  const messageFor = (field) => {
    const v = field.validity;
    if (field.dataset.supportError) return field.dataset.supportError;
    if (v.valueMissing) return texts.supportFieldRequired;
    if (v.typeMismatch && field.type === 'email') return texts.supportFieldEmail;
    if (v.typeMismatch && field.type === 'url') return texts.supportFieldUrl;
    if (v.rangeUnderflow || v.rangeOverflow || v.stepMismatch || v.badInput) return texts.supportFieldNumber;
    return texts.supportFieldFormat;
  };
  const clearError = (field) => {
    const note = field.id && document.getElementById(`${field.id}-error`);
    if (note) note.remove();
    field.removeAttribute('aria-invalid');
    const described = (field.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== `${field.id}-error`);
    if (described.length) field.setAttribute('aria-describedby', described.join(' '));
    else field.removeAttribute('aria-describedby');
  };
  let fieldUid = 0;
  // shows a message under a field (also used for checks the browser cannot
  // make, like the size of chosen files)
  const showError = (field, message) => {
    if (!field.id) field.id = `pos-support-field-${++fieldUid}`;
    clearError(field);
    const note = document.createElement('p');
    note.id = `${field.id}-error`;
    note.className = 'pos-support-field-error';
    note.textContent = message;
    // under the field's fieldset; under the whole row when the field shares a
    // row with its button (Merge into ticket #); otherwise right after it
    const holder = field.closest('fieldset, .pos-support-field');
    const row = field.parentElement;
    const rowStyle = row && row !== field.form ? getComputedStyle(row) : null;
    if (holder) holder.append(note);
    else if (rowStyle && rowStyle.display.includes('flex') && !rowStyle.flexDirection.startsWith('column')) row.after(note);
    else field.after(note);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), note.id].filter(Boolean).join(' '));
  };
  window.pos = window.pos || {};
  window.pos.supportFieldError = { show: showError, clear: clearError };
  const takeOver = (scope) => scope.querySelectorAll('form').forEach((form) => { form.noValidate = true; });
  takeOver(document);
  new MutationObserver((records) => {
    records.forEach((r) => r.addedNodes.forEach((node) => { if (node.nodeType === 1) takeOver(node.matches('form') ? node.parentNode : node); }));
  }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (event.submitter && event.submitter.formNoValidate) return;
    const fields = Array.from(form.elements).filter((f) => f.willValidate);
    fields.forEach(clearError);
    const invalid = fields.filter((f) => !f.checkValidity());
    if (!invalid.length) return;
    event.preventDefault();
    event.stopPropagation();
    invalid.forEach((f) => showError(f, messageFor(f)));
    // a desk dropdown hides its <select>: focus its button instead
    const first = invalid[0];
    const button = first.dataset.supportEnhanced && document.getElementById(`${first.id}-combobox`);
    (button || first).focus();
  }, true);
  // the browser's own "invalid" event would still show a bubble on reportValidity()
  document.addEventListener('invalid', (event) => event.preventDefault(), true);
  document.addEventListener('input', (event) => {
    if (event.target.getAttribute && event.target.getAttribute('aria-invalid') === 'true' && event.target.checkValidity()) clearError(event.target);
  });

  // hCaptcha (sign-in, password reset): ask for it before sending, so the
  // password does not have to be typed again
  document.addEventListener('submit', (event) => {
    const box = event.target.querySelector('[data-support-captcha]');
    if (!box) return;
    const answer = box.querySelector('[name="h-captcha-response"]');
    const missing = !answer || !answer.value;
    box.querySelector('[data-support-captcha-error]').hidden = !missing;
    if (missing) event.preventDefault();
  });

  // Loading state: a form that loads a new page (save, delete, merge…) shows
  // the progress bar until the page changes; read after the submit is handled,
  // so forms sent with fetch (board, bulk, queue filters) are left alone.
  document.addEventListener('submit', (event) => {
    setTimeout(() => { if (!event.defaultPrevented) document.body.classList.add('pos-support-loading'); }, 0);
  });
  // coming back with the browser's back button shows the page from its cache
  window.addEventListener('pageshow', () => document.body.classList.remove('pos-support-loading'));

  document.addEventListener('submit', (event) => {
    const button = event.submitter;
    const message = (button && button.dataset.supportConfirm) || event.target.dataset.supportConfirm;
    if (!message) return;
    const count = event.target.querySelectorAll('.pos-support-select:checked').length;
    if (!window.confirm(message.replace('%{count}', count))) event.preventDefault();
  });

  // forms that wait on a slow call (data-support-pending="Working…") show it on
  // the button and cannot be sent twice
  document.addEventListener('submit', (event) => {
    const form = event.target;
    const pending = form.dataset && form.dataset.supportPending;
    if (!pending || event.defaultPrevented) return;
    const button = event.submitter || form.querySelector('button[type="submit"], button:not([type])');
    form.querySelectorAll('button').forEach((b) => { b.setAttribute('aria-busy', 'true'); });
    if (button) button.textContent = pending;
    // disabled after the submission has started, so the clicked button's value is still sent
    setTimeout(() => form.querySelectorAll('button').forEach((b) => { b.disabled = true; }), 0);
  });

  // ticket page: j / k open the next / previous ticket of the queue it came from
  document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const link = event.key === 'j' ? document.querySelector('[data-support-next]') : event.key === 'k' ? document.querySelector('[data-support-prev]') : null;
    if (link) link.click();
  });

  // ticket properties save as soon as a choice changes; with a reply draft
  // open they save in the background so the draft is kept
  // Ticket properties save as soon as a control changes, without leaving the
  // page: the answer is JSON, and the toast reports the save itself. The
  // Save button (tags, or no JavaScript) goes the same way.
  // the choices last saved, so a refused change puts the controls back
  const snapshot = (form) => Array.from(form.querySelectorAll('select, input[type="radio"]')).map((el) => [el, el.type === 'radio' ? el.checked : el.value]);
  const restore = (saved) => saved.forEach(([el, value]) => { if (el.type === 'radio') el.checked = value; else el.value = value; });
  document.querySelectorAll('[data-support-autosave]').forEach((form) => {
    let saved = snapshot(form);
    const save = async () => {
      const data = new FormData(form);
      data.set('respond', 'json');
      let body = null;
      try {
        const response = await fetch(form.action, { method: 'POST', body: data, credentials: 'same-origin' });
        body = await response.json();
      } catch (error) {
        body = null;
      }
      if (body && body.ok && body.reload) {
        // a reply or note being written survives the reload (restored by pos-support-ticket.js)
        const composer = document.querySelector('[data-support-composer]');
        if (composer) {
          ['body', 'note'].forEach((name) => {
            const draft = composer.querySelector(`textarea[name="${name}"]`);
            if (!draft || draft.disabled || draft.value.trim() === '') return;
            try {
              window.sessionStorage.setItem(`pos-support-draft:${name}:${window.location.pathname}`, draft.value);
              composer.dataset.draftKept = 'true';
            } catch (error) { /* storage unavailable: the unsaved-draft warning still asks */ }
          });
        }
        window.location.reload();
        return;
      }
      if (body && body.ok) {
        saved = snapshot(form);
      } else {
        restore(saved);
      }
      if (window.pos && window.pos.modules && window.pos.modules.toast) {
        const ok = body && body.ok;
        new window.pos.modules.toast(ok ? 'success' : 'error', (body && body.message) || form.dataset.failed);
      }
    };
    form.addEventListener('change', (event) => {
      if (event.target.matches('select, input[type="radio"]')) save();
    });
    form.addEventListener('submit', (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      save();
    });
  });

  // typing into a field that only applies with a box unticked unticks it
  // (data-support-untick="<checkbox id>"), e.g. branding overrides vs host branding
  document.addEventListener('input', (event) => {
    const id = event.target.dataset && event.target.dataset.supportUntick;
    const box = id && document.getElementById(id);
    if (box && event.target.value.trim() !== '') box.checked = false;
  });

  // Settings → Team: an admin's departments are ignored, so the list is hidden
  // for that role (an "all departments" note shows instead); agents and
  // managers see what their departments do. The scope is the form, or a
  // [data-support-role-scope] element around it.
  const roleScope = (select) => select.closest('[data-support-role-scope]') || select.form;
  const syncRole = (select) => {
    const scope = roleScope(select);
    const departments = scope && scope.querySelector('[data-support-departments]');
    if (!departments) return;
    const admin = select.value === 'admin';
    departments.hidden = admin;
    scope.querySelectorAll('[data-support-admin-note]').forEach((note) => { note.hidden = !admin; });
    departments.querySelectorAll('[data-support-role-help]').forEach((help) => {
      help.hidden = help.dataset.supportRoleHelp !== select.value;
    });
  };
  document.querySelectorAll('select[data-support-role]').forEach(syncRole);
  document.addEventListener('change', (event) => {
    const target = event.target;
    if (!target.matches) return;
    if (target.matches('select[data-support-role]')) syncRole(target);
    else if (target.matches('[data-support-departments] input[type="checkbox"]')) {
      const scope = target.closest('[data-support-role-scope]') || target.form;
      const select = scope && scope.querySelector('select[data-support-role]');
      if (select) syncRole(select);
    }
  });

  // Side panels (Settings → Team "Add or invite"): a <dialog> opened as a
  // modal by its button; Escape, Close and Cancel (form method="dialog")
  // close it and the focus returns to the button. A panel the server
  // rendered open (a refused add came back) is reopened as a modal.
  const openPanel = (dialog, opener) => {
    if (dialog.open) dialog.close();
    dialog.showModal();
    const first = dialog.querySelector('.pos-support-sidepanel-body :is(input:not([type="hidden"]), select, button, textarea)');
    const field = first && first.dataset.supportEnhanced ? document.getElementById(`${first.id}-combobox`) : first;
    if (field) field.focus();
    if (opener) dialog.addEventListener('close', () => opener.focus(), { once: true });
  };
  document.querySelectorAll('[data-support-dialog-open]').forEach((opener) => {
    const dialog = document.getElementById(opener.dataset.supportDialogOpen);
    if (!dialog || typeof dialog.showModal !== 'function') return;
    opener.addEventListener('click', (event) => {
      event.preventDefault();
      openPanel(dialog, opener);
    });
    if (dialog.open) openPanel(dialog, opener);
  });
  // a click on the backdrop (outside the panel's box) closes it
  document.querySelectorAll('dialog[data-support-dialog]').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      if (!inside) dialog.close();
    });
  });

  // GET filter forms (Settings → Team search, role, rows per page) apply a
  // changed select at once
  document.addEventListener('change', (event) => {
    const field = event.target;
    if (field.matches && field.matches('[data-support-submit-on-change] select')) field.form.requestSubmit();
  });

  // a section opened by a link to it (Settings → Team "Edit") takes the focus,
  // so the form is in view and screen readers start there
  const jump = document.querySelector('[data-support-focus-on-load]');
  if (jump && window.location.hash === `#${jump.id}`) {
    jump.scrollIntoView({ block: 'start' });
    jump.focus({ preventScroll: true });
  }

  // the brand logo follows the background it actually sits on: a brand-coloured
  // (dark) rail gets the dark-background logo in either colour scheme. A canvas
  // parses any CSS colour the browser supports (hex, rgb, color-mix, oklch…).
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const backgroundOf = (element) => {
    for (let el = element; el && probe; el = el.parentElement) {
      probe.clearRect(0, 0, 1, 1);
      probe.fillStyle = getComputedStyle(el).backgroundColor;
      probe.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
      if (a > 127) return [r, g, b];
    }
    return null;
  };
  const isDark = ([r, g, b]) => {
    const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    // below this luminance white text has more contrast than black
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.179;
  };
  const pickLogos = () => {
    document.querySelectorAll('img[data-support-logo-dark]').forEach((img) => {
      const rgb = backgroundOf(img.parentElement);
      if (!rgb) return;
      const picture = img.closest('picture');
      if (picture) picture.querySelectorAll('source').forEach((source) => source.remove());
      const src = isDark(rgb) ? img.dataset.supportLogoDark : img.dataset.supportLogoLight;
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
      img.dataset.supportLogoPicked = isDark(rgb) ? 'dark' : 'light';
    });
  };
  pickLogos();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', pickLogos);

  // default app icon (PRD WL-5, design handoff 3.20): with no icon from the
  // host, an admin's browser draws the module's support icon in its frame (a
  // dark shade of the brand, the icon recoloured to the brand, as in the
  // sidebar) as a 512 px PNG and stores it; redrawn when the brand colour or
  // the icon changes. Drawn from the light look only, so switching the device
  // to dark mode does not redraw it back and forth.
  const probe512 = document.querySelector('[data-support-monogram]');
  const deviceDark = document.documentElement.classList.contains('pos-theme-darkEnabled')
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const frame = probe512 && probe512.querySelector('.pos-support-brand-frame');
  const icon = frame && frame.querySelector('img');
  if (frame && icon && !deviceDark && window.fetch) {
    // the probe is hidden; colours still compute, through a canvas so any CSS colour works
    const solid = (css) => {
      const x = document.createElement('canvas').getContext('2d');
      x.fillStyle = css;
      return x.fillStyle;
    };
    const style = getComputedStyle(frame);
    const shade = solid(style.backgroundColor);
    const brand = solid(style.getPropertyValue('--pos-support-brand').trim());
    const source = ['support-icon', icon.getAttribute('src'), shade, brand].join('|');
    let hash = 5381;
    for (let i = 0; i < source.length; i += 1) hash = ((hash * 33) ^ source.charCodeAt(i)) >>> 0;
    const signature = `icon-${hash.toString(36)}`;
    if (signature !== probe512.dataset.supportMonogramSignature) {
      const image = new Image();
      // the asset CDN is another origin: a CORS image keeps the canvas exportable
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        // full-bleed square: the platforms round or mask the corners themselves
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, 512, 512);
        const pad = 96;
        const box = 512 - pad * 2;
        const scale = Math.min(box / image.naturalWidth, box / image.naturalHeight);
        const w = image.naturalWidth * scale;
        const h = image.naturalHeight * scale;
        ctx.filter = 'grayscale(1) contrast(1.1)';
        ctx.drawImage(image, (512 - w) / 2, (512 - h) / 2, w, h);
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'color';
        ctx.fillStyle = brand;
        ctx.fillRect(0, 0, 512, 512);
        ctx.globalCompositeOperation = 'source-over';
        // a browser that still treats the image as foreign refuses to export it: no icon then
        let data;
        try { data = canvas.toDataURL('image/png').split(',')[1]; } catch (e) { return; }
        const body = new FormData();
        body.append('authenticity_token', probe512.dataset.supportMonogramToken);
        body.append('section', 'branding');
        body.append('only', 'monogram');
        body.append('signature', signature);
        body.append('monogram[content_base64]', data);
        body.append('monogram[content_type]', 'image/png');
        body.append('monogram[filename]', 'monogram.png');
        fetch('/support-desk/settings/save', { method: 'POST', body, credentials: 'same-origin', redirect: 'manual' })
          .then(() => { probe512.dataset.supportMonogramSignature = signature; })
          .catch(() => {});
      };
      image.src = icon.getAttribute('src');
    }
  }

  // branding images: a chosen file is read in the browser and posted as base64
  // (decision-9), checked here for size and, for the app icon, a square of at
  // least 512 px; the server checks the type and content again
  document.querySelectorAll('input[type="file"][data-support-brand-file]').forEach((input) => {
    const key = input.dataset.supportBrandFile;
    const form = input.form;
    const holder = form.querySelector(`[data-support-brand-upload="${key}"]`);
    const status = form.querySelector(`[data-support-brand-chosen="${key}"]`);
    const fail = (message) => {
      input.value = '';
      holder.replaceChildren();
      status.textContent = '';
      showError(input, message);
    };
    input.addEventListener('change', () => {
      clearError(input);
      holder.replaceChildren();
      status.textContent = '';
      const file = input.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { fail(form.dataset.supportErrorSize); return; }
      const reader = new FileReader();
      reader.onload = () => {
        const url = String(reader.result);
        const store = () => {
          const add = (name, value) => {
            const field = document.createElement('input');
            field.type = 'hidden';
            field.name = `uploads[${key}][${name}]`;
            field.value = value;
            holder.append(field);
          };
          add('content_base64', url.slice(url.indexOf(',') + 1));
          add('content_type', file.type || 'application/octet-stream');
          add('filename', file.name);
          status.textContent = form.dataset.supportChosen.replace('%{name}', file.name);
          const box = document.getElementById(form.dataset.supportUntickId);
          if (box) box.checked = false;
        };
        if (key !== 'icon_url') { store(); return; }
        const image = new Image();
        image.onload = () => {
          if (image.naturalWidth !== image.naturalHeight || image.naturalWidth < 512) fail(form.dataset.supportErrorSquare);
          else store();
        };
        image.onerror = () => fail(form.dataset.supportErrorSquare);
        image.src = url;
      };
      reader.onerror = () => fail(form.dataset.supportErrorSize);
      reader.readAsDataURL(file);
    });
  });

  // tooltips ([data-tooltip], handoff 3.32): Escape hides the open one until the
  // pointer or focus leaves it, without moving either (WCAG 1.4.13)
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document.querySelectorAll('[data-tooltip]:hover, [data-tooltip]:focus-visible').forEach((el) => el.classList.add('pos-support-tip-off'));
  });
  const tipOn = (event) => {
    const el = event.target.closest && event.target.closest('[data-tooltip].pos-support-tip-off');
    if (el && !el.contains(event.relatedTarget)) el.classList.remove('pos-support-tip-off');
  };
  document.addEventListener('mouseout', tipOn);
  document.addEventListener('focusout', tipOn);

  // Reset all filters disappears after the reload, so focus goes to the search field
  const focusKey = 'pos-support-focus-search';
  const reset = document.querySelector('[data-support-reset-filters]');
  if (reset) reset.addEventListener('click', () => { try { sessionStorage.setItem(focusKey, '1'); } catch (e) { /* private mode */ } });
  try {
    if (sessionStorage.getItem(focusKey)) {
      sessionStorage.removeItem(focusKey);
      const search = document.querySelector('[data-support-search]');
      if (search) search.focus();
    }
  } catch (e) { /* storage unavailable: focus stays where the browser puts it */ }

  // sidebar tooltips (handoff 3.34): name and count of each item to its right,
  // only while the sidebar is collapsed (the collapse button always); position:
  // fixed so the rail's overflow cannot clip it; Escape dismisses (WCAG 1.4.13).
  // Decorative: the items keep their full accessible names.
  let railTip = null;
  const shellForTip = document.querySelector('[data-support-shell]');
  const showRailTip = (el) => {
    if (!shellForTip || window.matchMedia('(max-width: 48rem)').matches) return;
    if (!el.matches('.pos-support-rail-toggle') && !shellForTip.classList.contains('pos-support-rail-collapsed')) return;
    if (!railTip) {
      railTip = document.createElement('div');
      railTip.className = 'pos-support-rail-tip';
      railTip.setAttribute('aria-hidden', 'true');
      railTip.hidden = true;
      document.body.append(railTip);
    }
    const box = el.getBoundingClientRect();
    railTip.textContent = el.dataset.supportTip;
    railTip.style.left = `${Math.round(box.right + 8)}px`;
    railTip.style.top = `${Math.round(box.top + box.height / 2)}px`;
    railTip.hidden = false;
  };
  const hideRailTip = () => { if (railTip) railTip.hidden = true; };
  document.querySelectorAll('.pos-support-rail [data-support-tip]').forEach((el) => {
    el.addEventListener('mouseenter', () => showRailTip(el));
    el.addEventListener('mouseleave', hideRailTip);
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) showRailTip(el); });
    el.addEventListener('blur', hideRailTip);
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideRailTip(); });

  // desktop sidebar collapse (design review F): toggled at once, remembered
  // through a background post; without JavaScript the form posts and reloads
  const railForm = document.querySelector('[data-support-rail-toggle]');
  const shell = document.querySelector('[data-support-shell]');
  if (railForm && shell && window.fetch) {
    railForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const collapse = !shell.classList.contains('pos-support-rail-collapsed');
      shell.classList.toggle('pos-support-rail-collapsed', collapse);
      const button = railForm.querySelector('button');
      const label = collapse ? railForm.dataset.labelExpand : railForm.dataset.labelCollapse;
      button.setAttribute('aria-expanded', collapse ? 'false' : 'true');
      button.setAttribute('aria-label', label);
      button.dataset.supportTip = label;
      if (railTip && !railTip.hidden) railTip.textContent = label;
      const body = new FormData(railForm);
      body.set('rail', collapse ? 'collapsed' : 'expanded');
      body.set('respond', 'json');
      railForm.querySelector('[name="rail"]').value = collapse ? 'expanded' : 'collapsed';
      fetch(railForm.action, { method: 'POST', body, credentials: 'same-origin' }).catch(() => {});
    });
  }

  // A list row opened by a link to it (#sr-row-<id> after Save or Close)
  // takes the focus on its own link ([data-support-row-focus]), so keyboard
  // users carry on from the row they edited. The browser focuses a #fragment's
  // target (falling back to the page) after this script runs, so the link is
  // focused once the page has loaded.
  const linkedRow = window.location.hash && document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  const rowLink = linkedRow && !document.querySelector('[data-support-drawer]') && linkedRow.querySelector('[data-support-row-focus]');
  if (rowLink) {
    const focusRow = () => setTimeout(() => rowLink.focus({ preventScroll: true }), 0);
    if (document.readyState === 'complete') focusRow();
    else window.addEventListener('load', focusRow, { once: true });
  }

  // Side panel ([data-support-drawer], Settings → Saved replies): the server
  // renders it open for ?edit= or ?new=, with links back to the list. Here it
  // becomes modal (the rest of the page inert), Title takes the focus, and
  // Escape, Cancel, × or a click beside it close it in place: the URL goes
  // back to the list's, the row loses its "Editing" mark and the focus
  // returns to the link that opened it. Unsaved changes are confirmed first,
  // also when leaving the page.
  const drawer = document.querySelector('[data-support-drawer]');
  if (drawer) {
    const dialog = drawer.querySelector('[role="dialog"]');
    const form = drawer.querySelector('[data-support-drawer-form]');
    const snapshot = () => (form ? new URLSearchParams(new FormData(form)).toString() : '');
    const initial = snapshot();
    // the last Save or Delete submit: once its handlers have run, a submit
    // that was not stopped (validation, the delete confirmation) is leaving
    let sent = null;
    const dirty = () => !(sent && !sent.defaultPrevented) && snapshot() !== initial;
    // out of the content, so everything else can be made inert
    document.body.append(drawer);
    const others = Array.from(document.body.children).filter((el) => el !== drawer && !el.inert);
    others.forEach((el) => { el.inert = true; });
    dialog.setAttribute('aria-modal', 'true');
    const first = drawer.querySelector('input:not([type="hidden"]), textarea');
    if (first) first.focus();
    const close = () => {
      if (dirty() && !window.confirm(drawer.dataset.unsaved)) return;
      others.forEach((el) => { el.inert = false; });
      drawer.remove();
      document.querySelectorAll('[data-support-drawer-row][aria-current]').forEach((row) => {
        row.removeAttribute('aria-current');
        row.classList.remove('pos-support-row-editing');
        row.querySelectorAll('[data-support-drawer-badge]').forEach((badge) => badge.remove());
      });
      try { window.history.replaceState(window.history.state, '', drawer.dataset.closeUrl); } catch (e) { /* the list stays usable */ }
      // the row may be filtered out of the list: then the link that opens a new one
      const back = document.getElementById(drawer.dataset.returnFocus) || document.getElementById(drawer.dataset.returnFocusFallback);
      if (back) {
        back.focus({ preventScroll: true });
        back.scrollIntoView({ block: 'nearest' });
      }
    };
    drawer.addEventListener('click', (event) => {
      if (!event.target.closest('[data-support-drawer-close]')) return;
      event.preventDefault();
      close();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !drawer.isConnected) return;
      // an open dropdown list closes first (pos-support-select.js)
      if (document.querySelector('.pos-support-richselect-pop')) return;
      event.preventDefault();
      close();
    });
    drawer.addEventListener('submit', (event) => { sent = event; });
    window.addEventListener('beforeunload', (event) => {
      if (!drawer.isConnected || !dirty()) return;
      event.preventDefault();
      event.returnValue = '';
    });
  }

  const toggle = document.querySelector('[data-support-nav-toggle]');
  if (!toggle) return;
  const rail = document.getElementById('pos-support-rail');
  const sync = () => toggle.setAttribute('aria-expanded', toggle.checked ? 'true' : 'false');
  sync();
  toggle.addEventListener('change', () => {
    sync();
    if (toggle.checked && rail) {
      const first = rail.querySelector('a');
      if (first) first.focus();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.checked) {
      toggle.checked = false;
      sync();
      toggle.focus();
    }
  });
})();
