/**
 * Commercial scoring and the shared detail inside the existing CRM panels.
 */
(() => {
  const levels = [
    ['frio', 'Frío'],
    ['interesado', 'Interesado'],
    ['potencial', 'Potencial'],
    ['alto', 'Alta prioridad']
  ];
  const ruleNames = {
    consulta:'Solicitud de información', favorito:'Vehículo en favoritos',
    studio:'Configuración Aura Studio enviada', financiamiento:'Solicitud de financiamiento',
    cita:'Cita comercial completada', prueba:'Prueba de manejo completada', tradein:'Solicitud de Trade-In',
    cotizacion:'Solicitud de cotización', cotizacion_aceptada:'Cotización aceptada', reserva:'Reserva activa'
  };
  const eventNames = {
    registration:'Registro', inquiry:'Consulta', opportunity:'Oportunidad', opportunity_change:'Cambio de etapa',
    quote:'Cotización', reservation:'Reserva', appointment:'Cita', test_drive:'Prueba de manejo',
    financing:'Financiamiento', trade_in:'Trade-In', sale:'Compra', delivery:'Entrega',
    after_sales:'Posventa', studio:'Aura Studio', comparison:'Comparación', waitlist:'Lista de espera',
    message:'Comunicación', rewards_level:'Aura Rewards', experience:'Experiencia', note:'Nota', follow_up:'Seguimiento'
  };
  const staffRecords = {
    consultas:'data-inq-open', oportunidades:'data-opp-open', cotizaciones:'data-open-quote',
    reservas:'data-res-open', agenda:'data-appt-open', financiamiento:'data-fin-open',
    ventas:'data-sale-open', comparaciones:null, pruebasManejo:null
  };
  const adminRecords = {
    consultas:'data-inq-status', reservas:'data-res-assign', citas:'data-appt-resched',
    financiamiento:'data-fin-status', tradein:null, ventas:'data-sales-document', entregas:null,
    posventa:'data-pos-id', studioAdmin:null, supervisionCrm:null, rewards:null
  };
  const levelName = level => levels.find(([key]) => key === level)?.[1] || level || 'Sin clasificación';
  const displayNumber = value => new Intl.NumberFormat('es-DO').format(Number(value) || 0);

  function crmTools(ns, staff) {
    const { api, esc, formatDate, formatDateTime } = ns.utils;
    const base = '/api/' + (staff ? 'empleado' : 'admin') + '/inteligencia-comercial';
    const button = staff ? 'emp-btn' : 'adm-btn';
    const input = staff ? 'emp-input' : 'adm-input';
    const card = staff ? 'emp-card-subtle' : 'admin-card-subtle';
    const muted = staff ? 'text-[var(--emp-text-muted)]' : 'text-[var(--adm-text-muted)]';
    const records = staff ? staffRecords : adminRecords;
    const levelOptions = selected => '<option value="all">Todas las prioridades</option>' +
      levels.map(([value,label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`).join('');
    const badge = lead => {
      if (!lead) return `<span class="${muted}">—</span>`;
      const variant = staff
        ? { alto:'emp-tag--red', potencial:'emp-tag--amber', interesado:'emp-tag--blue' }[lead.level] || ''
        : { alto:'adm-badge-red', potencial:'adm-badge-gold', interesado:'adm-badge-green' }[lead.level] || 'adm-badge-muted';
      return `<span class="${staff ? 'emp-tag' : 'adm-badge'} ${variant}">${esc(levelName(lead.level))} · ${esc(lead.score)}/100</span>`;
    };

    const subheading = (title, summary) => `<div><h4 class="font-semibold text-sm">${esc(title)}</h4>
      ${summary ? `<p class="${muted}">${esc(summary)}</p>` : ''}</div>`;
    const row = (title, value) => `<div><dt class="${muted}">${esc(title)}</dt><dd class="font-medium break-words">${esc(value ?? '—')}</dd></div>`;
    const detailsList = (title, entries) => entries.length ? `<details class="space-y-2">
      <summary class="cursor-pointer font-semibold">${esc(title)} (${entries.length})</summary>
      <ul class="space-y-1 list-disc pl-5">${entries.map(entry => `<li>${esc(entry)}</li>`).join('')}</ul>
    </details>` : '';

    function leadCard(lead) {
      if (!lead) return `<p class="${muted}">No hay puntuación comercial disponible para este expediente.</p>`;
      const events = lead.events || [];
      return `<section class="${card} p-3 space-y-2 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="font-semibold text-sm">Puntuación comercial</h4>${badge(lead)}
        </div>
        ${lead.lastActivity ? `<p class="${muted}">Última actividad · ${esc(formatDateTime(lead.lastActivity))}</p>` : ''}
        ${lead.recommendation ? `<p>${esc(lead.recommendation)}</p>` : ''}
        <details class="space-y-2">
          <summary class="font-semibold cursor-pointer">Motivos e historial de puntuación</summary>
          <p class="${muted}">Indicador interno basado en reglas comerciales.</p>
          ${events.length ? `<ul class="space-y-2">${events.map(event => {
            const points = Number(event.points) || 0;
            return `<li class="flex flex-wrap justify-between gap-x-2 gap-y-0.5">
              <span>${esc(event.title || ruleNames[event.kind] || event.kind)}${event.at ? ` · <time datetime="${esc(event.at)}">${esc(formatDateTime(event.at))}</time>` : ''}</span>
              <span class="tabular-nums">${event.applied === false ? 'No cuenta' : (points > 0 ? '+' : '') + points + ' pts'}</span>
            </li>`;
          }).join('')}</ul>` : `<p class="${muted}">Aún no hay eventos de puntuación registrados.</p>`}
        </details>
      </section>`;
    }

    async function loadLead(node, id) {
      if (!node || !id) return;
      node.innerHTML = '<p role="status">Consultando puntuación comercial…</p>';
      try {
        const response = await api(base + '/leads/' + encodeURIComponent(id), { silent403:true });
        node.innerHTML = leadCard(response.lead || response);
      } catch (error) {
        node.innerHTML = `<p role="status" class="${muted}">${esc(error.message || 'Puntuación comercial no disponible.')}</p>`;
      }
    }

    function safeLink(value) {
      if (typeof value !== 'string' || !value.startsWith('/')) return '';
      try {
        const URLvalue = new URL(value, window.location.origin);
        if (URLvalue.origin === window.location.origin) return URLvalue.pathname + URLvalue.search + URLvalue.hash;
      } catch (_) {}
      return '';
    }

    function timelineRows(events) {
      return events.map(event => {
        const href = safeLink(event.href);
        const module = Object.hasOwn(records,event.module) ? event.module : '';
        const canOpen = Boolean(module && event.recordId);
        return `<li class="${card} p-3 space-y-1">
          <div class="flex flex-wrap justify-between gap-1">
            <span class="${muted}">${esc(event.label || eventNames[event.kind] || event.kind)}</span>
            <time class="${muted}" datetime="${esc(event.at)}">${esc(formatDateTime(event.at))}</time>
          </div>
          <details>
            <summary class="cursor-pointer font-semibold break-words">${esc(event.title || event.label || 'Ver registro')}</summary>
            ${event.status ? `<p class="mt-1">Estado · ${esc(event.status)}</p>` : ''}
            ${event.scheduledAt ? `<p>Fecha prevista · ${esc(formatDateTime(event.scheduledAt))}</p>` : ''}
            ${event.detail ? `<p class="whitespace-pre-line break-words">${esc(event.detail)}</p>` : ''}
            ${canOpen || href ? `<div class="flex flex-wrap gap-2 mt-2">
              ${canOpen ? `<button type="button" class="${button}" data-dossier-module="${esc(module)}"
                data-dossier-record="${esc(event.recordId)}" data-dossier-event="${esc(event.kind)}">Abrir registro en su módulo</button>` : ''}
              ${href ? `<a class="${button}" href="${esc(href)}">${href.startsWith('/api/cotizaciones/') ? 'Ver cotización' : 'Consultar reporte de la operación'}</a>` : ''}
            </div>` : ''}
          </details>
        </li>`;
      }).join('');
    }

    function rewardsSummary(rewards) {
      const member = rewards?.member;
      if (!rewards || rewards.limited) return '';
      return `<section class="${card} p-3 space-y-3">
        ${subheading('Aura Rewards')}
        ${member ? `<dl class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          ${row('Nivel', member.level_name)}
          ${row('Puntos disponibles', displayNumber(member.available))}
          ${row('Puntos de clasificación', displayNumber(member.qualifying))}
        </dl>
        ${detailsList('Beneficios del nivel', Array.isArray(member.benefits) ? member.benefits : member.benefits ? [member.benefits] : [])}
        ${detailsList('Recompensas elegibles', (rewards.catalog || []).map(offer => offer.name + (offer.points != null ? ' · ' + displayNumber(offer.points) + ' pts' : '')))}
        ${detailsList('Canjes registrados', (rewards.redemptions || []).map(redemption => `${redemption.name} · ${redemption.state} · ${formatDate(redemption.created_at)}`))}
        ` : `<p class="${muted}">El cliente aún no está inscrito en Aura Rewards.</p>`}
      </section>`;
    }

    function listValues(values) {
      if (!Array.isArray(values)) return values || '—';
      return values.map(value => typeof value === 'object' ? value.name || value.title : value).filter(Boolean).join(', ') || '—';
    }

    function interestedVehicles(vehicles) {
      return vehicles.map(vehicle => vehicle.published
        ? `<a class="underline" href="/pages/vehiculos.html?vehiculo=${encodeURIComponent(vehicle.id)}">${esc(vehicle.title)}</a>`
        : esc(vehicle.title)).join(', ') || '—';
    }

    function dossierOverview(data) {
      const profile = data.profile || {};
      const info = data.summary || {};
      return `<section class="${card} p-3 space-y-3">
        ${subheading('Perfil general')}
        <dl class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${row('Correo', profile.email)}
          ${row('Teléfono', profile.phone)}
          ${row('Asesor', profile.advisor || profile.advisorName || 'Sin asignar')}
          ${row('Atelier', profile.atelier || profile.site)}
          ${row('Cliente desde', formatDate(profile.since || profile.createdAt))}
          ${row('Última actividad', formatDateTime(profile.lastActivityAt || data.lead?.lastActivity))}
          ${row('Contacto preferido', profile.preferredContact)}
          ${row('Ciudad y segmento', [profile.city,profile.segment].filter(Boolean).join(' · ') || '—')}
          ${row('Marcas de interés', listValues(profile.brands))}
          <div><dt class="${muted}">Vehículos de interés</dt>
            <dd class="font-medium break-words">${interestedVehicles(profile.vehicles || [])}</dd></div>
          ${profile.documentId ? row('Cédula o RNC', profile.documentId) : ''}
        </dl>
      </section>
      ${leadCard(data.lead)}
      <section class="${card} p-3 space-y-3">
        ${subheading('Actividad comercial')}
        <dl class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          ${row('Compras', info.purchases ?? info.salesCount ?? '—')}
          ${row('Última compra', formatDate(info.lastPurchaseAt))}
          ${row('Oportunidades abiertas', info.openOpportunities ?? '—')}
          ${row('Seguimientos pendientes', info.pendingTasks ?? info.openFollowUps ?? '—')}
          ${row('Recompra', info.repurchaseReason || 'Sin señales registradas')}
        </dl>
      </section>
      ${rewardsSummary(data.rewards)}`;
    }

    async function mountDossier(node, customer) {
      if (!node || !customer) return;
      const endpoint = base + '/clientes/' + encodeURIComponent(customer);
      node.innerHTML = '<p role="status">Consultando expediente del cliente…</p>';
      let data;
      try {
        data = await api(endpoint, { silent403:true });
      } catch (error) {
        node.textContent = error.message;
        node.setAttribute('role','status');
        return;
      }
      if (!node.isConnected) return;
      node.innerHTML = `<div class="space-y-4 text-xs">
        ${dossierOverview(data)}
        <section class="space-y-3">
          ${subheading('Historial comercial')}
          <ol class="space-y-2" data-dossier-timeline>${timelineRows(data.events || [])}</ol>
          ${data.events?.length ? '' : `<p class="${muted}">Sin actividades registradas.</p>`}
          ${data.nextCursor ? `<button type="button" class="${button}" data-dossier-more>Cargar actividades anteriores</button>` : ''}
          <p role="status" data-dossier-status></p>
        </section>
      </div>`;
      const timeline = node.querySelector('[data-dossier-timeline]');
      const more = node.querySelector('[data-dossier-more]');
      const status = node.querySelector('[data-dossier-status]');
      let cursor = data.nextCursor;
      timeline.addEventListener('click', async event => {
        const action = event.target.closest('[data-dossier-module]');
        if (!action) return;
        const { dossierModule:module, dossierRecord:record, dossierEvent:kind } = action.dataset;
        if (staff) ns.closeDrawer();
        else ns.closeModal();
        try {
          await ns.navigate(module);
          if (!staff && module === 'supervisionCrm' && ns.crmOpenRecord) {
            await ns.crmOpenRecord(kind,record);
            return;
          }
          const field = records[module];
          if (staff && module === 'agenda') return ns.crmActions.openAppointmentDrawer(record);
          if (staff && module === 'consultas') return ns.crmActions.openInquiryDrawer(record);
          if (!field) return;
          const viewport = document.getElementById(staff ? 'emp-viewport' : 'admin-viewport');
          const selector = '[' + field + '="' + CSS.escape(record) + '"]';
          const target = viewport?.querySelector('button' + selector) || viewport?.querySelector(selector);
          if (target instanceof HTMLButtonElement) target.click();
          else if (target) {
            target.scrollIntoView({block:'center'});
            target.focus({preventScroll:true});
          }
        } catch (error) {
          ns.toast(error.message || 'No se pudo abrir el registro.', 'error');
        }
      });
      more?.addEventListener('click', async () => {
        more.disabled = true;
        status.textContent = 'Consultando actividades anteriores…';
        try {
          const next = await api(endpoint + '?cursor=' + encodeURIComponent(cursor), { silent403:true });
          timeline.insertAdjacentHTML('beforeend',timelineRows(next.events || []));
          cursor = next.nextCursor;
          status.textContent = cursor ? 'Actividades anteriores cargadas.' : 'Se cargaron todas las actividades.';
          if (!cursor) {
            more.hidden = true;
            status.setAttribute('tabindex','-1');
            status.focus();
          }
        } catch (error) {
          status.textContent = error.message;
        } finally {
          more.disabled = false;
        }
      });
    }

    function openDossier(customer, name) {
      ns.openModal('PERFIL 360° DEL CLIENTE', name || 'Expediente del cliente', '<div data-aura-customer-dossier tabindex="-1"></div>');
      const node = document.querySelector('[data-aura-customer-dossier]');
      node?.focus();
      void mountDossier(node,customer);
    }

    function openRules(data, onSaved) {
      if (staff || !ns.utils.hasPerm('settings:write')) return;
      const { rules = [], thresholds = [] } = data;
      if (!rules.length || thresholds.length !== 3) {
        ns.toast('Las reglas de puntuación no están disponibles.', 'error');
        return;
      }
      const numeric = (title,name,value,min,max) => `<label class="block space-y-1">
        <span>${title}</span><input type="number" class="${input}" name="${name}"
          value="${esc(value)}" min="${min}" max="${max}" required>
      </label>`;
      ns.openModal('CRM', 'Reglas de puntuación comercial', `<form class="space-y-4 text-xs" data-aura-lead-rules>
        <fieldset class="space-y-2">
          <legend class="font-semibold">Puntos y vigencia de las actividades</legend>
          ${rules.map((rule,index) => `<fieldset class="${card} p-3 space-y-2">
            <legend class="font-semibold">${esc(rule.title || ruleNames[rule.key] || rule.key)}</legend>
            <div class="grid grid-cols-2 gap-2">
              ${numeric('Puntos','points-'+index,rule.points,0,100)}
              ${numeric('Vigencia en días','days-'+index,rule.days,1,365)}
            </div>
            <label class="inline-flex gap-2 items-center"><input type="checkbox" name="enabled-${index}" ${rule.enabled ? 'checked' : ''}> Actividad habilitada</label>
          </fieldset>`).join('')}
        </fieldset>
        <fieldset class="space-y-2">
          <legend class="font-semibold">Límites superiores de clasificación</legend>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            ${numeric('Frío','threshold-0',thresholds[0],0,97)}
            ${numeric('Interesado','threshold-1',thresholds[1],1,98)}
            ${numeric('Potencial','threshold-2',thresholds[2],2,99)}
          </div>
          <p class="${muted}">Las puntuaciones que superen el límite de Potencial se clasifican como Alta prioridad.</p>
        </fieldset>
        <fieldset class="space-y-2">
          <legend class="font-semibold">Reducciones</legend>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            ${numeric('Días de inactividad','inactiveDays',data.inactiveDays,1,365)}
            ${numeric('Puntos por inactividad','inactivePenalty',data.inactivePenalty,0,100)}
            ${numeric('Puntos por cancelación','cancellationPenalty',data.cancellationPenalty,0,100)}
          </div>
        </fieldset>
        <p role="status" data-lead-rules-status></p>
        <button class="${button} adm-btn-primary" type="submit">Guardar y recalcular</button>
      </form>`);
      const form = document.querySelector('[data-aura-lead-rules]');
      form?.querySelector('input')?.focus();
      form?.addEventListener('submit', async event => {
        event.preventDefault();
        const fields = new FormData(form);
        const number = name => Number(fields.get(name));
        const limits = thresholds.map((_,index) => number('threshold-'+index));
        const status = form.querySelector('[data-lead-rules-status]');
        if (!(limits[0] < limits[1] && limits[1] < limits[2])) {
          status.textContent = 'Los límites deben quedar en orden ascendente y ser diferentes.';
          return;
        }
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        status.textContent = 'Guardando reglas…';
        try {
          await api(base + '/lead-rules', {
            method:'PUT',
            body:JSON.stringify({
              rules:rules.map((rule,index) => ({
                key:rule.key, points:number('points-'+index), days:number('days-'+index),
                enabled:fields.has('enabled-'+index)
              })),
              thresholds:limits, inactiveDays:number('inactiveDays'),
              inactivePenalty:number('inactivePenalty'), cancellationPenalty:number('cancellationPenalty')
            })
          });
          ns.closeModal();
          ns.toast('Reglas comerciales guardadas.');
          await onSaved();
        } catch (error) {
          status.textContent = error.message;
        } finally {
          submit.disabled = false;
        }
      });
    }

    async function loadLeads() {
      const data = await api(base + '/leads', { silent403:true });
      const leads = new Map((data.items || []).map(lead => [lead.id,lead]));
      let offset = data.next;
      while (Number.isInteger(offset) && offset > 0) {
        const page = await api(base + '/leads?offset=' + offset, { silent403:true });
        for (const lead of page.items || []) leads.set(lead.id,lead);
        if (!(page.next > offset)) break;
        offset = page.next;
      }
      return {...data,items:[...leads.values()]};
    }

    return {
      loadLeads,
      levelOptions, levelName, badge, loadLead, mountDossier, openDossier, openRules
    };
  }

  window.AuraCustomer360 = { crmTools };
})();
