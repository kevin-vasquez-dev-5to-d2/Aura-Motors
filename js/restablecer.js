/**
 * AURA MOTORS — PÁGINA DEDICADA DE RESTABLECIMIENTO DE CONTRASEÑA
 */
(function () {
  const EYE_OPEN_SVG = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
  const EYE_OFF_SVG = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>';

  function bindEye(btn, inp) {
    if (!btn || !inp) return;
    btn.innerHTML = EYE_OPEN_SVG;
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('title', 'Mostrar contraseña');
    btn.addEventListener('click', () => {
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      btn.innerHTML = showing ? EYE_OPEN_SVG : EYE_OFF_SVG;
      btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
      btn.setAttribute('title', showing ? 'Mostrar contraseña' : 'Ocultar contraseña');
    });
  }

  function evalPassword(value) {
    const checks = AuraForms.passwordChecks(value);
    return { ok: checks.len && checks.bytes };
  }

  document.addEventListener('DOMContentLoaded', () => {
    const tabReq = document.getElementById('rst-tab-request');
    const tabConfirm = document.getElementById('rst-tab-confirm');
    const formReq = document.getElementById('rst-request-form');
    const formConfirm = document.getElementById('rst-confirm-form');
    const successView = document.getElementById('rst-success-view');
    const alertBox = document.getElementById('rst-alert');
    const verifiedBox = document.getElementById('rst-verified-account');
    const verifiedEmailEl = document.getElementById('rst-verified-email');
    const verifiedRoleEl = document.getElementById('rst-verified-role');
    const tokenInp = document.getElementById('rst-token');
    const newPwdInp = document.getElementById('rst-new-pwd');
    const confirmPwdInp = document.getElementById('rst-confirm-pwd');

    function showAlert(msg, kind = 'error') {
      if (!alertBox) return;
      alertBox.className = kind === 'success'
        ? 'p-3.5 rounded-xl bg-[#28CD41]/10 border border-[#28CD41]/40 text-xs font-mono-tech text-[#28CD41] leading-relaxed'
        : kind === 'info'
          ? 'p-3.5 rounded-xl bg-[#FFC000]/10 border border-[#FFC000]/40 text-xs font-mono-tech text-[#FFC000] leading-relaxed'
          : 'p-3.5 rounded-xl bg-[#DA291C]/10 border border-[#DA291C]/40 text-xs font-mono-tech text-[#DA291C] leading-relaxed';
      alertBox.textContent = msg;
      alertBox.classList.remove('hidden');
    }

    function clearAlert() {
      alertBox?.classList.add('hidden');
    }

    function setStep(step) {
      clearAlert();
      successView?.classList.add('hidden');
      if (step === 2) {
        tabConfirm.className = 'flex-1 py-2.5 text-xs font-mono-tech uppercase font-semibold rounded-lg bg-white text-black transition-all';
        tabReq.className = 'flex-1 py-2.5 text-xs font-mono-tech uppercase font-semibold rounded-lg text-[#9E9EA7] hover:text-white transition-all';
        formReq?.classList.add('hidden');
        formConfirm?.classList.remove('hidden');
      } else {
        tabReq.className = 'flex-1 py-2.5 text-xs font-mono-tech uppercase font-semibold rounded-lg bg-white text-black transition-all';
        tabConfirm.className = 'flex-1 py-2.5 text-xs font-mono-tech uppercase font-semibold rounded-lg text-[#9E9EA7] hover:text-white transition-all';
        formReq?.classList.remove('hidden');
        formConfirm?.classList.add('hidden');
      }
    }

    bindEye(document.getElementById('rst-eye-new'), newPwdInp);
    bindEye(document.getElementById('rst-eye-confirm'), confirmPwdInp);

    tabReq?.addEventListener('click', () => setStep(1));
    tabConfirm?.addEventListener('click', () => setStep(2));
    document.getElementById('rst-go-step2')?.addEventListener('click', () => setStep(2));
    document.getElementById('rst-back-step1')?.addEventListener('click', () => setStep(1));

    async function verifyResetToken(tokenValue) {
      const clean = String(tokenValue || '').trim();
      if (!clean || clean.length < 16) {
        verifiedBox?.classList.add('hidden');
        showAlert('Ingrese un código o token de recuperación válido.');
        return false;
      }
      try {
        const res = await fetch(`/api/auth/reset-password/verify?token=${encodeURIComponent(clean)}`, {
          headers: { 'X-Requested-With': 'XMLHttpRequest' }
        });
        const data = await res.json();
        if (!res.ok || !data.valid) {
          verifiedBox?.classList.add('hidden');
          showAlert(data.error || 'El código de recuperación es inválido o ha expirado.');
          return false;
        }
        clearAlert();
        if (verifiedEmailEl) verifiedEmailEl.textContent = data.maskedEmail;
        if (verifiedRoleEl) verifiedRoleEl.textContent = data.roleName || 'Cuenta';
        verifiedBox?.classList.remove('hidden');
        return true;
      } catch {
        showAlert('No se pudo verificar el código de recuperación.');
        return false;
      }
    }

    document.getElementById('rst-verify-token-btn')?.addEventListener('click', () => {
      verifyResetToken(tokenInp?.value);
    });

    formReq?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const email = document.getElementById('rst-email')?.value.trim() || '';
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
        showAlert('Ingrese un correo electrónico válido.');
        return;
      }
      const btn = document.getElementById('rst-req-submit');
      if (btn) btn.disabled = true;
      try {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ email })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo procesar la solicitud.');
        const smtpHint = data.smtpConfigured
          ? ''
          : ' Si eres personal autorizado y el servidor SMTP aún no está configurado, solicita al Administrador un enlace único desde Usuarios y Roles.';
        showAlert(`${data.message}${smtpHint}`, 'success');
      } catch (err) {
        showAlert(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    formConfirm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();
      const token = tokenInp?.value.trim() || '';
      const newPassword = newPwdInp?.value || '';
      const confirmPassword = confirmPwdInp?.value || '';

      if (!token || token.length < 16) {
        showAlert('Ingrese el código o token de recuperación.');
        return;
      }
      if (!evalPassword(newPassword).ok) {
        showAlert('Usa una contraseña de al menos 8 caracteres y hasta 72 bytes.');
        return;
      }
      if (newPassword !== confirmPassword) {
        showAlert('Las contraseñas no coinciden. Verifique la confirmación.');
        return;
      }

      const btn = document.getElementById('rst-confirm-submit');
      if (btn) btn.disabled = true;
      try {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ token, newPassword })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo restablecer la contraseña.');

        formReq?.classList.add('hidden');
        formConfirm?.classList.add('hidden');
        clearAlert();
        const successText = document.getElementById('rst-success-text');
        const portalLink = document.getElementById('rst-portal-link');
        if (successText) successText.textContent = data.message;
        if (portalLink) {
          portalLink.href = data.redirectTo || '/index.html';
          portalLink.textContent = data.role === 'ASESOR_CONCIERGE'
            ? 'IR AL EMPLOYEE WORKSPACE →'
            : (data.role === 'ADMIN' || data.role === 'INSPECTOR_TECNICO')
              ? 'IR AL PANEL ADMINISTRATIVO →'
              : 'IR AL PORTAL E INICIAR SESIÓN →';
        }
        successView?.classList.remove('hidden');
      } catch (err) {
        showAlert(err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    function verifyLink() {
      const params = new URLSearchParams(window.location.search);
      const token = window.location.hash.slice(1) || params.get('token') || params.get('resetToken');
      if (!/^[a-f0-9]{64}$/.test(token ?? '')) return;
      setStep(2);
      if (tokenInp) tokenInp.value = token;
      window.history.replaceState({}, document.title, window.location.pathname);
      verifyResetToken(token);
    }

    window.addEventListener('hashchange', verifyLink);
    verifyLink();
  });
})();
