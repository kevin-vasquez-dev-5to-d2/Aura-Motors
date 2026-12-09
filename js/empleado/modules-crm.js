/**
 * AURA MOTORS — EMPLOYEE WORKSPACE CRM MODULES:
 * CLIENTES (360° ATTIO RECORD DETAIL), CONSULTAS (INBOX + PIPELINE) & AGENDA
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const {
    esc,
    api,
    withLock,
    formatRd,
    formatDate,
    formatDateTime,
    formatRelativeTime,
    statusTag,
    renderEmptyState,
    renderErrorState
  } = ns.utils;
  const crm = window.AuraCustomer360.crmTools(ns, true);

  /* =========================================================================
     MÓDULO 3: CLIENTES (TABLA ATTIO + RECORD DETAIL DRAWER 360°)
     ========================================================================= */
  const cliState = {
    clients: [],
    leads: new Map(),
    scoringAvailable: false,
    search: '',
    segment: 'all',
    priority: 'all',
    sort: 'interaction'
  };

  function toLocalInputValue(dateObj = new Date()) {
    const d = new Date(dateObj);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function validateClientPayload({ name, email, phone, documentId }, { requireEmail = true } = {}) {
    const cleanName = String(name || '').trim();
    if (cleanName.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(cleanName)) {
      return 'El nombre del cliente debe tener al menos 3 caracteres alfabéticos.';
    }
    if (requireEmail) {
      const cleanEmail = String(email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
        return 'Ingrese un correo electrónico válido.';
      }
    }
    const phoneDigits = String(phone || '').replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      return 'El teléfono debe contener entre 10 y 15 dígitos.';
    }
    const cleanDoc = String(documentId || '').trim();
    if (cleanDoc) {
      const docDigits = cleanDoc.replace(/\D/g, '');
      if (docDigits.length !== 9 && docDigits.length !== 11) {
        return 'La Cédula (11 dígitos) o RNC (9 dígitos) no tiene un formato válido.';
      }
    }
    return '';
  }

  function timelineDotClass(kind) {
    if (kind === 'sale') return 'is-sale';
    if (kind === 'reservation') return 'is-res';
    if (kind === 'inquiry' || kind === 'followup') return 'is-inq';
    return '';
  }

  async function openClientDrawer(clientId, activeTab = 'actividad') {
    if (!clientId) return;
    try {
      const data = await api(`/api/empleado/clients/${encodeURIComponent(clientId)}`);
      const c = data.client;
      const inquiries = data.inquiries || [];
      const appointments = data.appointments || [];
      const reservations = data.reservations || [];
      const sales = data.sales || [];
      const financing = data.financing || [];
      const timeline = data.timeline || [];
      const openFollowUps = (c.followUps || []).filter((f) => !f.done);

      const renderTabPanel = (tabKey) => {
        if (tabKey === 'expediente') return '<div data-employee-dossier></div>';
        if (tabKey === 'rewards') return '<div data-employee-rewards></div>';
        if (tabKey === 'consultas') {
          return inquiries.length
            ? `<div class="space-y-2.5">${inquiries.map((inq) => `
                <div class="emp-card-subtle p-3.5 flex items-start justify-between gap-3">
                  <div class="space-y-1 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono-emp text-xs font-semibold">${esc(inq.code)}</span>
                      ${statusTag(inq.status)}
                      <span class="text-[11px] text-[var(--emp-text-muted)]">${esc(inq.channel || 'Web')} · ${formatDateTime(inq.createdAt)}</span>
                    </div>
                    <div class="font-medium text-xs">${esc(inq.vehicleTitle)}</div>
                    <p class="text-xs text-[var(--emp-text-sec)]">${esc(inq.message)}</p>
                  </div>
                  <button type="button" data-cli-open-inq="${esc(inq.id)}" class="emp-btn text-xs py-1 px-2 shrink-0">Abrir consulta</button>
                </div>
              `).join('')}</div>`
            : `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">No hay consultas registradas para este cliente.</p>`;
        }

        if (tabKey === 'agenda') {
          return appointments.length
            ? `<div class="space-y-2.5">${appointments.map((a) => `
                <div class="emp-card-subtle p-3.5 flex items-center justify-between gap-3">
                  <div class="space-y-0.5 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono-emp text-xs font-semibold">${esc(a.code)}</span>
                      ${statusTag(a.status)}
                    </div>
                    <div class="font-medium text-xs">${esc(a.type)} · ${esc(a.vehicleTitle)}</div>
                    <div class="text-[11px] text-[var(--emp-text-muted)]">${esc(a.showroom)} · ${formatDateTime(a.scheduledAt)}</div>
                    ${a.notes ? `<p class="text-xs text-[var(--emp-text-sec)] pt-1">${esc(a.notes)}</p>` : ''}
                  </div>
                  <button type="button" data-cli-open-appt="${esc(a.id)}" class="emp-btn text-xs py-1 px-2 shrink-0">Gestionar</button>
                </div>
              `).join('')}</div>`
            : `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">No hay citas registradas para este cliente.</p>`;
        }

        if (tabKey === 'reservas') {
          return reservations.length
            ? `<div class="space-y-2.5">${reservations.map((r) => `
                <div class="emp-card-subtle p-3.5 flex items-center justify-between gap-3">
                  <div class="space-y-0.5 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono-emp text-xs font-semibold">${esc(r.code)}</span>
                      ${statusTag(r.status)}
                    </div>
                    <div class="font-medium text-xs">${esc(r.vehicleTitle)}</div>
                    <div class="text-[11px] text-[var(--emp-text-muted)]">Vence ${formatDate(r.expiresAt)} · ${esc(r.branch || 'Santo Domingo')}</div>
                  </div>
                  <div class="text-right shrink-0">
                    <div class="font-mono-emp text-xs font-semibold tabular-nums">${formatRd(r.depositAmount)}</div>
                    <div class="text-[10.5px] text-[var(--emp-text-muted)]">Depósito</div>
                  </div>
                </div>
              `).join('')}</div>`
            : `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">Sin reservas asociadas.</p>`;
        }

        if (tabKey === 'compras') {
          return sales.length
            ? `<div class="space-y-2.5">${sales.map((s) => `
                <div class="emp-card-subtle p-3.5 flex items-center justify-between gap-3">
                  <div class="space-y-0.5 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono-emp text-xs font-semibold">${esc(s.code)}</span>
                      <span class="emp-tag emp-tag--green">Cierre Propio</span>
                    </div>
                    <div class="font-medium text-xs">${esc(s.vehicleTitle)}</div>
                    <div class="text-[11px] text-[var(--emp-text-muted)]">${esc(s.paymentMethod)} · ${formatDate(s.soldAt)}</div>
                  </div>
                  <div class="font-mono-emp text-xs font-semibold tabular-nums">${formatRd(s.salePrice)}</div>
                </div>
              `).join('')}</div>`
            : `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">Sin compras registradas bajo tu cartera.</p>`;
        }

        if (tabKey === 'financiamiento') {
          return financing.length
            ? `<div class="space-y-2.5">${financing.map((f) => `
                <div class="emp-card-subtle p-3.5 flex items-center justify-between gap-3">
                  <div class="space-y-0.5 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-mono-emp text-xs font-semibold">${esc(f.code)}</span>
                      ${statusTag(f.status)}
                    </div>
                    <div class="font-medium text-xs">${esc(f.vehicleTitle)}</div>
                    <div class="text-[11px] text-[var(--emp-text-muted)]">${esc(f.bankPartner)} · ${f.months} meses · ${f.annualRatePct}% ref.</div>
                  </div>
                  <div class="text-right shrink-0">
                    <div class="font-mono-emp text-xs font-semibold tabular-nums">${formatRd(f.estimatedMonthly)}/mes</div>
                    <div class="text-[10.5px] text-[var(--emp-text-muted)]">Cuota est.</div>
                  </div>
                </div>
              `).join('')}</div>`
            : `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">Sin simulaciones de financiamiento registradas.</p>`;
        }

        // Actividad (Attio Timeline + Inline Composer)
        return `
          <div class="space-y-4">
            <!-- Composer rápido de Nota o Seguimiento -->
            <form id="emp-cli-activity-form" class="emp-card-subtle p-3.5 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 text-xs">
                  <label class="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="actKind" value="note" checked class="accent-[#DA291C]">
                    <span class="font-medium">Nota comercial</span>
                  </label>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="actKind" value="followup" class="accent-[#DA291C]">
                    <span class="font-medium">Programar seguimiento</span>
                  </label>
                </div>
                <input id="emp-cli-fu-date" type="datetime-local" value="${esc(toLocalInputValue(new Date(Date.now() + 86400000)))}" class="emp-input w-auto py-1 px-2 text-xs hidden">
              </div>
              <textarea id="emp-cli-act-text" rows="2" required placeholder="Registrar llamada, preferencias de modelo, próxima gestión comercial..." class="emp-textarea text-xs"></textarea>
              <div class="flex justify-end">
                <button type="submit" class="emp-btn emp-btn-primary text-xs py-1.5">Guardar en historial</button>
              </div>
            </form>

            ${openFollowUps.length ? `
              <div class="emp-card p-3.5 space-y-2 border-[var(--emp-amber)]/35">
                <div class="flex items-center justify-between">
                  <span class="font-mono-emp text-[10.5px] uppercase tracking-wider text-[var(--emp-amber)] font-semibold">Seguimientos pendientes (${openFollowUps.length})</span>
                </div>
                <div class="space-y-1.5">
                  ${openFollowUps.map((fu) => `
                    <div class="flex items-center justify-between gap-3 py-1.5 border-t border-[var(--emp-border-soft)] first:border-t-0">
                      <div class="min-w-0">
                        <p class="text-xs font-medium">${esc(fu.text)}</p>
                        <p class="text-[11px] font-mono-emp text-[var(--emp-text-muted)]">Para: ${formatDateTime(fu.dueAt)}</p>
                      </div>
                      <button type="button" data-cli-done-fu="${esc(fu.id)}" class="emp-btn text-xs py-1 px-2 shrink-0">Completar</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            <div class="space-y-2">
              <div class="text-xs font-semibold text-[var(--emp-text-sec)]">Línea de tiempo comercial</div>
              ${timeline.length ? `
                <div class="emp-timeline pt-1">
                  ${timeline.map((ev) => `
                    <div class="emp-timeline-item">
                      <span class="emp-timeline-dot ${timelineDotClass(ev.kind)}"></span>
                      <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                          <div class="text-xs font-semibold">${esc(ev.title)}</div>
                          <p class="text-xs text-[var(--emp-text-sec)] mt-0.5 leading-relaxed">${esc(ev.detail)}</p>
                          <div class="text-[11px] text-[var(--emp-text-muted)] mt-1">${esc(ev.actor)}</div>
                        </div>
                        <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)] shrink-0">${esc(formatRelativeTime(ev.at))}</span>
                      </div>
                    </div>
                  `).join('')}
                </div>
              ` : `<p class="text-xs text-[var(--emp-text-muted)] py-4">Sin interacciones registradas aún.</p>`}
            </div>
          </div>
        `;
      };

      const bodyHtml = `
        <!-- Tabs strip estilo Attio -->
        <div class="px-5 bg-[var(--emp-surface)]">
          <div class="emp-tabs">
            <button type="button" data-cli-tab="actividad" class="emp-tab-btn ${activeTab === 'actividad' ? 'is-active' : ''}">Actividad <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${timeline.length}</span></button>
            <button type="button" data-cli-tab="expediente" class="emp-tab-btn ${activeTab === 'expediente' ? 'is-active' : ''}">Historial 360°</button>
            <button type="button" data-cli-tab="consultas" class="emp-tab-btn ${activeTab === 'consultas' ? 'is-active' : ''}">Consultas <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${inquiries.length}</span></button>
            <button type="button" data-cli-tab="agenda" class="emp-tab-btn ${activeTab === 'agenda' ? 'is-active' : ''}">Agenda <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${appointments.length}</span></button>
            <button type="button" data-cli-tab="reservas" class="emp-tab-btn ${activeTab === 'reservas' ? 'is-active' : ''}">Reservas <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${reservations.length}</span></button>
            <button type="button" data-cli-tab="compras" class="emp-tab-btn ${activeTab === 'compras' ? 'is-active' : ''}">Compras <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${sales.length}</span></button>
            <button type="button" data-cli-tab="financiamiento" class="emp-tab-btn ${activeTab === 'financiamiento' ? 'is-active' : ''}">Financiamiento <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${financing.length}</span></button>
            <button type="button" data-cli-tab="rewards" class="emp-tab-btn ${activeTab === 'rewards' ? 'is-active' : ''}">Aura Rewards</button>
          </div>
        </div>

        <!-- 2 Columnas estilo Attio Record Detail -->
        <div class="emp-record-grid">
          <div id="emp-cli-tab-content" class="emp-record-main p-5">
            ${renderTabPanel(activeTab)}
          </div>

          <!-- Inspector derecho (Record Details) -->
          <aside class="emp-record-aside p-5 space-y-5 bg-[var(--emp-sidebar)]">
            <div class="flex items-center justify-between">
              <h4 class="font-display-emp font-semibold text-xs uppercase tracking-wider text-[var(--emp-text-muted)]">Detalles del registro</h4>
              <span class="emp-tag">${esc(c.segment)}</span>
            </div>

            <form id="emp-cli-details-form" class="space-y-3 text-xs">
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Nombre completo</label>
                <input name="name" type="text" value="${esc(c.name)}" required class="emp-input text-xs py-1.5">
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Correo electrónico</label>
                <input type="text" value="${esc(c.email)}" disabled class="emp-input text-xs py-1.5 opacity-70">
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Teléfono / WhatsApp</label>
                <input name="phone" type="text" value="${esc(c.phone)}" required class="emp-input text-xs py-1.5 font-mono-emp">
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div class="space-y-1">
                  <label class="text-[11px] text-[var(--emp-text-muted)] block">Ciudad</label>
                  <input name="city" type="text" value="${esc(c.city)}" class="emp-input text-xs py-1.5">
                </div>
                <div class="space-y-1">
                  <label class="text-[11px] text-[var(--emp-text-muted)] block">Segmento</label>
                  <select name="segment" class="emp-select text-xs py-1.5">
                    ${['Particular', 'VIP Concierge', 'Empresarial / Flota', 'Coleccionista'].map((seg) => `
                      <option value="${esc(seg)}" ${c.segment === seg ? 'selected' : ''}>${esc(seg)}</option>
                    `).join('')}
                  </select>
                </div>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Canal preferido</label>
                <select name="preferredContact" class="emp-select text-xs py-1.5">
                  ${['WhatsApp / Llamada', 'Llamada Telefónica', 'Correo Electrónico', 'Visita Privada Atelier'].map((ch) => `
                    <option value="${esc(ch)}" ${c.preferredContact === ch ? 'selected' : ''}>${esc(ch)}</option>
                  `).join('')}
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Documento / RNC</label>
                <input name="documentId" type="text" value="${esc(c.documentId || '')}" placeholder="001-0000000-0" class="emp-input text-xs py-1.5 font-mono-emp">
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Preferencias / Perfil comercial</label>
                <textarea name="notes" rows="3" class="emp-textarea text-xs">${esc(c.notes || '')}</textarea>
              </div>
              <button type="submit" class="emp-btn emp-btn-primary w-full py-1.5 text-xs">Actualizar ficha</button>
            </form>

            <div class="pt-3 border-t border-[var(--emp-border)] space-y-2 text-xs">
              <div class="text-[11px] text-[var(--emp-text-muted)] flex justify-between">
                <span>Asesor responsable</span>
                <span class="font-medium text-[var(--emp-text)]">${esc(c.ownerAdvisorName)}</span>
              </div>
              <div class="text-[11px] text-[var(--emp-text-muted)] flex justify-between">
                <span>Última interacción</span>
                <span class="font-mono-emp">${formatDate(c.lastInteractionAt)}</span>
              </div>
            </div>

            <div class="pt-3 border-t border-[var(--emp-border)] space-y-2">
              <div class="text-[11px] font-semibold text-[var(--emp-text-muted)] uppercase tracking-wider">Acciones rápidas</div>
              <div class="grid grid-cols-1 gap-1.5">
                <button type="button" id="emp-cli-quick-appt" class="emp-btn justify-start text-xs">+ Agendar cita o test drive</button>
                <button type="button" id="emp-cli-quick-res" class="emp-btn justify-start text-xs">+ Crear reserva de unidad</button>
                <button type="button" id="emp-cli-quick-fin" class="emp-btn justify-start text-xs">Simular financiamiento</button>
              </div>
            </div>
          </aside>
        </div>
      `;

      const headActionsHtml = `
        ${cliState.leads.has(c.id) ? crm.badge(cliState.leads.get(c.id)) : ''}
        <span class="hidden sm:inline font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${esc(c.email)}</span>
      `;

      ns.openDrawer({
        crumb: ['Clientes', c.segment, c.name],
        title: c.name,
        headActionsHtml,
        bodyHtml
      });

      const drawerBody = document.getElementById('emp-drawer-body');
      if (!drawerBody) return;

      const bindMainTabEvents = () => {
        const dossier = drawerBody.querySelector('[data-employee-dossier]');
        if (dossier) {
          void crm.mountDossier(dossier,c.id);
          return;
        }
        const rewards = drawerBody.querySelector('[data-employee-rewards]');
        if (rewards) {
          void window.AuraRewards.portal(rewards,{api,base:'/api/empleado/rewards/'+encodeURIComponent(c.id),staff:true});
          return;
        }
        const form = drawerBody.querySelector('#emp-cli-activity-form');
        const dateInp = drawerBody.querySelector('#emp-cli-fu-date');
        drawerBody.querySelectorAll('input[name="actKind"]').forEach((r) => {
          r.addEventListener('change', () => {
            if (dateInp) dateInp.classList.toggle('hidden', r.value !== 'followup' || !r.checked);
          });
        });

        form?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const kind = drawerBody.querySelector('input[name="actKind"]:checked')?.value || 'note';
          const text = drawerBody.querySelector('#emp-cli-act-text')?.value?.trim();
          if (!text) return;
          try {
            await withLock(`cli-note-${c.id}`, async () => {
              await api(`/api/empleado/clients/${encodeURIComponent(c.id)}/notes`, {
                method: 'POST',
                body: JSON.stringify({
                  kind,
                  text,
                  dueAt: kind === 'followup' && dateInp?.value ? dateInp.value : null
                })
              });
            });
            ns.toast(kind === 'followup' ? 'Seguimiento programado.' : 'Nota comercial guardada.');
            await openClientDrawer(c.id, 'actividad');
            if (ns.state?.activeModule === 'clientes') ns.reload();
          } catch (err) {
            ns.toast(err.message, 'error');
          }
        });

        drawerBody.querySelectorAll('[data-cli-done-fu]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const fid = btn.getAttribute('data-cli-done-fu');
            try {
              await api(`/api/empleado/clients/${encodeURIComponent(c.id)}/followups/${encodeURIComponent(fid)}`, {
                method: 'PATCH',
                body: JSON.stringify({ done: true })
              });
              ns.toast('Seguimiento completado.');
              await openClientDrawer(c.id, 'actividad');
            } catch (err) {
              ns.toast(err.message, 'error');
            }
          });
        });

        drawerBody.querySelectorAll('[data-cli-open-inq]').forEach((btn) => {
          btn.addEventListener('click', () => openInquiryDrawer(btn.getAttribute('data-cli-open-inq')));
        });

        drawerBody.querySelectorAll('[data-cli-open-appt]').forEach((btn) => {
          btn.addEventListener('click', () => openAppointmentDrawer(btn.getAttribute('data-cli-open-appt')));
        });
      };

      drawerBody.querySelectorAll('[data-cli-tab]').forEach((tabBtn) => {
        tabBtn.addEventListener('click', () => {
          const nextTab = tabBtn.getAttribute('data-cli-tab');
          activeTab = nextTab;
          drawerBody.querySelectorAll('[data-cli-tab]').forEach((b) => b.classList.toggle('is-active', b === tabBtn));
          const slot = drawerBody.querySelector('#emp-cli-tab-content');
          if (slot) {
            slot.innerHTML = renderTabPanel(nextTab);
            bindMainTabEvents();
          }
        });
      });

      bindMainTabEvents();

      drawerBody.querySelector('#emp-cli-details-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          name: String(fd.get('name') || '').trim(),
          phone: String(fd.get('phone') || '').trim(),
          city: String(fd.get('city') || '').trim(),
          segment: fd.get('segment'),
          preferredContact: fd.get('preferredContact'),
          documentId: String(fd.get('documentId') || '').trim(),
          notes: fd.get('notes')
        };
        const valErr = validateClientPayload(payload, { requireEmail: false });
        if (valErr) {
          ns.toast(valErr, 'error');
          return;
        }
        try {
          await api(`/api/empleado/clients/${encodeURIComponent(c.id)}`, {
            method: 'PATCH',
            body: JSON.stringify(payload)
          });
          ns.toast('Ficha del cliente actualizada.');
          await openClientDrawer(c.id, activeTab);
          if (ns.state?.activeModule === 'clientes') ns.reload();
        } catch (err) {
          ns.toast(err.message, 'error');
        }
      });

      drawerBody.querySelector('#emp-cli-quick-appt')?.addEventListener('click', () => {
        ns.closeDrawer();
        ns.navigate('agenda').then(() => openCreateAppointmentModal({ clientId: c.id }));
      });
      drawerBody.querySelector('#emp-cli-quick-res')?.addEventListener('click', () => {
        ns.closeDrawer();
        ns.navigate('reservas').then(() => ns.opsActions?.openCreateReservationModal?.({ clientId: c.id }));
      });
      drawerBody.querySelector('#emp-cli-quick-fin')?.addEventListener('click', () => {
        ns.closeDrawer();
        ns.navigate('financiamiento').then(() => ns.opsActions?.openFinancingForVehicle?.('', c.id));
      });
    } catch (err) {
      ns.toast(err.message, 'error');
    }
  }

  function openCreateClientModal() {
    ns.openModal('CRM · Nuevo registro', 'Registrar cliente comercial', `
      <form id="emp-new-client-form" class="space-y-3.5 text-xs">
        <div id="emp-new-cli-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]"></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="space-y-1">
            <label class="font-medium block">Nombre completo *</label>
            <input name="name" type="text" required placeholder="Ej. Alejandro Peña" class="emp-input">
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Correo electrónico *</label>
            <input name="email" type="email" required placeholder="cliente@correo.do" class="emp-input">
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Teléfono / WhatsApp *</label>
            <input name="phone" type="text" required placeholder="+1 (809) 555-0140" class="emp-input font-mono-emp">
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Ciudad</label>
            <input name="city" type="text" value="Santo Domingo" class="emp-input">
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Segmento</label>
            <select name="segment" class="emp-select">
              <option value="Particular">Particular</option>
              <option value="VIP Concierge">VIP Concierge</option>
              <option value="Empresarial / Flota">Empresarial / Flota</option>
              <option value="Coleccionista">Coleccionista</option>
            </select>
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Canal preferido</label>
            <select name="preferredContact" class="emp-select">
              <option value="WhatsApp / Llamada">WhatsApp / Llamada</option>
              <option value="Llamada Telefónica">Llamada Telefónica</option>
              <option value="Correo Electrónico">Correo Electrónico</option>
              <option value="Visita Privada Atelier">Visita Privada Atelier</option>
            </select>
          </div>
        </div>
        <div class="space-y-1">
          <label class="font-medium block">Cédula / RNC (Opcional)</label>
          <input name="documentId" type="text" placeholder="001-0000000-0" class="emp-input font-mono-emp">
        </div>
        <div class="space-y-1">
          <label class="font-medium block">Interés comercial / Notas</label>
          <textarea name="notes" rows="2" placeholder="Modelos de interés, presupuesto o preferencia de entrega..." class="emp-textarea"></textarea>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]">
          <button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button>
          <button type="submit" class="emp-btn emp-btn-primary">Guardar cliente</button>
        </div>
      </form>
    `);

    const form = document.getElementById('emp-new-client-form');
    const errBox = document.getElementById('emp-new-cli-err');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox?.classList.add('hidden');
      const fd = new FormData(form);
      const payload = Object.fromEntries(fd.entries());
      const valErr = validateClientPayload(payload, { requireEmail: true });
      if (valErr) {
        if (errBox) {
          errBox.textContent = valErr;
          errBox.classList.remove('hidden');
        }
        return;
      }
      try {
        const res = await withLock('create-client', () =>
          api('/api/empleado/clients', {
            method: 'POST',
            body: JSON.stringify(payload)
          })
        );
        if (!res) return;
        ns.closeModal();
        ns.toast('Cliente registrado en tu cartera CRM.');
        await ns.reload();
        if (res.client?.id) openClientDrawer(res.client.id);
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
      }
    });
  }

  function renderClientesBody(viewport) {
    const q = cliState.search.trim().toLowerCase();
    const list = cliState.clients
      .filter((c) => {
        const matchQ = !q || `${c.name} ${c.email} ${c.phone} ${c.city} ${c.segment}`.toLowerCase().includes(q);
        const matchSeg = cliState.segment === 'all' || c.segment === cliState.segment;
        const matchPriority = cliState.priority === 'all' || cliState.leads.get(c.id)?.level === cliState.priority;
        return matchQ && matchSeg && matchPriority;
      })
      .sort((a, b) => {
        if (cliState.sort === 'name') return a.name.localeCompare(b.name);
        if (cliState.sort === 'sales') return (b.salesCount || 0) - (a.salesCount || 0);
        if (cliState.sort === 'score') return (cliState.leads.get(b.id)?.score ?? -1) - (cliState.leads.get(a.id)?.score ?? -1);
        return new Date(b.lastInteractionAt || b.createdAt) - new Date(a.lastInteractionAt || a.createdAt);
      });

    viewport.innerHTML = `
      <section class="emp-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Directorio CRM de Clientes</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">${list.length} expedientes accesibles · Haga clic en una fila para abrir el detalle completo estilo Attio</p>
          </div>
          <button id="emp-new-client-btn" type="button" class="emp-btn emp-btn-primary">+ Nuevo cliente</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input id="cli-search" type="search" aria-label="Buscar clientes" value="${esc(cliState.search)}" placeholder="Buscar por nombre, correo, teléfono, ciudad..." class="emp-input lg:col-span-2">
          <select id="cli-segment" aria-label="Filtrar por segmento de cliente" class="emp-select">
            <option value="all" ${cliState.segment === 'all' ? 'selected' : ''}>Todos los segmentos</option>
            ${['Particular', 'VIP Concierge', 'Empresarial / Flota', 'Coleccionista'].map((s) => `
              <option value="${esc(s)}" ${cliState.segment === s ? 'selected' : ''}>${esc(s)}</option>
            `).join('')}
          </select>
          ${cliState.scoringAvailable ? `<select id="cli-lead-priority" aria-label="Filtrar por prioridad comercial" class="emp-select">${crm.levelOptions(cliState.priority)}</select>` : ''}
          <select id="cli-sort" aria-label="Orden de clientes" class="emp-select">
            <option value="interaction" ${cliState.sort === 'interaction' ? 'selected' : ''}>Última interacción</option>
            <option value="name" ${cliState.sort === 'name' ? 'selected' : ''}>Nombre A–Z</option>
            <option value="sales" ${cliState.sort === 'sales' ? 'selected' : ''}>Más compras</option>
            ${cliState.scoringAvailable ? `<option value="score" ${cliState.sort === 'score' ? 'selected' : ''}>Mayor puntuación</option>` : ''}
          </select>
        </div>
      </section>

      ${list.length ? `
        <div class="emp-table-wrap">
          <table class="emp-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Teléfono</th>
                <th>Ciudad</th>
                <th>Segmento</th>
                <th>Consultas / Citas</th>
                <th>Seguimientos</th>
                <th>Puntuación comercial</th>
                <th>Última actividad</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${list.map((c) => `
                <tr class="is-clickable" data-cli-open="${esc(c.id)}">
                  <td>
                    <div class="flex items-center gap-2.5">
                      <span class="w-7 h-7 rounded-md bg-[var(--emp-surface-3)] border border-[var(--emp-border)] flex items-center justify-center font-display-emp font-semibold text-xs shrink-0">${esc((c.name || 'C').slice(0, 2).toUpperCase())}</span>
                      <div class="min-w-0">
                        <div class="font-medium truncate">${esc(c.name)}</div>
                        <div class="text-[11px] font-mono-emp text-[var(--emp-text-muted)] truncate">${esc(c.email)}</div>
                      </div>
                    </div>
                  </td>
                  <td class="font-mono-emp text-xs">${esc(c.phone)}</td>
                  <td class="text-xs">${esc(c.city)}</td>
                  <td><span class="emp-tag">${esc(c.segment)}</span></td>
                  <td class="font-mono-emp text-xs tabular-nums">${c.inquiriesCount} cons. · ${c.appointmentsCount} citas</td>
                  <td class="text-xs">${c.openFollowUpsCount > 0 ? `<span class="emp-tag emp-tag--amber">${c.openFollowUpsCount} pendientes</span>` : '<span class="text-[var(--emp-text-muted)]">Al día</span>'}</td>
                  <td>${crm.badge(cliState.leads.get(c.id))}</td>
                  <td class="text-xs text-[var(--emp-text-muted)]">${esc(formatRelativeTime(c.lastInteractionAt))}</td>
                  <td class="text-right">
                    <button type="button" data-cli-open="${esc(c.id)}" class="emp-btn text-xs py-1 px-2">Expediente</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : renderEmptyState('Sin clientes coincidentes', 'Registre un nuevo prospecto o ajuste los filtros de búsqueda.', `<button type="button" id="emp-empty-new-cli" class="emp-btn emp-btn-primary">+ Registrar cliente</button>`)}
    `;

    viewport.querySelector('#emp-new-client-btn')?.addEventListener('click', openCreateClientModal);
    viewport.querySelector('#emp-empty-new-cli')?.addEventListener('click', openCreateClientModal);

    viewport.querySelector('#cli-search')?.addEventListener('input', (e) => {
      cliState.search = e.target.value;
      renderClientesBody(viewport);
      const inp = viewport.querySelector('#cli-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    viewport.querySelector('#cli-segment')?.addEventListener('change', (e) => {
      cliState.segment = e.target.value;
      renderClientesBody(viewport);
    });
    viewport.querySelector('#cli-sort')?.addEventListener('change', (e) => {
      cliState.sort = e.target.value;
      renderClientesBody(viewport);
      viewport.querySelector('#cli-sort')?.focus({ preventScroll:true });
    });
    viewport.querySelector('#cli-lead-priority')?.addEventListener('change', event => {
      cliState.priority = event.target.value;
      renderClientesBody(viewport);
      viewport.querySelector('#cli-lead-priority')?.focus({ preventScroll:true });
    });
    viewport.querySelectorAll('[data-cli-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openClientDrawer(el.getAttribute('data-cli-open'));
      });
    });
  }

  async function renderClientes(viewport) {
    try {
      const [data, scoring] = await Promise.all([
        api('/api/empleado/clients'),
        crm.loadLeads().catch(() => null)
      ]);
      if (!viewport.isConnected) return;
      cliState.clients = data.clients || [];
      cliState.leads = new Map((scoring?.items || []).map(lead => [lead.id,lead]));
      cliState.scoringAvailable = Boolean(scoring);
      if (!scoring) {
        cliState.priority = 'all';
        if (cliState.sort === 'score') cliState.sort = 'interaction';
      }
      renderClientesBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 4: CONSULTAS COMERCIALES (INBOX + PIPELINE KANBAN)
     ========================================================================= */
  const inqState = {
    inquiries: [],
    statuses: ['Nueva', 'En Seguimiento', 'Cotización Enviada', 'Cerrada / Convertida', 'Descartada'],
    viewMode: 'list',
    statusFilter: 'all',
    ownerFilter: 'all',
    search: ''
  };

  async function openInquiryDrawer(inquiryId) {
    if (!inquiryId) return;
    try {
      const data = await api(`/api/empleado/inquiries/${encodeURIComponent(inquiryId)}`);
      const inq = data.inquiry;
      const veh = data.vehicle;
      const cli = data.client;
      const notes = Array.isArray(inq.notes) ? inq.notes : [];

      const bodyHtml = `
        <div class="p-5 overflow-y-auto flex-1 space-y-5">
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div class="lg:col-span-7 space-y-4">
              <div class="emp-card-subtle p-4 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <span class="font-mono-emp text-xs font-semibold">${esc(inq.code)}</span>
                    ${statusTag(inq.status)}
                  </div>
                  <span class="text-[11px] font-mono-emp text-[var(--emp-text-muted)]">${formatDateTime(inq.createdAt)}</span>
                </div>
                <div class="text-xs text-[var(--emp-text-muted)]">Canal: <strong class="text-[var(--emp-text)]">${esc(inq.channel || 'Portal Web')}</strong> · Asesor: <strong class="text-[var(--emp-text)]">${esc(inq.assignedName || 'Sin asignar')}</strong></div>
                <p class="text-xs text-[var(--emp-text)] leading-relaxed pt-1 border-t border-[var(--emp-border-soft)]">${esc(inq.message)}</p>
              </div>

              ${veh ? `
                <div class="emp-card p-3.5 flex items-center justify-between gap-3">
                  <div class="flex items-center gap-3 min-w-0">
                    <img src="${esc(veh.image)}" alt="" class="w-16 h-11 rounded object-cover border border-[var(--emp-border)] shrink-0">
                    <div class="min-w-0">
                      <div class="font-medium text-xs truncate">${esc(veh.title)}</div>
                      <div class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${esc(veh.sku)} · ${formatRd(veh.priceNumeric)}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    ${statusTag(veh.status)}
                    <button type="button" id="inq-open-appt" class="emp-btn text-xs py-1 px-2">Agendar prueba</button>
                  </div>
                </div>
              ` : ''}

              <!-- Notas internas de seguimiento -->
              <div class="emp-card p-4 space-y-3">
                <h4 class="font-display-emp font-semibold text-sm">Bitácora y notas comerciales</h4>
                <form id="emp-inq-update-form" class="space-y-3 text-xs">
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div class="space-y-1">
                      <label class="text-[11px] text-[var(--emp-text-muted)] block">Estado de gestión</label>
                      <select name="status" class="emp-select text-xs">
                        ${inqState.statuses.map((st) => `<option value="${esc(st)}" ${inq.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
                      </select>
                    </div>
                    <div class="space-y-1">
                      <label class="text-[11px] text-[var(--emp-text-muted)] block">Próximo seguimiento (opcional)</label>
                      <input name="followUpAt" type="datetime-local" value="${inq.followUpAt ? esc(toLocalInputValue(inq.followUpAt)) : ''}" class="emp-input text-xs">
                    </div>
                  </div>
                  <div class="space-y-1">
                    <label class="text-[11px] text-[var(--emp-text-muted)] block">Nueva nota interna</label>
                    <textarea name="noteText" rows="2" placeholder="Detalle de llamada, envío de cotización o acuerdos con el cliente..." class="emp-textarea text-xs"></textarea>
                  </div>
                  <div class="flex flex-wrap justify-between gap-2">
                    ${inq.isUnassigned ? `<button type="button" id="emp-inq-claim-btn" class="emp-btn text-xs">Asignarme esta consulta</button>` : '<span></span>'}
                    <button type="submit" class="emp-btn emp-btn-primary text-xs">Guardar actualización</button>
                  </div>
                </form>

                <div class="divide-y divide-[var(--emp-border-soft)] pt-2">
                  ${notes.length ? notes.map((n) => `
                    <div class="py-2.5 space-y-1">
                      <div class="flex items-center justify-between text-[11px]">
                        <span class="font-semibold">${esc(n.author)}</span>
                        <span class="font-mono-emp text-[var(--emp-text-muted)]">${formatDateTime(n.at)}</span>
                      </div>
                      <p class="text-xs text-[var(--emp-text-sec)]">${esc(n.text)}</p>
                    </div>
                  `).join('') : `<p class="text-xs text-[var(--emp-text-muted)] py-3">Sin notas internas registradas.</p>`}
                </div>
              </div>
            </div>

            <!-- Datos del solicitante -->
            <div class="lg:col-span-5 space-y-4">
              <div class="emp-card p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <h4 class="font-display-emp font-semibold text-sm">Contacto del cliente</h4>
                  ${cli ? `<button type="button" id="inq-open-cli" class="emp-btn text-xs py-1 px-2">Expediente 360° →</button>` : ''}
                </div>
                <dl class="divide-y divide-[var(--emp-border-soft)] text-xs">
                  <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Nombre</dt><dd class="font-medium text-right">${esc(inq.clientName)}</dd></div>
                  <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Correo</dt><dd class="font-mono-emp text-right">${esc(inq.clientEmail)}</dd></div>
                  <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Teléfono</dt><dd class="font-mono-emp text-right">${esc(inq.clientPhone || '—')}</dd></div>
                  <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Seguimiento</dt><dd class="font-mono-emp text-right">${inq.followUpAt ? formatDateTime(inq.followUpAt) : 'Sin programar'}</dd></div>
                </dl>
                ${cli && veh ? `
                  <div class="pt-2 border-t border-[var(--emp-border)] grid grid-cols-1 gap-1.5">
                    <button type="button" id="inq-open-fin" class="emp-btn text-xs justify-start">Simular financiamiento para esta unidad</button>
                    ${veh.status === 'Disponible' ? `<button type="button" id="inq-open-res" class="emp-btn text-xs justify-start">Apartar unidad con reserva</button>` : ''}
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        </div>
      `;

      ns.openDrawer({
        crumb: ['Consultas', inq.code],
        title: inq.clientName,
        headActionsHtml: statusTag(inq.status),
        bodyHtml
      });

      const drawerBody = document.getElementById('emp-drawer-body');
      drawerBody?.querySelector('#emp-inq-claim-btn')?.addEventListener('click', async () => {
        try {
          await api(`/api/empleado/inquiries/${encodeURIComponent(inq.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ claim: true })
          });
          ns.toast('Consulta asignada a tu cartera.');
          await openInquiryDrawer(inq.id);
          if (ns.state?.activeModule === 'consultas') ns.reload();
        } catch (err) {
          ns.toast(err.message, 'error');
        }
      });

      drawerBody?.querySelector('#emp-inq-update-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api(`/api/empleado/inquiries/${encodeURIComponent(inq.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({
              status: fd.get('status'),
              followUpAt: fd.get('followUpAt') || null,
              noteText: fd.get('noteText')
            })
          });
          ns.toast('Consulta actualizada.');
          await openInquiryDrawer(inq.id);
          if (ns.state?.activeModule === 'consultas') ns.reload();
        } catch (err) {
          ns.toast(err.message, 'error');
        }
      });

      drawerBody?.querySelector('#inq-open-cli')?.addEventListener('click', () => openClientDrawer(cli.id));
      drawerBody?.querySelector('#inq-open-appt')?.addEventListener('click', () => {
        ns.closeDrawer();
        ns.navigate('agenda').then(() => openCreateAppointmentModal({ vehicleId: veh?.id, clientId: cli?.id }));
      });
      drawerBody?.querySelector('#inq-open-fin')?.addEventListener('click', () => {
        ns.closeDrawer();
        ns.navigate('financiamiento').then(() => ns.opsActions?.openFinancingForVehicle?.(veh?.id, cli?.id));
      });
      drawerBody?.querySelector('#inq-open-res')?.addEventListener('click', () => {
        ns.closeDrawer();
        ns.navigate('reservas').then(() => ns.opsActions?.openCreateReservationModal?.({ vehicleId: veh?.id, clientId: cli?.id }));
      });
    } catch (err) {
      ns.toast(err.message, 'error');
    }
  }

  function renderConsultasBody(viewport) {
    const q = inqState.search.trim().toLowerCase();
    const list = inqState.inquiries.filter((i) => {
      const matchQ = !q || `${i.code} ${i.clientName} ${i.clientEmail} ${i.vehicleTitle} ${i.message}`.toLowerCase().includes(q);
      const matchSt = inqState.statusFilter === 'all' || i.status === inqState.statusFilter;
      const matchOwner =
        inqState.ownerFilter === 'all' ||
        (inqState.ownerFilter === 'mine' && i.isMine) ||
        (inqState.ownerFilter === 'unassigned' && i.isUnassigned);
      return matchQ && matchSt && matchOwner;
    });

    viewport.innerHTML = `
      <section class="emp-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Bandeja de consultas y leads comerciales</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">${list.length} consultas visibles (asignadas a ti o disponibles en cola del showroom)</p>
          </div>
          <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
            <button type="button" data-inq-view="list" class="px-2.5 py-1 rounded ${inqState.viewMode === 'list' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Lista</button>
            <button type="button" data-inq-view="kanban" class="px-2.5 py-1 rounded ${inqState.viewMode === 'kanban' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Pipeline</button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input id="inq-search" type="search" value="${esc(inqState.search)}" placeholder="Buscar código, cliente, vehículo..." class="emp-input sm:col-span-2">
          <select id="inq-status-filter" aria-label="Filtrar por estado de consulta" class="emp-select">
            <option value="all" ${inqState.statusFilter === 'all' ? 'selected' : ''}>Todos los estados</option>
            ${inqState.statuses.map((st) => `<option value="${esc(st)}" ${inqState.statusFilter === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
          <select id="inq-owner-filter" aria-label="Filtrar por responsable de consulta" class="emp-select">
            <option value="all" ${inqState.ownerFilter === 'all' ? 'selected' : ''}>Todas (Mías + Cola)</option>
            <option value="mine" ${inqState.ownerFilter === 'mine' ? 'selected' : ''}>Solo asignadas a mí</option>
            <option value="unassigned" ${inqState.ownerFilter === 'unassigned' ? 'selected' : ''}>Cola sin asignar</option>
          </select>
        </div>
      </section>

      ${!list.length ? renderEmptyState('Sin consultas en esta vista', 'No hay solicitudes que coincidan con los filtros actuales.') : (
        inqState.viewMode === 'kanban'
          ? `
            <div class="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3 items-start">
              ${inqState.statuses.map((st) => {
                const colItems = list.filter((x) => x.status === st);
                return `
                  <div class="emp-card p-3 space-y-2.5 bg-[var(--emp-surface-2)]/40">
                    <div class="flex items-center justify-between border-b border-[var(--emp-border)] pb-2">
                      ${statusTag(st)}
                      <span class="font-mono-emp text-xs text-[var(--emp-text-muted)]">${colItems.length}</span>
                    </div>
                    <div class="space-y-2">
                      ${colItems.length ? colItems.map((i) => `
                        <div class="emp-card p-3 space-y-1.5 cursor-pointer hover:border-[var(--emp-text-muted)]" data-inq-open="${esc(i.id)}">
                          <div class="flex items-center justify-between text-[11px] font-mono-emp text-[var(--emp-text-muted)]">
                            <span>${esc(i.code)}</span>
                            <span>${esc(formatRelativeTime(i.updatedAt || i.createdAt))}</span>
                          </div>
                          <div class="font-medium text-xs truncate">${esc(i.clientName)}</div>
                          <div class="text-[11.5px] text-[var(--emp-text-sec)] truncate">${esc(i.vehicleTitle)}</div>
                          <div class="flex items-center justify-between pt-1">
                            <span class="text-[10.5px] ${i.isUnassigned ? 'text-[var(--emp-amber)]' : 'text-[var(--emp-text-muted)]'}">${i.isUnassigned ? 'Sin asignar' : esc(i.assignedName)}</span>
                            ${i.isUnassigned ? `<button type="button" data-inq-claim="${esc(i.id)}" class="emp-btn text-[11px] py-0.5 px-2">Tomar</button>` : ''}
                          </div>
                        </div>
                      `).join('') : `<p class="text-[11px] text-[var(--emp-text-muted)] py-4 text-center">Vacío</p>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `
          : `
            <div class="emp-table-wrap">
              <table class="emp-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Cliente</th>
                    <th>Vehículo</th>
                    <th>Canal</th>
                    <th>Estado</th>
                    <th>Asignación</th>
                    <th>Actualizada</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${list.map((i) => `
                    <tr class="is-clickable" data-inq-open="${esc(i.id)}">
                      <td class="font-mono-emp text-xs">${esc(i.code)}</td>
                      <td>
                        <div class="font-medium">${esc(i.clientName)}</div>
                        <div class="text-[11px] font-mono-emp text-[var(--emp-text-muted)]">${esc(i.clientPhone || i.clientEmail)}</div>
                      </td>
                      <td class="max-w-[220px] truncate">${esc(i.vehicleTitle)}</td>
                      <td class="text-xs">${esc(i.channel || 'Web')}</td>
                      <td>${statusTag(i.status)}</td>
                      <td class="text-xs">${i.isUnassigned ? '<span class="text-[var(--emp-amber)] font-medium">Sin asignar</span>' : esc(i.assignedName)}</td>
                      <td class="text-xs text-[var(--emp-text-muted)]">${esc(formatRelativeTime(i.updatedAt || i.createdAt))}</td>
                      <td class="text-right space-x-1 whitespace-nowrap">
                        ${i.isUnassigned ? `<button type="button" data-inq-claim="${esc(i.id)}" class="emp-btn text-xs py-1 px-2">Tomar</button>` : ''}
                        <button type="button" data-inq-open="${esc(i.id)}" class="emp-btn text-xs py-1 px-2">Atender</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `
      )}
    `;

    viewport.querySelectorAll('[data-inq-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        inqState.viewMode = btn.getAttribute('data-inq-view');
        renderConsultasBody(viewport);
      });
    });

    viewport.querySelector('#inq-search')?.addEventListener('input', (e) => {
      inqState.search = e.target.value;
      renderConsultasBody(viewport);
      const inp = viewport.querySelector('#inq-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    viewport.querySelector('#inq-status-filter')?.addEventListener('change', (e) => {
      inqState.statusFilter = e.target.value;
      renderConsultasBody(viewport);
    });
    viewport.querySelector('#inq-owner-filter')?.addEventListener('change', (e) => {
      inqState.ownerFilter = e.target.value;
      renderConsultasBody(viewport);
    });

    viewport.querySelectorAll('[data-inq-claim]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-inq-claim');
        try {
          await api(`/api/empleado/inquiries/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ claim: true })
          });
          ns.toast('Consulta asignada a tu cartera.');
          renderConsultas(viewport);
        } catch (err) {
          ns.toast(err.message, 'error');
        }
      });
    });

    viewport.querySelectorAll('[data-inq-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openInquiryDrawer(el.getAttribute('data-inq-open'));
      });
    });
  }

  async function renderConsultas(viewport) {
    try {
      const data = await api('/api/empleado/inquiries');
      inqState.inquiries = data.inquiries || [];
      if (Array.isArray(data.statuses)) inqState.statuses = data.statuses;
      renderConsultasBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 5: AGENDA COMERCIAL (MES / SEMANA / DÍA / LISTA)
     ========================================================================= */
  const agendaState = {
    appointments: [],
    statuses: ['Programada', 'Confirmada', 'Reprogramada', 'Completada', 'Cancelada'],
    viewMode: 'month',
    cursorDate: new Date(),
    typeFilter: 'all'
  };

  function dateKeyLocal(d) {
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  async function openCreateAppointmentModal(opts = {}) {
    try {
      const [cliRes, vehRes] = await Promise.all([
        api('/api/empleado/clients'),
        api('/api/empleado/vehicles')
      ]);
      const clients = cliRes.clients || [];
      const vehicles = (vehRes.vehicles || []).filter((v) => v.status !== 'Vendido');
      const defaultDate = opts.date ? new Date(`${opts.date}T10:00:00`) : new Date(Date.now() + 3600000);

      ns.openModal('Agenda comercial', 'Agendar cita, test drive o entrega', `
        <form id="emp-new-appt-form" class="space-y-3.5 text-xs">
          <div id="emp-new-appt-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]"></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-medium block">Cliente *</label>
              <select name="clientId" required class="emp-select">
                <option value="">Seleccionar cliente...</option>
                ${clients.map((c) => `<option value="${esc(c.id)}" ${opts.clientId === c.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.phone)})</option>`).join('')}
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Vehículo (Disponible o Reservado) *</label>
              <select name="vehicleId" required class="emp-select">
                <option value="">Seleccionar unidad...</option>
                ${vehicles.map((v) => `<option value="${esc(v.id)}" ${opts.vehicleId === v.id ? 'selected' : ''}>${esc(v.title)} · ${esc(v.status)}</option>`).join('')}
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Fecha y hora *</label>
              <input name="scheduledAt" type="datetime-local" required value="${esc(toLocalInputValue(defaultDate))}" class="emp-input">
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Tipo de encuentro *</label>
              <select name="type" class="emp-select">
                <option value="Prueba de Manejo">Prueba de Manejo</option>
                <option value="Visita Privada">Visita Privada</option>
                <option value="Entrega de Vehículo">Entrega de Vehículo</option>
                <option value="Seguimiento">Seguimiento</option>
                <option value="Inspección Técnica Atelier">Inspección Técnica Atelier</option>
              </select>
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Showroom / Sede</label>
              <input name="showroom" type="text" value="Atelier Santo Domingo" class="emp-input">
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Licencia de conducir (Prueba)</label>
              <input name="driverLicense" type="text" placeholder="Opcional" class="emp-input font-mono-emp">
            </div>
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Notas preparatorias</label>
            <textarea name="notes" rows="2" placeholder="Preparar ficha técnica, ruta de test drive o tasación..." class="emp-textarea"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]">
            <button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button>
            <button type="submit" class="emp-btn emp-btn-primary">Confirmar cita</button>
          </div>
        </form>
      `);

      const form = document.getElementById('emp-new-appt-form');
      const errBox = document.getElementById('emp-new-appt-err');
      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errBox?.classList.add('hidden');
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        const schedMs = new Date(payload.scheduledAt).getTime();
        if (!payload.clientId || !payload.vehicleId) {
          if (errBox) {
            errBox.textContent = 'Seleccione un cliente y un vehículo válidos.';
            errBox.classList.remove('hidden');
          }
          return;
        }
        if (Number.isNaN(schedMs) || schedMs < Date.now() - 5 * 60000) {
          if (errBox) {
            errBox.textContent = 'La fecha y hora de la cita no puede estar en el pasado.';
            errBox.classList.remove('hidden');
          }
          return;
        }
        try {
          const res = await withLock('create-appt', () =>
            api('/api/empleado/appointments', {
              method: 'POST',
              body: JSON.stringify(payload)
            })
          );
          if (!res) return;
          ns.closeModal();
          ns.toast(`Cita ${res.appointment.code} agendada.`);
          if (ns.state?.activeModule === 'agenda') ns.reload();
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.classList.remove('hidden');
          }
        }
      });
    } catch (err) {
      ns.toast(err.message, 'error');
    }
  }

  function openAppointmentDrawer(apptId) {
    const appt = agendaState.appointments.find((a) => a.id === apptId);
    if (!appt) return;

    const bodyHtml = `
      <div class="p-5 overflow-y-auto flex-1 space-y-5 text-xs">
        <div class="emp-card-subtle p-4 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="font-mono-emp font-semibold">${esc(appt.code)}</span>
              ${statusTag(appt.status)}
            </div>
            <span class="font-mono-emp text-[var(--emp-text-muted)]">${formatDateTime(appt.scheduledAt)}</span>
          </div>
          <div class="text-sm font-semibold">${esc(appt.type)} · ${esc(appt.vehicleTitle)}</div>
          <div class="text-[var(--emp-text-muted)]">Cliente: <strong class="text-[var(--emp-text)]">${esc(appt.clientName)}</strong> (${esc(appt.clientPhone || '—')}) · ${esc(appt.showroom)}</div>
        </div>

        <form id="emp-appt-edit-form" class="emp-card p-4 space-y-3">
          <h4 class="font-display-emp font-semibold text-sm">Gestionar o reprogramar</h4>
          <div id="emp-appt-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]"></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="text-[11px] text-[var(--emp-text-muted)] block">Estado</label>
              <select name="status" class="emp-select">
                ${agendaState.statuses.map((st) => `<option value="${esc(st)}" ${appt.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
              </select>
            </div>
            <div class="space-y-1">
              <label class="text-[11px] text-[var(--emp-text-muted)] block">Nueva fecha y hora</label>
              <input name="scheduledAt" type="datetime-local" value="${esc(toLocalInputValue(appt.scheduledAt))}" class="emp-input">
            </div>
            <div class="space-y-1 sm:col-span-2">
              <label class="text-[11px] text-[var(--emp-text-muted)] block">Tipo de encuentro</label>
              <select name="type" class="emp-select">
                ${['Prueba de Manejo', 'Visita Privada', 'Entrega de Vehículo', 'Seguimiento', 'Inspección Técnica Atelier'].map((t) => `
                  <option value="${esc(t)}" ${appt.type === t ? 'selected' : ''}>${esc(t)}</option>
                `).join('')}
              </select>
            </div>
            <div class="space-y-1 sm:col-span-2">
              <label class="text-[11px] text-[var(--emp-text-muted)] block">Notas</label>
              <textarea name="notes" rows="2" class="emp-textarea">${esc(appt.notes || '')}</textarea>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--emp-border)]">
            <div class="flex flex-wrap gap-1.5">
              <button type="button" data-appt-quick-status="Confirmada" class="emp-btn text-xs">Confirmar</button>
              <button type="button" data-appt-quick-status="Completada" class="emp-btn text-xs text-[var(--emp-green)]">Completar</button>
              <button type="button" data-appt-quick-status="Cancelada" class="emp-btn text-xs text-[#DA291C]">Cancelar cita</button>
            </div>
            <button type="submit" class="emp-btn emp-btn-primary text-xs">Guardar cambios</button>
          </div>
        </form>

        ${appt.clientId ? `
          <div class="flex justify-end">
            <button type="button" id="emp-appt-go-cli" class="emp-btn text-xs">Abrir expediente del cliente →</button>
          </div>
        ` : ''}
      </div>
    `;

    ns.openDrawer({
      crumb: ['Agenda', appt.code],
      title: `${appt.type} · ${appt.clientName}`,
      headActionsHtml: statusTag(appt.status),
      bodyHtml
    });

    const drawerBody = document.getElementById('emp-drawer-body');
    const errBox = drawerBody?.querySelector('#emp-appt-err');

    drawerBody?.querySelectorAll('[data-appt-quick-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.getAttribute('data-appt-quick-status');
        try {
          await api(`/api/empleado/appointments/${encodeURIComponent(appt.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: nextStatus })
          });
          ns.toast(`Cita marcada como ${nextStatus}.`);
          ns.closeDrawer();
          ns.reload();
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.classList.remove('hidden');
          }
        }
      });
    });

    drawerBody?.querySelector('#emp-appt-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox?.classList.add('hidden');
      const fd = new FormData(e.target);
      const nextStatus = fd.get('status');
      const scheduledAt = String(fd.get('scheduledAt') || '');
      const schedMs = new Date(scheduledAt).getTime();
      if ((nextStatus === 'Programada' || nextStatus === 'Confirmada' || nextStatus === 'Reprogramada') && (Number.isNaN(schedMs) || schedMs < Date.now() - 5 * 60000)) {
        if (errBox) {
          errBox.textContent = 'Para citas activas o reprogramadas, indique una fecha futura válida.';
          errBox.classList.remove('hidden');
        }
        return;
      }
      try {
        await api(`/api/empleado/appointments/${encodeURIComponent(appt.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: nextStatus,
            scheduledAt,
            type: fd.get('type'),
            notes: fd.get('notes')
          })
        });
        ns.toast('Cita actualizada.');
        ns.closeDrawer();
        ns.reload();
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message;
          errBox.classList.remove('hidden');
        }
      }
    });

    drawerBody?.querySelector('#emp-appt-go-cli')?.addEventListener('click', () => openClientDrawer(appt.clientId));
  }

  function renderAgendaBody(viewport) {
    const filtered = agendaState.appointments.filter((a) => agendaState.typeFilter === 'all' || a.type === agendaState.typeFilter);
    const cur = new Date(agendaState.cursorDate);
    const todayKey = dateKeyLocal(new Date());

    let rangeLabel = '';
    if (agendaState.viewMode === 'month') {
      rangeLabel = cur.toLocaleDateString('es-DO', { month: 'long', year: 'numeric' });
    } else if (agendaState.viewMode === 'week') {
      const start = new Date(cur);
      const day = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - day);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      rangeLabel = `${formatDate(start)} — ${formatDate(end)}`;
    } else if (agendaState.viewMode === 'day') {
      rangeLabel = cur.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
    } else {
      rangeLabel = `${filtered.length} citas registradas`;
    }

    let calendarHtml = '';
    if (agendaState.viewMode === 'month') {
      const year = cur.getFullYear();
      const month = cur.getMonth();
      const firstOfMonth = new Date(year, month, 1);
      const startOffset = (firstOfMonth.getDay() + 6) % 7;
      const gridStart = new Date(year, month, 1 - startOffset);
      const cells = [];
      for (let i = 0; i < 42; i++) {
        const cellDate = new Date(gridStart);
        cellDate.setDate(gridStart.getDate() + i);
        const key = dateKeyLocal(cellDate);
        const dayEvents = filtered.filter((a) => dateKeyLocal(a.scheduledAt) === key);
        cells.push({ cellDate, key, isOutside: cellDate.getMonth() !== month, isToday: key === todayKey, dayEvents });
      }
      calendarHtml = `
        <div class="emp-cal-month-grid">
          ${['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => `<div class="emp-cal-head-cell">${d}</div>`).join('')}
          ${cells.map((c) => `
            <div class="emp-cal-day-cell ${c.isOutside ? 'is-outside' : ''} ${c.isToday ? 'is-today' : ''}">
              <div class="flex items-center justify-between text-[11px]">
                <span class="font-mono-emp ${c.isToday ? 'font-bold text-[var(--emp-blue)]' : 'text-[var(--emp-text-muted)]'}">${c.cellDate.getDate()}</span>
                <button type="button" data-cal-add-date="${esc(c.key)}" class="text-[var(--emp-text-muted)] hover:text-[var(--emp-accent)] px-1" title="Agendar este día">+</button>
              </div>
              <div class="space-y-1">
                ${c.dayEvents.slice(0, 3).map((ev) => `
                  <button type="button" data-appt-open="${esc(ev.id)}" class="emp-cal-event-chip" title="${esc(ev.type)} · ${esc(ev.clientName)}">
                    <span class="font-mono-emp text-[10px] text-[var(--emp-text-muted)]">${new Date(ev.scheduledAt).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })}</span>
                    ${esc(ev.clientName)}
                  </button>
                `).join('')}
                ${c.dayEvents.length > 3 ? `<div class="text-[10px] font-mono-emp text-[var(--emp-text-muted)]">+${c.dayEvents.length - 3} más</div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (agendaState.viewMode === 'week') {
      const start = new Date(cur);
      const day = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - day);
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const key = dateKeyLocal(d);
        return { d, key, isToday: key === todayKey, events: filtered.filter((a) => dateKeyLocal(a.scheduledAt) === key) };
      });
      calendarHtml = `
        <div class="grid grid-cols-1 md:grid-cols-7 gap-2.5">
          ${days.map((col) => `
            <div class="emp-card p-3 space-y-2 ${col.isToday ? 'border-[var(--emp-blue)]' : ''}">
              <div class="flex items-center justify-between border-b border-[var(--emp-border)] pb-1.5">
                <div class="text-xs font-semibold capitalize">${col.d.toLocaleDateString('es-DO', { weekday: 'short', day: 'numeric' })}</div>
                <button type="button" data-cal-add-date="${esc(col.key)}" class="text-xs text-[var(--emp-text-muted)] hover:text-[var(--emp-accent)]">+</button>
              </div>
              <div class="space-y-1.5">
                ${col.events.length ? col.events.map((ev) => `
                  <button type="button" data-appt-open="${esc(ev.id)}" class="w-full text-left emp-card-subtle p-2 space-y-1 hover:border-[var(--emp-accent)]">
                    <div class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${new Date(ev.scheduledAt).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })}</div>
                    <div class="font-medium text-xs truncate">${esc(ev.clientName)}</div>
                    <div class="text-[10.5px] text-[var(--emp-text-sec)] truncate">${esc(ev.type)}</div>
                    ${statusTag(ev.status)}
                  </button>
                `).join('') : `<p class="text-[11px] text-[var(--emp-text-muted)] py-3 text-center">Libre</p>`}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (agendaState.viewMode === 'day') {
      const key = dateKeyLocal(cur);
      const dayEvents = filtered.filter((a) => dateKeyLocal(a.scheduledAt) === key);
      calendarHtml = dayEvents.length
        ? `<div class="emp-card divide-y divide-[var(--emp-border-soft)]">${dayEvents.map((ev) => `
            <div class="p-4 flex items-center justify-between gap-4 hover:bg-[var(--emp-surface-2)] cursor-pointer" data-appt-open="${esc(ev.id)}">
              <div class="flex items-center gap-4 min-w-0">
                <div class="font-mono-emp text-sm font-semibold w-16 shrink-0">${new Date(ev.scheduledAt).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })}</div>
                <div class="min-w-0">
                  <div class="font-semibold text-xs">${esc(ev.type)} · ${esc(ev.clientName)}</div>
                  <div class="text-xs text-[var(--emp-text-muted)] truncate">${esc(ev.vehicleTitle)} · ${esc(ev.showroom)}</div>
                </div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${statusTag(ev.status)}
                <button type="button" data-appt-open="${esc(ev.id)}" class="emp-btn text-xs py-1 px-2">Gestionar</button>
              </div>
            </div>
          `).join('')}</div>`
        : renderEmptyState('Sin citas programadas este día', 'Puede agendar una prueba de manejo o visita privada.', `<button type="button" data-cal-add-date="${esc(key)}" class="emp-btn emp-btn-primary">+ Agendar este día</button>`);
    } else {
      calendarHtml = filtered.length ? `
        <div class="emp-table-wrap">
          <table class="emp-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Fecha y hora</th>
                <th>Tipo</th>
                <th>Cliente</th>
                <th>Vehículo</th>
                <th>Sede</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((a) => `
                <tr class="is-clickable" data-appt-open="${esc(a.id)}">
                  <td class="font-mono-emp text-xs">${esc(a.code)}</td>
                  <td class="font-mono-emp text-xs">${formatDateTime(a.scheduledAt)}</td>
                  <td class="text-xs font-medium">${esc(a.type)}</td>
                  <td class="text-xs">${esc(a.clientName)}</td>
                  <td class="text-xs max-w-[200px] truncate">${esc(a.vehicleTitle)}</td>
                  <td class="text-xs text-[var(--emp-text-muted)]">${esc(a.showroom)}</td>
                  <td>${statusTag(a.status)}</td>
                  <td class="text-right"><button type="button" data-appt-open="${esc(a.id)}" class="emp-btn text-xs py-1 px-2">Gestionar</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : renderEmptyState('Agenda vacía', 'No hay citas registradas bajo este filtro.');
    }

    viewport.innerHTML = `
      <section class="emp-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex items-center gap-1">
              <button type="button" id="ag-prev" class="emp-btn px-2.5 py-1">&lt;</button>
              <button type="button" id="ag-today" class="emp-btn px-2.5 py-1 text-xs">Hoy</button>
              <button type="button" id="ag-next" class="emp-btn px-2.5 py-1">&gt;</button>
            </div>
            <h2 class="font-display-emp font-semibold text-base capitalize ml-1">${esc(rangeLabel)}</h2>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select id="ag-type-filter" aria-label="Filtrar por tipo de cita" class="emp-select w-auto py-1.5 text-xs">
              <option value="all" ${agendaState.typeFilter === 'all' ? 'selected' : ''}>Todos los tipos</option>
              ${['Prueba de Manejo', 'Visita Privada', 'Entrega de Vehículo', 'Seguimiento', 'Inspección Técnica Atelier'].map((t) => `
                <option value="${esc(t)}" ${agendaState.typeFilter === t ? 'selected' : ''}>${esc(t)}</option>
              `).join('')}
            </select>
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
              ${[['month', 'Mes'], ['week', 'Semana'], ['day', 'Día'], ['list', 'Lista']].map(([k, lbl]) => `
                <button type="button" data-ag-view="${k}" class="px-2.5 py-1 rounded ${agendaState.viewMode === k ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">${lbl}</button>
              `).join('')}
            </div>
            <button type="button" id="ag-new-btn" class="emp-btn emp-btn-primary">+ Agendar cita</button>
          </div>
        </div>
      </section>

      ${calendarHtml}
    `;

    viewport.querySelector('#ag-new-btn')?.addEventListener('click', () => openCreateAppointmentModal());
    viewport.querySelectorAll('[data-ag-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        agendaState.viewMode = btn.getAttribute('data-ag-view');
        renderAgendaBody(viewport);
      });
    });
    viewport.querySelector('#ag-type-filter')?.addEventListener('change', (e) => {
      agendaState.typeFilter = e.target.value;
      renderAgendaBody(viewport);
    });
    viewport.querySelector('#ag-today')?.addEventListener('click', () => {
      agendaState.cursorDate = new Date();
      renderAgendaBody(viewport);
    });
    viewport.querySelector('#ag-prev')?.addEventListener('click', () => {
      const d = new Date(agendaState.cursorDate);
      if (agendaState.viewMode === 'month') d.setMonth(d.getMonth() - 1);
      else if (agendaState.viewMode === 'week') d.setDate(d.getDate() - 7);
      else d.setDate(d.getDate() - 1);
      agendaState.cursorDate = d;
      renderAgendaBody(viewport);
    });
    viewport.querySelector('#ag-next')?.addEventListener('click', () => {
      const d = new Date(agendaState.cursorDate);
      if (agendaState.viewMode === 'month') d.setMonth(d.getMonth() + 1);
      else if (agendaState.viewMode === 'week') d.setDate(d.getDate() + 7);
      else d.setDate(d.getDate() + 1);
      agendaState.cursorDate = d;
      renderAgendaBody(viewport);
    });

    viewport.querySelectorAll('[data-cal-add-date]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openCreateAppointmentModal({ date: btn.getAttribute('data-cal-add-date') });
      });
    });
    viewport.querySelectorAll('[data-appt-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openAppointmentDrawer(el.getAttribute('data-appt-open'));
      });
    });
  }

  async function renderAgenda(viewport) {
    try {
      const data = await api('/api/empleado/appointments');
      agendaState.appointments = data.appointments || [];
      if (Array.isArray(data.statuses)) agendaState.statuses = data.statuses;
      renderAgendaBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  ns.modules = ns.modules || {};
  ns.modules.clientes = renderClientes;
  ns.modules.consultas = renderConsultas;
  ns.modules.agenda = renderAgenda;

  ns.crmActions = {
    openClientDrawer,
    openCreateClientModal,
    openInquiryDrawer,
    openCreateAppointmentModal,
    openAppointmentDrawer
  };
})(window.AuraEmployee);
