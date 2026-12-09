import 'dotenv/config';
import { hashPassword, validatePasswordPolicy, validatePhoneNumber } from '../server/auth.js';
import { loadDb, saveDb, generateId, appendAudit } from '../server/store.js';
import { isPostgresConfigured, withTransaction, closeDbPool } from '../server/db.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const [key, inlineVal] = k.slice(2).split('=');
      args[key] = inlineVal !== undefined ? inlineVal : argv[++i];
    }
  }
  return args;
}

async function run() {
  const args = parseArgs(process.argv);
  const email = String(args.email || process.env.ADMIN_EMAIL || process.env.AURA_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(args.password || process.env.ADMIN_PASSWORD || process.env.AURA_ADMIN_PASS || '');
  const name = String(args.name || process.env.ADMIN_NAME || process.env.AURA_ADMIN_NAME || 'Administrador General').trim();
  const phone = String(args.phone || process.env.ADMIN_PHONE || '+1 (809) 555-2872').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
    console.error('[db:admin] ERROR: Especifique un correo válido mediante --email o ADMIN_EMAIL.');
    process.exit(1);
  }
  const pwdCheck = validatePasswordPolicy(password, { email, name });
  if (!pwdCheck.valid) {
    console.error('[db:admin] ERROR:', pwdCheck.error);
    process.exit(1);
  }
  const phoneCheck = validatePhoneNumber(phone);
  if (!phoneCheck.valid) {
    console.error('[db:admin] ERROR:', phoneCheck.error);
    process.exit(1);
  }

  if (isPostgresConfigured()) {
    try {
      await withTransaction(async (client) => {
        const existingAdmin = await client.query(
          `SELECT u.id_usuario FROM usuarios u
           JOIN roles r ON r.id_rol = u.rol_id
           WHERE r.codigo = 'ADMIN' AND u.activo = TRUE LIMIT 1`
        );
        if (existingAdmin.rows.length > 0) {
          throw new Error('Ya existe un Administrador General activo en PostgreSQL. Operación rechazada.');
        }
        const roleRes = await client.query(`SELECT id_rol FROM roles WHERE codigo = 'ADMIN' LIMIT 1`);
        if (!roleRes.rows.length) throw new Error('Rol ADMIN no encontrado. Ejecute npm run db:migrate.');
        await client.query(
          `INSERT INTO usuarios (rol_id, nombre_completo, correo_electronico, telefono_whatsapp, password_hash, correo_verificado, activo)
           VALUES ($1, $2, $3, $4, $5, TRUE, TRUE)`,
          [roleRes.rows[0].id_rol, name, email, phone, hashPassword(password)]
        );
      });
      console.log(`[db:admin] Administrador General registrado en PostgreSQL: ${email}`);
    } finally {
      await closeDbPool();
    }
    return;
  }

  // Modo store local cuando PostgreSQL aún no está configurado en el entorno
  const db = loadDb();
  if (db.users.some((u) => u.role === 'ADMIN' && u.active !== false)) {
    console.error('[db:admin] Ya existe un Administrador General activo en la base local. No se creó duplicado.');
    process.exit(1);
  }
  const adminUser = {
    id: generateId('usr'),
    name,
    email,
    phone,
    documentId: '',
    sedeId: 'santo-domingo',
    role: 'ADMIN',
    title: 'Administrador General',
    passwordHash: hashPassword(password),
    emailVerified: true,
    active: true,
    themePreference: 'dark',
    lastLoginAt: null,
    createdAt: new Date().toISOString()
  };
  db.users.push(adminUser);
  appendAudit(db, adminUser, 'CLI_BOOTSTRAP_ADMIN', 'usuario', adminUser.id, `Alta inicial CLI de Administrador (${email}).`);
  await saveDb();
  console.log(`[db:admin] Administrador inicial creado correctamente en almacenamiento local: ${email}`);
  console.log('[db:admin] Recuerde retirar ADMIN_PASSWORD del entorno tras completar la configuración.');
}

run().catch((err) => {
  console.error('[db:admin] ERROR:', err.message);
  process.exit(1);
});
