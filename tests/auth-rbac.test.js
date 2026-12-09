import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/test-server.js';

describe('Autenticación, Redirección por Rol y RBAC', () => {
  let ctx;
  let roles;

  before(async () => {
    ctx = await startTestServer();
    roles = await ctx.seedRoles();
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('bloquea segundo bootstrap-admin una vez creado el Administrador inicial', async () => {
    const anon = ctx.newClient();
    const statusRes = await anon.get('/api/auth/setup-status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.needsInitialAdmin, false);

    const second = await anon.post('/api/auth/bootstrap-admin', {
      name: 'Otro Admin',
      email: 'otro@auramotors.do',
      password: 'AuraTest!2026Admin'
    });
    assert.equal(second.status, 403);
    assert.equal(second.json.code, 'BOOTSTRAP_LOCKED');
  });

  it('devuelve redirectTo correcto para cada rol en /api/auth/me y /login', async () => {
    const meAdmin = await roles.admin.get('/api/auth/me');
    assert.equal(meAdmin.json.authenticated, true);
    assert.equal(meAdmin.json.user.role, 'ADMIN');
    assert.equal(meAdmin.json.redirectTo, '/admin.html');

    const meAdv = await roles.advisor.get('/api/auth/me');
    assert.equal(meAdv.json.user.role, 'ASESOR_CONCIERGE');
    assert.equal(meAdv.json.redirectTo, '/empleado.html');

    const meCli = await roles.client.get('/api/auth/me');
    assert.equal(meCli.json.user.role, 'CLIENTE_VIP');
    assert.equal(meCli.json.redirectTo, '/mi-aura.html');
  });

  it('niega acceso cruzado entre Cliente VIP, Asesor y Administrador (401/403)', async () => {
    const anon = ctx.newClient();
    assert.equal((await anon.get('/api/admin/dashboard')).status, 401);
    assert.equal((await anon.get('/api/empleado/dashboard')).status, 401);
    assert.equal((await anon.get('/api/mi-aura/overview')).status, 401);

    // Cliente VIP no puede entrar a Admin ni Employee Workspace
    assert.equal((await roles.client.get('/api/admin/dashboard')).status, 403);
    assert.equal((await roles.client.get('/api/empleado/dashboard')).status, 403);

    // Asesor Concierge entra a Empleado, pero NO al Panel Administrativo
    assert.equal((await roles.advisor.get('/api/empleado/dashboard')).status, 200);
    assert.equal((await roles.advisor.get('/api/admin/dashboard')).status, 403);
    assert.equal((await roles.advisor.get('/api/admin/users')).status, 403);
  });

  it('permite recuperar y restablecer contraseña generando enlace desde admin y revocando el token usado', async () => {
    const linkRes = await roles.admin.post(`/api/admin/users/${roles.advisorUser.id}/reset-password`, {});
    assert.equal(linkRes.status, 200);
    assert.ok(linkRes.json.token);

    const anon = ctx.newClient();
    const verifyTok = await anon.get(`/api/auth/reset-password/verify?token=${encodeURIComponent(linkRes.json.token)}`);
    assert.equal(verifyTok.status, 200);
    assert.equal(verifyTok.json.valid, true);

    const resetDone = await anon.post('/api/auth/reset-password', {
      token: linkRes.json.token,
      newPassword: 'AuraNew!2026Password'
    });
    assert.equal(resetDone.status, 200);

    // Reutilizar el mismo token debe fallar
    const reuse = await anon.post('/api/auth/reset-password', {
      token: linkRes.json.token,
      newPassword: 'AuraAnother!2026Password'
    });
    assert.equal(reuse.status, 400);

    // Contraseña vieja ya no funciona; la nueva sí
    const oldLogin = await anon.post('/api/auth/login', {
      email: 'asesor.test@auramotors.do',
      password: 'AuraTest!2026Asesor'
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await anon.post('/api/auth/login', {
      email: 'asesor.test@auramotors.do',
      password: 'AuraNew!2026Password'
    });
    assert.equal(newLogin.status, 200);
  });
});
