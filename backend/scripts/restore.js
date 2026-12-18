/**
 * RECUPERAR BASE DE DATOS (CLI)
 *   npm run restore                              -> lista los respaldos
 *   npm run restore -- archivo.sql|.dump         -> restaura (pide confirmación)
 *   npm run restore -- archivo.dump --list       -> contenido del respaldo
 *   npm run restore -- archivo.sql|.dump --yes   -> sin confirmación
 */
require('dotenv').config();
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const BACKUP_DIR = path.resolve(process.cwd(), 'backups');

function listar() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => /\.(dump|sql)$/i.test(f))
    .sort()
    .reverse();
}

function pedirConfirmacion(pregunta) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(pregunta, (respuesta) => {
      rl.close();
      resolve(respuesta.trim().toLowerCase());
    });
  });
}

async function main() {
  const archivo = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const soloLista = process.argv.includes('--list');
  const sinConfirmar = process.argv.includes('--yes');
  const disponibles = listar();

  if (!archivo) {
    console.log('Respaldos disponibles en backend/backups/:');
    if (disponibles.length === 0) console.log('  (ninguno)');
    else for (const b of disponibles) console.log(`  ${b}`);
    console.log('\nUso: npm run restore -- <archivo> [--yes] [--list]');
    return;
  }

  if (!disponibles.includes(archivo)) {
    console.error(`ERROR: no existe el respaldo "${archivo}" en backend/backups/`);
    process.exit(1);
  }
  const ruta = path.join(BACKUP_DIR, archivo);

  try {
    if (soloLista) {
      const { stdout } = await execFileAsync('pg_restore', ['-l', ruta], { maxBuffer: 64 * 1024 * 1024 });
      console.log(stdout);
      return;
    }

    if (!sinConfirmar) {
      const respuesta = await pedirConfirmacion(`Esto sobrescribirá la base de datos. Escribe "si" para continuar: `);
      if (respuesta !== 'si') {
        console.log('Restauración cancelada.');
        return;
      }
    }

    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      console.error('ERROR: falta DATABASE_URL en .env');
      process.exit(1);
    }
    if (archivo.endsWith('.dump')) {
      await execFileAsync('pg_restore', ['--no-owner', '--no-privileges', '-d', dbUrl, ruta], {
        maxBuffer: 512 * 1024 * 1024,
      });
    } else {
      await execFileAsync('psql', [dbUrl, '-f', ruta], { maxBuffer: 512 * 1024 * 1024 });
    }
    console.log('Restauración completada.');
  } catch (error) {
    console.error('ERROR:', error.stderr || error.message);
    process.exit(1);
  }
}

main();
