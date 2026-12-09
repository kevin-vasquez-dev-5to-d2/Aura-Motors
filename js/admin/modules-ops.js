/**
 * AURA MOTORS — GOVERNANCE & OPERATIONS MODULES:
 * Financiamiento, Reportes (CSV/Excel + PDF), Usuarios y roles (RBAC 3FN), Auditoría, Configuración & PostgreSQL
 */
window.AuraAdmin = window.AuraAdmin || {};

(function (ns) {
  const { esc, formatRd, formatDateTime, hasPerm, guardPerm, api, getAuthHeaders, withLock, renderEmptyState, renderErrorState } = ns.utils;

  /* =========================================================================
     MÓDULO 9: FINANCIAMIENTO (SIMULACIONES VS EVALUACIÓN BANCARIA)
     ========================================================================= */
  async function renderFinancing(viewport) {
    try {
      const { financing } = await api('/api/admin/financing');
      const canWriteFin = hasPerm('financing:write');

      viewport.innerHTML = `
        <div class="admin-card p-4 border-[var(--adm-gold)]/40 bg-[#FFC000]/5 text-xs flex items-start gap-3">
          <span class="adm-badge adm-badge-gold">AVISO REGULATORIO</span>
          <p class="text-[var(--adm-text-muted)] leading-relaxed">
            Las cuotas generadas en el simulador del catálogo público son <strong>referenciales</strong> y <strong>no constituyen aprobación crediticia formal</strong>. Toda aprobación definitiva requiere evaluación documental de la entidad bancaria aliada.
          </p>
        </div>

        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div>
            <h2 class="font-display font-bold text-2xl uppercase">Solicitudes y Simulaciones de Financiamiento</h2>
            <p class="text-xs text-[var(--adm-text-muted)]">Seguimiento de simulaciones web y expedientes remitidos a banca dominicana.</p>
          </div>

          ${financing.length ? `
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Cliente & Unidad</th>
                    <th>Inicial / Monto</th>
                    <th>Cuota Est. / Plazo</th>
                    <th>Entidad Bancaria</th>
                    <th>Estado</th>
                    <th>Gestión</th>
                  </tr>
                </thead>
                <tbody>
                  ${financing.map((f) => `
                    <tr>
                      <td class="font-mono-tech font-bold">
                        <div>${esc(f.code)}</div>
                        <span class="text-[9px] text-[var(--adm-text-dim)] uppercase">${f.isReferenceOnly ? 'Simulación' : 'Expediente'}</span>
                      </td>
                      <td>
                        <div class="font-semibold text-xs">${esc(f.clientName)}</div>
                        <div class="text-[11px] text-[var(--adm-text-muted)]">${esc(f.vehicleTitle)}</div>
                      </td>
                      <td class="font-mono-tech text-xs tabular-nums">
                        <div>Ini: ${formatRd(f.downPayment)} (${f.downPaymentPct}%)</div>
                        <div class="text-[var(--adm-text-dim)]">Fin: ${formatRd(f.loanAmount)}</div>
                      </td>
                      <td class="font-mono-tech tabular-nums">
                        <div class="font-bold text-[var(--adm-green)]">${formatRd(f.estimatedMonthly)}/mes</div>
                        <div class="text-[10px] text-[var(--adm-text-dim)]">${f.months}m · ${f.annualRatePct}% anual</div>
                      </td>
                      <td>
                        <input type="text" aria-label="Entidad bancaria" data-fin-bank="${esc(f.id)}" value="${esc(f.bankPartner || '')}" class="adm-input py-1 px-2 text-xs w-40">
                      </td>
                      <td>
                        <select aria-label="Estado del financiamiento" data-fin-status="${esc(f.id)}" class="adm-select py-1 px-2 text-xs w-44">
                          ${['Simulación Pública', 'En Evaluación Bancaria', 'Pre-calificado', 'Aprobado por Banco', 'Rechazado'].map((st) => `
                            <option value="${st}" ${f.status === st ? 'selected' : ''}>${st}</option>
                          `).join('')}
                        </select>
                      </td>
                      <td>
                        <button type="button" data-fin-save="${esc(f.id)}" class="adm-btn py-1 px-2.5 text-xs ${canWriteFin ? '' : 'opacity-75'}">${canWriteFin ? '' : '🔒 '}Actualizar</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyState('Sin simulaciones ni solicitudes', 'Cuando los clientes simulen cuotas en la web aparecerán aquí.')}
        </div>
      `;

      viewport.querySelectorAll('[data-fin-save]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!guardPerm('financing:write', 'Actualizar evaluación bancaria de financiamiento')) return;
          const id = btn.getAttribute('data-fin-save');
          const status = viewport.querySelector(`[data-fin-status="${id}"]`)?.value;
          const bankPartner = viewport.querySelector(`[data-fin-bank="${id}"]`)?.value;
          try {
            await api(`/api/admin/financing/${id}`, {
              method: 'PATCH',
              body: JSON.stringify({ status, bankPartner })
            });
            ns.toast('Solicitud de financiamiento actualizada.');
            renderFinancing(viewport);
          } catch (err) {
            if (err.status !== 403) ns.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 11: USUARIOS, ROLES Y NIVELES DE PRIVILEGIO (RBAC 3FN)
     ========================================================================= */
  async function renderUsers(viewport) {
    if (!guardPerm('users:read', 'Acceder al módulo Usuarios y Roles')) {
      viewport.innerHTML = renderErrorState('Acceso restringido exclusivamente al Administrador General (Nivel 10).');
      return;
    }

    try {
      const { users, roles = [] } = await api('/api/admin/users');
      const canWriteUsers = hasPerm('users:write');

      const roleBadgeCls = (codigo) => {
        if (codigo === 'ADMIN') return 'adm-badge-red';
        if (codigo === 'INSPECTOR_TECNICO') return 'adm-badge-gold';
        if (codigo === 'ASESOR_CONCIERGE') return 'adm-badge-green';
        return 'adm-badge-muted';
      };

      viewport.innerHTML = `
        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-2xl uppercase">Usuarios, Roles y Niveles de Acceso (3FN)</h2>
              <p class="text-xs text-[var(--adm-text-muted)]">Jerarquía oficial de roles y matriz de permisos granulares sincronizada con el esquema PostgreSQL 3FN.</p>
            </div>
            <button id="usr-new-btn" type="button" class="adm-btn adm-btn-primary ${canWriteUsers ? '' : 'opacity-75'}">${canWriteUsers ? '' : '🔒 '}+ Crear Usuario</button>
          </div>

          ${users.length ? `
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Nombre / Cargo</th>
                    <th>Correo</th>
                    <th>Rol RBAC</th>
                    <th>Nivel</th>
                    <th>Último Acceso</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  ${users.map((u) => `
                    <tr>
                      <td>
                        <div class="font-semibold text-xs">${esc(u.name)}</div>
                        <div class="text-[10px] text-[var(--adm-text-muted)]">${esc(u.title)}</div>
                      </td>
                      <td class="font-mono-tech text-xs">${esc(u.email)}</td>
                      <td>
                        <select aria-label="Rol del usuario" data-usr-role="${esc(u.id)}" data-prev="${esc(u.role)}" class="adm-select py-1 px-2 text-xs w-52">
                          <option value="ADMIN" ${u.role === 'ADMIN' ? 'selected' : ''}>Administrador General (Nvl 10)</option>
                          <option value="INSPECTOR_TECNICO" ${u.role === 'INSPECTOR_TECNICO' ? 'selected' : ''}>Inspector Forense 150 Pts (Nvl 6)</option>
                          <option value="ASESOR_CONCIERGE" ${u.role === 'ASESOR_CONCIERGE' ? 'selected' : ''}>Asesor Concierge (Nvl 5)</option>
                          <option value="CLIENTE_VIP" ${u.role === 'CLIENTE_VIP' ? 'selected' : ''}>Cliente Portal VIP (Nvl 1)</option>
                        </select>
                      </td>
                      <td class="font-mono-tech text-xs">
                        <span class="adm-badge ${roleBadgeCls(u.role)}">Nivel ${esc(u.privilegeLevel ?? 1)}</span>
                      </td>
                      <td class="font-mono-tech text-xs text-[var(--adm-text-muted)]">${formatDateTime(u.lastLoginAt)}</td>
                      <td>
                        <button type="button" data-usr-toggle="${esc(u.id)}" data-active="${u.active ? '1' : '0'}" class="adm-btn py-1 px-2.5 text-xs ${u.active ? 'text-[var(--adm-green)]' : 'text-[#DA291C]'}">
                          ${u.active ? '● Activo' : '○ Suspendido'}
                        </button>
                      </td>
                      <td>
                        <div class="inline-flex items-center gap-1.5">
                          <button type="button" data-usr-reset="${esc(u.id)}" data-usr-name="${esc(u.name)}" data-usr-email="${esc(u.email)}" class="adm-btn py-1 px-2.5 text-xs font-mono-tech ${canWriteUsers ? '' : 'opacity-75'}">
                            ${canWriteUsers ? '' : '🔒 '}Restablecer clave
                          </button>
                          <button type="button" data-usr-del="${esc(u.id)}" data-usr-name="${esc(u.name)}" data-usr-email="${esc(u.email)}" class="adm-btn adm-btn-danger py-1 px-2 text-xs font-mono-tech ${canWriteUsers ? '' : 'opacity-75'}">
                            ${canWriteUsers ? '' : '🔒 '}Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyState('Sin usuarios adicionales registrados', 'Cree cuentas de personal o clientes VIP desde "+ Crear Usuario" o conecte su base PostgreSQL 3FN.')}
        </div>

        <!-- MATRIZ DE ROLES Y PERMISOS GRANULARES DE LA BD 3FN -->
        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div>
            <span class="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--adm-accent)]">TABLAS ROLES · ROL_PERMISOS · PERMISOS</span>
            <h3 class="font-display font-bold text-xl uppercase mt-0.5">Matriz Oficial de Niveles y Permisos RBAC</h3>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            ${roles.map((r) => `
              <div class="admin-card-subtle p-4 space-y-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div class="flex items-center gap-2">
                      <span class="font-mono-tech text-[11px] font-bold">${esc(r.codigo)}</span>
                      <span class="adm-badge ${roleBadgeCls(r.codigo)}">Nivel ${esc(r.nivel_privilegio)}</span>
                    </div>
                    <h4 class="font-display font-bold text-lg uppercase mt-0.5">${esc(r.nombre)}</h4>
                  </div>
                  <span class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${(r.permisos || []).length} permisos</span>
                </div>
                <p class="text-xs text-[var(--adm-text-muted)] leading-relaxed">${esc(r.descripcion)}</p>
                <div class="flex flex-wrap gap-1 pt-1">
                  ${(r.permisos || []).map((p) => `
                    <span class="px-1.5 py-0.5 rounded bg-[var(--adm-surface)] border border-[var(--adm-border)] font-mono-tech text-[9px] text-[var(--adm-text-muted)]">${esc(p)}</span>
                  `).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;

      document.getElementById('usr-new-btn')?.addEventListener('click', () => {
        if (!guardPerm('users:write', 'Crear nueva cuenta de usuario RBAC')) return;
        ns.openModal('CONTROL DE ACCESO 3FN', 'Crear Nuevo Usuario Staff / Cliente VIP', `
          <form id="usr-form" class="space-y-3 text-xs">
            <div id="usr-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Nombre Completo *</label><input name="name" required class="adm-input"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Correo Electrónico *</label><input name="email" type="email" required class="adm-input"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Rol RBAC 3FN *</label>
                <select name="role" class="adm-select">
                  <option value="ASESOR_CONCIERGE">Asesor Concierge de Atelier (Nivel 5)</option>
                  <option value="INSPECTOR_TECNICO">Inspector Forense 150 Pts (Nivel 6)</option>
                  <option value="ADMIN">Administrador General (Nivel 10)</option>
                  <option value="CLIENTE_VIP">Cliente Portal VIP (Nivel 1)</option>
                </select>
              </div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Cargo / Título</label><input name="title" placeholder="Asesor Senior de Atelier" class="adm-input"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Teléfono</label><input name="phone" placeholder="+1 (809) 555-0000" class="adm-input"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Sede Base</label>
                <select name="sedeId" class="adm-select">
                  <option value="santo-domingo">Santo Domingo (Piantini)</option>
                  <option value="santiago">Santiago de los Caballeros</option>
                  <option value="la-vega">La Vega</option>
                </select>
              </div>
              <div class="sm:col-span-2">
                <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Contraseña inicial segura *</label>
                <div class="relative">
                  <input id="usr-pwd-input" name="password" type="password" minlength="8" autocomplete="new-password" required class="adm-input pr-10">
                  <button id="usr-pwd-eye" type="button" aria-label="Mostrar u ocultar contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--adm-text-muted)] hover:text-[var(--adm-text)] p-1">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                  </button>
                </div>
                <div id="usr-pwd-rules" class="grid grid-cols-2 sm:grid-cols-4 gap-1 text-[10px] font-mono-tech text-[var(--adm-text-muted)] mt-1.5">
                  <span>Mínimo 8 caracteres</span>
                  <span>Máximo 72 bytes</span>
                </div>
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
              <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary">Crear Usuario</button>
            </div>
          </form>
        `);
        const usrEye = document.getElementById('usr-pwd-eye');
        const usrPwd = document.getElementById('usr-pwd-input');
        const EYE_OPEN = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
        const EYE_OFF = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>';
        usrEye?.addEventListener('click', () => {
          if (!usrPwd) return;
          const showing = usrPwd.type === 'text';
          usrPwd.type = showing ? 'password' : 'text';
          usrEye.innerHTML = showing ? EYE_OPEN : EYE_OFF;
          usrEye.setAttribute('aria-pressed', showing ? 'false' : 'true');
        });
        document.getElementById('usr-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const box = document.getElementById('usr-err');
          box?.classList.add('hidden');
          const dataObj = Object.fromEntries(new FormData(e.target).entries());
          if (String(dataObj.name || '').trim().length < 3) {
            if (box) { box.textContent = 'El nombre debe tener al menos 3 caracteres.'; box.classList.remove('hidden'); }
            return;
          }
          if (dataObj.phone && String(dataObj.phone).replace(/\D/g, '').length < 10) {
            if (box) { box.textContent = 'El teléfono debe tener al menos 10 dígitos.'; box.classList.remove('hidden'); }
            return;
          }
          withLock('usr-create', async () => {
            try {
              await api('/api/admin/users', { method: 'POST', body: JSON.stringify(dataObj) });
              ns.toast('Usuario creado correctamente.');
              ns.closeModal();
              renderUsers(viewport);
            } catch (err) {
              if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
            }
          });
        });
      });

      viewport.querySelectorAll('[data-usr-role]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          const prev = sel.getAttribute('data-prev');
          if (!guardPerm('users:write', 'Modificar rol RBAC de usuario')) {
            sel.value = prev;
            return;
          }
          try {
            await api(`/api/admin/users/${sel.getAttribute('data-usr-role')}`, { method: 'PATCH', body: JSON.stringify({ role: sel.value }) });
            ns.toast('Rol y nivel de privilegio actualizados.');
            renderUsers(viewport);
          } catch (err) {
            sel.value = prev;
            if (err.status !== 403) ns.toast(err.message, 'error');
          }
        });
      });

      viewport.querySelectorAll('[data-usr-toggle]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!guardPerm('users:write', 'Activar o suspender cuenta de usuario')) return;
          const cur = btn.getAttribute('data-active') === '1';
          try {
            await api(`/api/admin/users/${btn.getAttribute('data-usr-toggle')}`, { method: 'PATCH', body: JSON.stringify({ active: !cur }) });
            ns.toast(!cur ? 'Cuenta reactivada.' : 'Cuenta suspendida.');
            renderUsers(viewport);
          } catch (err) {
            if (err.status !== 403) ns.toast(err.message, 'error');
          }
        });
      });

      viewport.querySelectorAll('[data-usr-reset]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!guardPerm('users:write', 'Emitir enlace de restablecimiento de contraseña')) return;
          const uid = btn.getAttribute('data-usr-reset');
          const uName = btn.getAttribute('data-usr-name') || 'Usuario';
          const uEmail = btn.getAttribute('data-usr-email') || '';
          btn.disabled = true;
          try {
            const res = await api(`/api/admin/users/${encodeURIComponent(uid)}/reset-password`, {
              method: 'POST',
              body: JSON.stringify({})
            });
            const smtpLabel = res.emailSent
              ? 'Correo enviado por SMTP correctamente.'
              : res.smtpConfigured
                ? 'No se pudo enviar correo SMTP; comparta el enlace manualmente.'
                : 'SMTP no configurado en servidor; comparta este enlace privado manualmente.';
            ns.openModal('RECUPERACIÓN DE CREDENCIALES', `Enlace de Restablecimiento · ${uName}`, `
              <div class="space-y-3 text-xs">
                <p class="text-[var(--adm-text-muted)] leading-relaxed">
                  Enlace de un solo uso generado para <strong class="text-[var(--adm-text)]">${esc(uEmail)}</strong>. Caduca el <span class="font-mono-tech">${esc(formatDateTime(res.expiresAt))}</span>.
                </p>
                <div class="p-2.5 rounded-lg border ${res.emailSent ? 'bg-[#28CD41]/10 border-[#28CD41]/40 text-[#28CD41]' : 'bg-[#FFC000]/10 border-[#FFC000]/40 text-[#FFC000]'} font-mono-tech text-[11px]">
                  ${esc(smtpLabel)}
                </div>
                <div class="space-y-1">
                  <label for="adm-issued-reset-url" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)]">Enlace de un solo uso</label>
                  <div class="flex gap-2">
                    <input id="adm-issued-reset-url" type="text" readonly value="${esc(res.resetUrl || '')}" class="adm-input font-mono-tech text-[11px] flex-1">
                    <button id="adm-copy-reset-url" type="button" class="adm-btn adm-btn-primary shrink-0">Copiar enlace</button>
                  </div>
                </div>
                <div class="space-y-1">
                  <label for="adm-issued-reset-tok" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)]">Token manual</label>
                  <div class="flex gap-2">
                    <input id="adm-issued-reset-tok" type="text" readonly value="${esc(res.token || '')}" class="adm-input font-mono-tech text-[11px] flex-1">
                    <button id="adm-copy-reset-tok" type="button" class="adm-btn shrink-0">Copiar token</button>
                  </div>
                </div>
                <div class="flex justify-end pt-2 border-t border-[var(--adm-border)]">
                  <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cerrar</button>
                </div>
              </div>
            `);
            const copyInput = (inputId, copyBtn, label) => {
              const inp = document.getElementById(inputId);
              if (!inp) return;
              inp.select();
              navigator.clipboard?.writeText(inp.value).then(() => {
                ns.toast(`${label} copiado al portapapeles.`);
                if (copyBtn) {
                  const prev = copyBtn.textContent;
                  copyBtn.textContent = '✓ Copiado';
                  setTimeout(() => { copyBtn.textContent = prev; }, 1800);
                }
              }).catch(() => {
                document.execCommand?.('copy');
                ns.toast(`${label} seleccionado.`);
              });
            };
            document.getElementById('adm-copy-reset-url')?.addEventListener('click', (ev) => copyInput('adm-issued-reset-url', ev.currentTarget, 'Enlace'));
            document.getElementById('adm-copy-reset-tok')?.addEventListener('click', (ev) => copyInput('adm-issued-reset-tok', ev.currentTarget, 'Token'));
          } catch (err) {
            if (err.status !== 403) ns.toast(err.message || 'No se pudo generar el enlace.', 'error');
          } finally {
            btn.disabled = false;
          }
        });
      });

      viewport.querySelectorAll('[data-usr-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!guardPerm('users:write', 'Eliminar cuenta de usuario')) return;
          const uid = btn.getAttribute('data-usr-del');
          const uName = btn.getAttribute('data-usr-name') || 'Usuario';
          const uEmail = btn.getAttribute('data-usr-email') || '';
          const ok = await ns.confirm(
            'Eliminar usuario del sistema',
            `¿Desea revocar y eliminar la cuenta de ${uName} (${uEmail})? El sistema bloqueará automáticamente eliminar su propia sesión o el último Administrador activo.`
          );
          if (!ok) return;
          try {
            await api(`/api/admin/users/${encodeURIComponent(uid)}`, { method: 'DELETE' });
            ns.toast(`Cuenta ${uEmail} eliminada correctamente.`);
            renderUsers(viewport);
          } catch (err) {
            if (err.status !== 403) ns.toast(err.message || 'No se pudo eliminar el usuario.', 'error');
          }
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 12: AUDITORÍA (BITÁCORA INMUTABLE DE ACCIONES)
     ========================================================================= */
  async function renderAudit(viewport) {
    try {
      const { logs } = await api('/api/admin/audit');
      let q = '';
      const draw = () => {
        const list = logs.filter((l) => {
          const t = `${l.actorName} ${l.actorEmail} ${l.action} ${l.entity} ${l.detail}`.toLowerCase();
          return !q || t.includes(q);
        });
        viewport.innerHTML = `
          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-2xl uppercase">Bitácora de Auditoría</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">Trazabilidad completa de inicios de sesión, altas, peritajes, ediciones, eliminaciones y exportaciones.</p>
              </div>
              <input id="aud-search" type="search" value="${esc(q)}" placeholder="Filtrar por usuario, acción o entidad..." class="adm-input w-64">
            </div>

            ${list.length ? `
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Fecha / Hora</th>
                      <th>Actor</th>
                      <th>Acción</th>
                      <th>Entidad</th>
                      <th>Detalle de Operación</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${list.map((l) => `
                      <tr>
                        <td class="font-mono-tech text-[11px] whitespace-nowrap">${formatDateTime(l.createdAt)}</td>
                        <td class="text-xs">
                          <div class="font-semibold">${esc(l.actorName)}</div>
                          <div class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${esc(l.actorEmail)}</div>
                        </td>
                        <td><span class="adm-badge adm-badge-muted">${esc(l.action)}</span></td>
                        <td class="font-mono-tech text-xs uppercase">${esc(l.entity)}</td>
                        <td class="text-xs text-[var(--adm-text-muted)]">${esc(l.detail)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Sin registros en la bitácora', 'Los eventos de acceso y operaciones aparecerán aquí en tiempo real.')}
          </div>
        `;
        
document.getElementById('aud-search')?.addEventListener('input', (e) => {

    const input = e.currentTarget;
    const value = input.value;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const direction = input.selectionDirection;
    const wasFocused = document.activeElement === input;

    q = value.trim().toLowerCase();

    draw();

    const newInput = document.getElementById('aud-search');

    if (!newInput) return;

    newInput.value = value;

    if (wasFocused) {

        newInput.focus({ preventScroll: true });

        if (start !== null && end !== null) {
            newInput.setSelectionRange(start, end, direction || 'none');
        }

    }

});

      };
      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 13: CONFIGURACIÓN DEL CONCESIONARIO & CONECTOR POSTGRESQL 3FN
     ========================================================================= */
  async function renderSettings(viewport) {
    try {
      const [{ settings }, dbStatusRes] = await Promise.all([
        api('/api/admin/settings'),
        api('/api/admin/db-status', { silent403: true }).catch(() => ({ database: null }))
      ]);
      const canEdit = hasPerm('settings:write');
      const dbInfo = dbStatusRes?.database;

      viewport.innerHTML = `
        <div class="admin-card p-5 sm:p-6 max-w-4xl space-y-5">
          <div>
            <h2 class="font-display font-bold text-2xl uppercase">Configuración General del Concesionario</h2>
            <p class="text-xs text-[var(--adm-text-muted)]">Los cambios realizados aquí actualizan dinámicamente los datos de contacto y la tasa referencial del simulador público.</p>
          </div>

          ${dbInfo ? `
            <div class="admin-card-subtle p-4 flex flex-wrap items-center justify-between gap-3">
              <div class="space-y-0.5">
                <span class="font-mono-tech text-[10px] uppercase tracking-widest text-[var(--adm-text-dim)] block">MOTOR DE BASE DE DATOS (3FN)</span>
                <strong class="text-xs font-mono-tech">
                  ${dbInfo.connected
                    ? 'PostgreSQL 3FN Conectado'
                    : (dbInfo.configured ? 'PostgreSQL Configurado (verifique enlace)' : 'Modo JSON Local — Listo para PostgreSQL vía DATABASE_URL')}
                </strong>
                ${dbInfo.error ? `<p class="text-[11px] font-mono-tech text-[#DA291C]">${esc(dbInfo.error)}</p>` : ''}
              </div>
              <span class="adm-badge ${dbInfo.connected ? 'adm-badge-green' : 'adm-badge-gold'}">
                ${dbInfo.connected ? 'PostgreSQL Activo' : 'Listo para Conectar'}
              </span>
            </div>
          ` : ''}

          <form id="settings-form" class="space-y-4 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="admin-setting-companyName" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Nombre Corporativo</label>
                <input id="admin-setting-companyName" name="companyName" value="${esc(settings.companyName)}" class="adm-input">
              </div>
              <div>
                <label for="admin-setting-brandTagline" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Subtítulo de Marca</label>
                <input id="admin-setting-brandTagline" name="brandTagline" value="${esc(settings.brandTagline)}" class="adm-input">
              </div>
              <div>
                <label for="admin-setting-primaryPhone" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Teléfono Principal</label>
                <input id="admin-setting-primaryPhone" name="primaryPhone" value="${esc(settings.primaryPhone)}" class="adm-input">
              </div>
              <div>
                <label for="admin-setting-whatsappDirect" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">WhatsApp Directo</label>
                <input id="admin-setting-whatsappDirect" name="whatsappDirect" value="${esc(settings.whatsappDirect)}" class="adm-input">
              </div>
              <div>
                <label for="admin-setting-contactEmail" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Correo de Contacto</label>
                <input id="admin-setting-contactEmail" name="contactEmail" value="${esc(settings.contactEmail)}" class="adm-input">
              </div>
              <div>
                <label for="admin-setting-businessHours" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Horario Comercial</label>
                <input id="admin-setting-businessHours" name="businessHours" value="${esc(settings.businessHours)}" class="adm-input">
              </div>
              <div class="sm:col-span-2">
                <label for="admin-setting-piantiniAddress" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Dirección Sede Piantini (Santo Domingo)</label>
                <input id="admin-setting-piantiniAddress" name="piantiniAddress" value="${esc(settings.piantiniAddress)}" class="adm-input">
              </div>
              <div class="sm:col-span-2">
                <label for="admin-setting-santiagoAddress" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Dirección Sede Santiago</label>
                <input id="admin-setting-santiagoAddress" name="santiagoAddress" value="${esc(settings.santiagoAddress)}" class="adm-input">
              </div>
              <div>
                <label for="admin-setting-referenceInterestRate" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Tasa Referencial Simulador (% anual)</label>
                <input id="admin-setting-referenceInterestRate" name="referenceInterestRate" type="number" step="0.1" min="1" max="30" value="${esc(settings.referenceInterestRate)}" class="adm-input font-mono-tech">
              </div>
              <div>
                <label for="admin-setting-defaultDownPaymentPct" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Inicial Sugerido (%)</label>
                <input id="admin-setting-defaultDownPaymentPct" name="defaultDownPaymentPct" type="number" min="0" max="80" value="${esc(settings.defaultDownPaymentPct)}" class="adm-input font-mono-tech">
              </div>
            </div>

            <div class="pt-3 border-t border-[var(--adm-border)] flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-mono-tech ${canEdit ? 'text-[var(--adm-text-muted)]' : 'text-[var(--adm-gold)]'}">
                ${canEdit ? 'Nivel 10 autorizado para editar parámetros globales.' : 'Solo el Administrador General (Nivel 10) puede guardar cambios globales.'}
              </span>
              <button type="submit" class="adm-btn adm-btn-primary ${canEdit ? '' : 'opacity-75'}">${canEdit ? '' : '🔒 '}Guardar Configuración</button>
            </div>
          </form>
        </div>
      `;

      document.getElementById('settings-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!guardPerm('settings:write', 'Guardar configuración global del concesionario', 'Solo Administrador General')) return;
        withLock('cfg-save', async () => {
          try {
            const payload = Object.fromEntries(new FormData(e.target).entries());
            await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
            ns.toast('Configuración del concesionario guardada y publicada.');
          } catch (err) {
            if (err.status !== 403) ns.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  ns.modules = ns.modules || {};
  ns.modules.financiamiento = renderFinancing;
  ns.modules.usuarios = renderUsers;
  ns.modules.auditoria = renderAudit;
  ns.modules.configuracion = renderSettings;
})(window.AuraAdmin);
