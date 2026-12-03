// Entradas públicas de solo lectura y actualización transaccional de una elección.
const officialHost = 'elecciones.unimagdalena.edu.co';
const respond = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});

async function authorized(request, token) {
  if (!token || token.length < 32) return false;
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ') || header.length > 1024) return false;
  const hash = value => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [given, expected] = await Promise.all([hash(header.slice(7)), hash(token)]);
  let difference = 0;
  const actual = new Uint8Array(given), target = new Uint8Array(expected);
  for (let i = 0; i < target.length; i++) difference |= actual[i] ^ target[i];
  return difference === 0;
}

export function validateImport(data, election) {
  if (!data || typeof data !== 'object' || !election || election.period !== '2025-2028') return 'Elección no disponible para resultados individuales.';
  let source;
  try { source = new URL(data.source); } catch { return 'Falta una fuente institucional válida.'; }
  if (source.protocol !== 'https:' || ![officialHost,'www.unimagdalena.edu.co','unimagdalena.edu.co'].includes(source.hostname) || source.username || source.password || source.port || source.href.length > 1200) return 'La fuente debe pertenecer al portal institucional.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.consulted) || !Number.isFinite(Date.parse(data.consulted)) ||
      new Date(data.consulted).toISOString().slice(0,10) !== data.consulted || data.consulted > new Date().toISOString().slice(0,10)) return 'Fecha de consulta inválida.';
  const rows = data.candidates;
  if (!Array.isArray(rows) || !rows.length || rows.length > 80) return 'Incluya las candidaturas de una elección completa.';
  if (election.candidacies == null || election.candidate_votes == null || election.voters == null) return 'Faltan los totales de control en el agregado.';
  if (election.candidacies !== rows.length) return 'El número de fórmulas difiere del agregado.';
  const ballots = new Set();
  let votes = 0;
  for (const row of rows) {
    if (!row || typeof row.ballot !== 'string' || !/^\d{1,3}$/.test(row.ballot) || ballots.has(Number(row.ballot))) return 'Número de tarjetón inválido o repetido.';
    ballots.add(Number(row.ballot));
    if (!Array.isArray(row.names) || row.names.length < 1 || row.names.length > 4 || row.names.some(name => typeof name !== 'string' || !name.trim() || name.length > 180)) return 'Revise los integrantes de la fórmula.';
    if (!Number.isSafeInteger(row.votes) || row.votes < 0 || row.votes > election.voters) return 'Conteo de votos inválido.';
    if (row.official_pct !== null && (!Number.isFinite(row.official_pct) || row.official_pct < 0 || row.official_pct > 100)) return 'Porcentaje oficial inválido.';
    if (row.official_pct !== null && election.voters > 0 && Math.abs(row.official_pct - 100 * row.votes / election.voters) > 0.005001) return 'El porcentaje difiere de los votos emitidos en esta elección.';
    votes += row.votes;
  }
  return votes === election.candidate_votes ? null : 'La suma de votos a candidaturas difiere del agregado.';
}

async function limitedJSON(request) {
  if (!request.body) throw Error('Falta el cuerpo');
  const reader = request.body.getReader(), chunks = [];
  let bytes = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 65536) { await reader.cancel(); throw Error('Tamaño excedido'); }
    chunks.push(value);
  }
  return JSON.parse(await new Blob(chunks).text());
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (request.method === 'GET' && path === '/api/elections') {
        const {results} = await env.DB.prepare('SELECT * FROM elections ORDER BY period, row').all();
        return respond(results);
      }
      if (request.method === 'GET' && path === '/api/candidates') {
        const id = url.searchParams.get('election_id');
        const query = id === null ? env.DB.prepare('SELECT * FROM candidates ORDER BY election_id,ballot') :
          env.DB.prepare('SELECT * FROM candidates WHERE election_id=? ORDER BY ballot').bind(id);
        const {results} = await query.all();
        return respond(results.map(row => ({...row, names:JSON.parse(row.names)})));
      }
      if (path !== '/api/admin/import') return respond({error:'Recurso no encontrado.'},404);
      if (request.method !== 'POST') return respond({error:'Método no permitido.'},405);
      if (!(await authorized(request, env.ADMIN_TOKEN))) return respond({error:'Acceso no autorizado.'},401);
      if (request.headers.get('Origin') && request.headers.get('Origin') !== url.origin) return respond({error:'Origen no permitido.'},403);
      if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return respond({error:'Se requiere application/json.'},415);
      let data;
      try { data = await limitedJSON(request); } catch { return respond({error:'JSON inválido o supera 64 KiB.'},400); }
      if (typeof data?.election_id !== 'string' || data.election_id.length > 200) return respond({error:'Identificador inválido.'},400);
      const election = await env.DB.prepare('SELECT * FROM elections WHERE id=?').bind(data.election_id).first();
      const error = validateImport(data,election);
      if (error) return respond({error},422);
      const insert = env.DB.prepare('INSERT INTO candidates (election_id,ballot,names,votes,official_pct,source,consulted) VALUES (?,?,?,?,?,?,?)');
      const statements = [env.DB.prepare('DELETE FROM candidates WHERE election_id=?').bind(data.election_id)];
      for (const row of data.candidates) statements.push(insert.bind(data.election_id,row.ballot,JSON.stringify(row.names.map(s=>s.trim())),row.votes,row.official_pct,data.source,data.consulted));
      statements.push(env.DB.prepare('INSERT INTO import_audit (election_id, payload) VALUES (?,?)').bind(data.election_id,JSON.stringify(data)));
      await env.DB.batch(statements);
      return respond({imported:data.candidates.length, election_id:data.election_id});
    } catch { return respond({error:'El servicio de datos no está disponible.'},503); }
  }
};
