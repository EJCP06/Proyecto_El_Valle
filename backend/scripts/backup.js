/**
 * RESPALDAR BASE DE DATOS (CLI)
 *   npm run backup                -> formato custom (.dump)
 *   npm run backup -- --sql       -> SQL plano (.sql)
 * Los respaldos se guardan en backend/backups/ con metadatos JSON.
 */
require('dotenv').config();
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const BACKUP_DIR = path.resolve(process.cwd(), 'backups');

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function main() {
  const esSql = process.argv.includes('--sql');
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('ERROR: falta DATABASE_URL en .env');
    process.exit(1);
  }
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const archivo = `elvalle_${timestamp()}.${esSql ? 'sql' : 'dump'}`;
  const ruta = path.join(BACKUP_DIR, archivo);
  const args = [dbUrl, '--no-password', '--file', ruta, esSql ? '--format=plain' : '--format=custom'];

  try {
    console.log(esSql ? 'Formato: SQL plano' : 'Formato: custom comprimido');
    await execFileAsync('pg_dump', args, { maxBuffer: 512 * 1024 * 1024, windowsHide: true });
    const size = fs.statSync(ruta).size;
    fs.writeFileSync(
      `${ruta}.json`,
      JSON.stringify(
        {
          archivo,
          tipo: esSql ? 'sql' : 'completo',
          formato: esSql ? 'sql' : 'custom',
          creado_en: new Date().toISOString(),
          tamaño_bytes: size,
          base_datos: dbUrl.split('@').pop(),
        },
        null,
        2,
      ),
      'utf8',
    );
    console.log(`Respaldo completado: ${archivo} (${size} bytes)`);
  } catch (error) {
    if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
    console.error('ERROR al generar el respaldo:', error.stderr || error.message);
    process.exit(1);
  }
}

main();
