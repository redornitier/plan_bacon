// One-time provisioning of the four original members. Existing access is never reset.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { newPin, pinVerifier } from '../shared/pin';
import { literal } from './maintenance-sql';

const flags = process.argv.slice(2).filter(arg => arg !== '--');
if (flags.length !== 1 || !['--remote','--local'].includes(flags[0])) throw new Error('Indica --local o --remote.');
const remote = flags[0] === '--remote';
const directory = join(homedir(), '.config', 'plan-bacon', 'accesos', remote ? 'produccion' : 'local');
function execute(sql: string) {
  const args = ['exec','wrangler','d1','execute','DB',flags[0], '--json','--command',sql];
  if (remote) args.push('--config','wrangler.production.json');
  const output = execFileSync('pnpm', args, { encoding:'utf8', stdio:['ignore','pipe','inherit'] });
  const response = JSON.parse(output);
  if (!response[0]?.success) throw new Error('No se pudo confirmar la operación.');
  return response[0].results;
}
const people = execute(`SELECT p.id, a.perfil_id AS registrado FROM perfiles p LEFT JOIN accesos a ON a.perfil_id=p.id
  WHERE p.grupo_id='plan-bacon' AND p.id IN ('alexandre','manoel','jorge','gabriel')
  UNION ALL SELECT id, id AS registrado FROM perfiles_retirados WHERE id IN ('alexandre','manoel','jorge','gabriel')`) as {id:string; registrado:string|null}[];
if (people.length !== 4) throw new Error('Faltan perfiles iniciales en el grupo.');
await mkdir(directory, { recursive:true, mode:0o700 });
for (const { id, registrado } of people) {
  if (registrado) continue;
  const file = join(directory,id+'-3.txt');
  let pin = newPin();
  try { await writeFile(file, pin+'\n', { mode:0o600,flag:'wx' }); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    pin = (await readFile(file,'utf8')).trim();
  }
  if (!/^\d{3}$/.test(pin)) throw new Error('Revisa el archivo privado de '+id);
  execute(`INSERT INTO accesos(perfil_id,verificador,administrador) SELECT id,${literal(await pinVerifier(pin))},${id === 'alexandre' ? 1 : 0}
    FROM perfiles WHERE id=${literal(id)} AND grupo_id='plan-bacon' ON CONFLICT(perfil_id) DO NOTHING`);
}
console.log('Accesos iniciales preparados. Carpeta privada de este equipo: '+directory);
