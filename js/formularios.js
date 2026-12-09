/* Ayudas de formulario para controles existentes y vistas que se montan después. */
(() => {
  const fields = 'input, select, textarea';
  const feedback = new WeakMap();
  const pending = new WeakMap();
  const invalid = new WeakMap();
  const encoder = new TextEncoder();
  const email = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
  const phone = value => /^[+\d][\d ().-]*$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, ''));
  const thirdPartyForms = '#client-crud-form, #emp-new-client-form, #emp-cli-details-form, #usr-form, #prv-form, #sale-form, #emp-new-sale-form';
  let sequence = 0;

  function passwordChecks(value) {
    return { len: [...value].length >= 8, bytes: value !== '' && encoder.encode(value).length <= 72 };
  }

  function describe(field, id, enable) {
    const ids = new Set((field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    if (enable) ids.add(id);
    else ids.delete(id);
    if (ids.size) field.setAttribute('aria-describedby', [...ids].join(' '));
    else field.removeAttribute('aria-describedby');
  }

  function note(field, kind) {
    const span = document.createElement('span');
    span.id = 'aura-field-' + ++sequence;
    span.className = 'aura-form-' + kind;
    const parent = field.parentElement;
    const wrapper = parent.matches('.relative, .input-with-icon') && parent.querySelector('button');
    (wrapper ? parent : field).after(span);
    return span;
  }

  function isField(field) {
    return field.matches?.(fields) && (field.form || field.hasAttribute('data-aura-rule')) && field.willValidate;
  }

  function visible(field) {
    return field.getClientRects().length > 0 && !field.closest('[hidden], [inert]');
  }

  function related(field, id) {
    const other = id && document.getElementById(id);
    return other && other.form === field.form ? other : null;
  }

  function groupControl(field) {
    if (field.type !== 'radio' || !field.name || !field.form) return field;
    return Array.from(field.form.elements).find(item =>
      item.type === 'radio' && item.name === field.name && isField(item) && visible(item)) || field;
  }

  function customMessage(field) {
    const value = field.value.trim();
    const { auraRule, auraConfirm, auraDifferent } = field.dataset;
    if (auraRule === 'name' && value.length < 3 && field.value) return 'Introduce un nombre de al menos 3 caracteres.';
    if (value && auraRule === 'email' && !email.test(value)) return 'Introduce un correo válido, por ejemplo nombre@correo.do.';
    if (value && auraRule === 'phone' && !phone(value)) return 'Introduce un teléfono válido con 7 a 15 dígitos.';
    if (value && auraRule === 'token' && !/^[0-9a-f]{64}$/.test(value)) return 'Pega el código completo de 64 letras y números.';
    if (value && auraRule === 'vin' && value.toUpperCase().replace(/[^A-Z0-9]/g, '').length < 11) return 'Introduce al menos 11 letras o números del chasis.';
    if (value && auraRule === 'future' && new Date(value).getTime() <= Date.now()) return 'Selecciona una fecha y hora futuras.';
    const lower = field.form?.elements.namedItem(field.dataset.auraCompareMin || '');
    if (value && lower?.value && !lower.disabled) {
      if (field.type === 'date' && value < lower.value) return 'La fecha final debe ser igual o posterior a la fecha inicial.';
      if (field.type === 'number' && Number(value) < Number(lower.value)) return 'El máximo debe ser igual o mayor que el mínimo.';
    }
    if (field.type === 'file' && field.dataset.auraMaxBytes) {
      const max = Number(field.dataset.auraMaxBytes);
      if ([...field.files].some(file => file.size > max)) return 'Cada archivo debe pesar como máximo ' + (max / 1048576) + ' MiB.';
    }
    if (field.value && field.autocomplete === 'new-password' && !auraConfirm) {
      const checks = passwordChecks(field.value);
      if (!checks.len) return 'Introduce al menos 8 caracteres.';
      if (!checks.bytes) return 'Reduce la contraseña a un máximo de 72 bytes.';
    }
    if (field.value && auraRule === 'current-password' && encoder.encode(field.value).length > 72) return 'Introduce una contraseña de hasta 72 bytes.';
    const original = related(field, auraConfirm);
    if (field.value && original && field.value !== original.value) return 'Las contraseñas no coinciden.';
    const current = related(field, auraDifferent);
    if (field.value && current && field.value === current.value) return 'Elige una contraseña diferente a la actual.';
    return '';
  }

  function message(field) {
    const validity = field.validity;
    if (validity.valueMissing) {
      if (field.type === 'file') return 'Adjunta el archivo requerido.';
      if (field.matches('select, [type=radio], [type=checkbox]')) return 'Selecciona una opción para continuar.';
      if (field.type.startsWith('date') || field.type === 'time') return 'Selecciona una fecha u hora para continuar.';
      return 'Completa este campo para continuar.';
    }
    if (validity.typeMismatch) return field.type === 'email' ? 'Introduce una dirección de correo válida.' : 'Introduce una dirección web completa.';
    if (validity.badInput) return 'Introduce un valor numérico válido.';
    if (validity.rangeUnderflow) return 'Introduce un valor igual o mayor que ' + field.min + '.';
    if (validity.rangeOverflow) return 'Introduce un valor igual o menor que ' + field.max + '.';
    if (validity.tooShort) return 'Introduce al menos ' + field.minLength + ' caracteres.';
    if (validity.tooLong) return 'Usa un máximo de ' + field.maxLength + ' caracteres.';
    if (validity.stepMismatch && field.type === 'number') return 'Usa un valor en incrementos de ' + (field.step || '1') + '.';
    return field.validationMessage;
  }

  function show(field, error) {
    let item = feedback.get(field);
    if (!item && !error) return;
    if (!item) {
      item = note(field, 'error');
      item.setAttribute('aria-live', 'polite');
      feedback.set(field, item);
    }
    if (item.textContent !== error) item.textContent = error;
    item.hidden = !error;
    field.toggleAttribute('data-aura-invalid', !!error);
    if (error) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
    describe(field, item.id, !!error);
  }

  function evaluate(field, report = false) {
    const error = customMessage(field);
    if (report) show(field, error || (field.validity.valid ? '' : message(field)));
    return !error && field.validity.valid;
  }

  function addHint(field, content) {
    if (!content || field.dataset.auraHintAdded) return;
    field.dataset.auraHintAdded = 'true';
    const item = note(field, 'hint');
    item.textContent = content;
    describe(field, item.id, true);
  }

  function passwordRules(form) {
    const source = form.querySelector('[autocomplete=new-password]:not([data-aura-confirm])');
    if (!source) return;
    let list = form.querySelector('[data-aura-password-rules]');
    if (!list) {
      list = form.querySelector('[id$="pwd-rules"]') || note(source, 'hint');
      if (!list.id) list.id = 'aura-password-' + ++sequence;
      list.classList.add('aura-form-password-rules');
      list.dataset.auraPasswordRules = '';
      list.replaceChildren();
      const criteria = [['len', 'Mínimo 8 caracteres'], ['bytes', 'Máximo 72 bytes']];
      if (source.dataset.auraDifferent) criteria.push(['different', 'Distinta de la contraseña actual']);
      if (source.id && form.querySelector('[data-aura-confirm]')) criteria.push(['match', 'Coincide con la confirmación']);
      for (const [key, label] of criteria) {
        const entry = document.createElement('span');
        entry.dataset.criterion = key;
        entry.dataset.label = label;
        list.append(entry);
      }
      describe(source, list.id, true);
    }
    const checks = passwordChecks(source.value);
    const current = related(source, source.dataset.auraDifferent);
    const confirmation = form.querySelector('[data-aura-confirm]');
    checks.different = !!source.value && !!current?.value && source.value !== current.value;
    checks.match = !!source.value && source.value === confirmation?.value;
    for (const item of list.children) {
      const pass = checks[item.dataset.criterion];
      const value = (pass ? '✓ Cumplido · ' : '○ Pendiente · ') + item.dataset.label;
      if (item.textContent !== value) item.textContent = value;
      item.dataset.complete = String(Boolean(pass));
    }
  }

  function prepare(field) {
    const parent = field.parentElement;
    const label = field.previousElementSibling ?? (parent.matches('.relative') ? parent.previousElementSibling : null);
    if (!field.labels?.length && label?.matches('label:not([for])') && !label.querySelector(fields)) {
      if (!field.id) field.id = 'aura-control-' + ++sequence;
      label.htmlFor = field.id;
    }
    if (field.matches('input') && !field.hasAttribute('inputmode')) {
      const identity = (field.name || field.id).toLowerCase();
      if (['email', 'tel', 'url', 'search'].includes(field.type)) field.inputMode = field.type;
      else if (field.type === 'number') field.inputMode = /(?:price|precio|pct|rate|amount|deposit|inicial|monto|total|cost|tasa)/i.test(identity) || Number(field.step) % 1 > 0 ? 'decimal' : 'numeric';
      else if (field.type === 'text' && /(?:cedula|rnc|documentid)/.test(identity)) field.inputMode = 'numeric';
      else if (field.type === 'text' && /(?:phone|telefono|whatsapp)/.test(identity)) field.inputMode = 'tel';
    }
    addHint(field, field.dataset.auraHint);
  }

  function inspect(node) {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const inputs = [...node.querySelectorAll(fields)];
    if (node.matches(fields)) inputs.unshift(node);
    for (const field of inputs) if (isField(field) || field.form && field.dataset.auraHint) prepare(field);
    const forms = new Set(inputs.map(field => field.form).filter(Boolean));
    for (const form of forms) {
      if (form.matches(thirdPartyForms) && !form.hasAttribute('autocomplete')) form.autocomplete = 'off';
      passwordRules(form);
    }
  }

  document.addEventListener('focusin', ({ target }) => {
    if (!isField(target)) return;
    prepare(target);
    if (target.type === 'number' && target.required && target.min && target.max) {
      addHint(target, 'Rango permitido: ' + target.min + ' a ' + target.max + '.');
    }
    if (target.matches('textarea[maxlength]')) {
      addHint(target, (target.minLength > 0 ? 'Mínimo ' + target.minLength + ' y máximo ' : 'Máximo ') + target.maxLength + ' caracteres.');
    }
  });
  document.addEventListener('focusout', ({ target }) => {
    if (isField(target) && target.type !== 'radio' && visible(target) && (target.value || target.hasAttribute('data-aura-invalid'))) evaluate(target, true);
  });
  function correction({ target, type }) {
    if (!isField(target)) return;
    if (target.form && (target.autocomplete === 'new-password' || target.autocomplete === 'current-password')) {
      passwordRules(target.form);
      for (const dependent of target.form.querySelectorAll('[data-aura-confirm], [data-aura-different]')) {
        if (dependent !== target && dependent.hasAttribute('data-aura-invalid')) evaluate(dependent, true);
      }
    }
    if (target.form && target.name) {
      for (const dependent of target.form.querySelectorAll('[data-aura-compare-min][data-aura-invalid]')) {
        if (dependent.dataset.auraCompareMin === target.name) evaluate(dependent, true);
      }
    }
    if (target.type === 'radio') {
      const field = groupControl(target);
      if (field.hasAttribute('data-aura-invalid')) evaluate(field, true);
      return;
    }
    if (target.hasAttribute('data-aura-invalid') || (type === 'change' && target.value && target.matches('select, [type=file], [type=date], [type=datetime-local]'))) evaluate(target, true);
  }
  document.addEventListener('input', correction);
  document.addEventListener('change', correction);
  document.addEventListener('invalid', event => {
    if (!isField(event.target) || !visible(event.target)) return;
    event.preventDefault();
    const field = groupControl(event.target);
    evaluate(field, true);
    const form = field.form;
    if (!form || invalid.has(form)) return;
    invalid.set(form, field);
    queueMicrotask(() => {
      if (field.isConnected && visible(field)) field.focus();
      invalid.delete(form);
    });
  }, true);
  document.addEventListener('submit', event => {
    const { target: form, submitter } = event;
    if (submitter?.formNoValidate || form.noValidate) return;
    for (const field of form.elements) {
      if (!isField(field) || !visible(field)) continue;
      if (evaluate(field)) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      evaluate(field, true);
      field.focus();
      return;
    }
  }, true);
  document.addEventListener('reset', ({ target: form }) => queueMicrotask(() => {
    for (const field of form.elements) if (feedback.has(field)) show(field, '');
    passwordRules(form);
  }));

  function begin(form) {
    if (pending.has(form)) return null;
    const buttons = [...form.querySelectorAll('button[type=submit], input[type=submit]')].filter(button => !button.disabled);
    const previous = form.getAttribute('aria-busy');
    const status = document.createElement('p');
    status.className = 'aura-form-hint';
    status.setAttribute('role', 'status');
    status.textContent = 'Enviando. Espera un momento.';
    form.after(status);
    form.setAttribute('aria-busy', 'true');
    for (const button of buttons) button.disabled = true;
    pending.set(form, status);
    return () => {
      status.remove();
      if (previous === null) form.removeAttribute('aria-busy');
      else form.setAttribute('aria-busy', previous);
      for (const button of buttons) button.disabled = false;
      pending.delete(form);
    };
  }

  function errorText(error) {
    return error instanceof TypeError ? 'No se pudo conectar. Revisa tu conexión y vuelve a intentar.' : error.message;
  }

  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) inspect(node);
  }).observe(document.body, { childList: true, subtree: true });
  inspect(document.body);
  window.AuraForms = { begin, show, errorText, passwordChecks, validEmail: value => email.test(value) };
})();
