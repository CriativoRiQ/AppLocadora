'use strict';
/* Servidor sem dependências externas: Node 22.13+ e SQLite embutido.
   dados/mestre.db              -> cadastro das locadoras (seu painel)
   dados/locadoras/<slug>.db    -> um banco separado para cada locadora
   dados/backups/<data>/*.db    -> cópias diárias automáticas */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite'), Core = require('./public/core.js');
const DADOS = path.resolve(process.env.DADOS || path.join(__dirname, 'dados')), PORTA = +(process.env.PORT || 3000), PROXY = process.env.TRUST_PROXY === '1';
const DIAS = +(process.env.DIAS_BACKUP || 14), PUB = path.join(__dirname, 'public');
fs.mkdirSync(path.join(DADOS, 'locadoras'), { recursive: true, mode: 0o700 });

function abrir(arq, cols) {
  const db = new DatabaseSync(arq); fs.chmodSync(arq, 0o600);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS sessoes(id TEXT PRIMARY KEY, usuario TEXT, expira INTEGER);');
  const q = {};
  for (const c of cols) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${c}(id TEXT PRIMARY KEY, dados TEXT NOT NULL)`);
    q[c] = { get: db.prepare(`SELECT dados FROM ${c} WHERE id=?`), list: db.prepare(`SELECT dados FROM ${c} ORDER BY rowid`), put: db.prepare(`INSERT INTO ${c}(id,dados) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET dados=excluded.dados`), del: db.prepare(`DELETE FROM ${c} WHERE id=?`) };
  }
  return {
    db, get: (c, i) => { const r = q[c].get.get(String(i ?? '')); return r ? JSON.parse(r.dados) : null; }, list: c => q[c].list.all().map(r => JSON.parse(r.dados)),
    put: (c, o) => { q[c].put.run(o.id, JSON.stringify(o)); }, del: (c, i) => { q[c].del.run(i); },
    tx(f) { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
  };
}
const mestre = abrir(path.join(DADOS, 'mestre.db'), ['tenants', 'users']), abertos = new Map();
const arquivo = slug => path.join(DADOS, 'locadoras', slug + '.db');
const banco = slug => { if (!abertos.has(slug)) abertos.set(slug, abrir(arquivo(slug), ['meta', 'vehicles', 'customers', 'contracts', 'users', 'files', 'docs'])); return abertos.get(slug); };

const hash = senha => { const sal = crypto.randomBytes(16); return sal.toString('hex') + ':' + crypto.scryptSync(senha, sal, 64).toString('hex'); };
const FALSO = hash('x');
const confere = (senha, h) => { const [s, k] = (h || FALSO).split(':'); return crypto.timingSafeEqual(crypto.scryptSync(String(senha), Buffer.from(s, 'hex'), 64), Buffer.from(k, 'hex')) && !!h; };
const resumo = t => crypto.createHash('sha256').update(t).digest('hex');
const criarSessao = (s, u) => { const t = crypto.randomBytes(32).toString('hex'); s.db.prepare('DELETE FROM sessoes WHERE expira<?').run(Date.now()); s.db.prepare('INSERT INTO sessoes VALUES(?,?,?)').run(resumo(t), u.id, Date.now() + 12 * 36e5); return t; };
const lerSessao = (s, t) => { if (!t) return null; const r = s.db.prepare('SELECT usuario FROM sessoes WHERE id=? AND expira>?').get(resumo(t), Date.now()); const u = r && s.get('users', r.usuario); return u && u.ativo !== false ? u : null; };

if (!mestre.list('users').length) {
  const senha = process.env.SENHA_MESTRE || crypto.randomBytes(9).toString('base64url');
  mestre.put('users', { id: 'mestre', nome: 'Revendedor', email: 'admin', senha: hash(senha), papel: 'mestre', ativo: true });
  console.log(`\nPainel do revendedor criado. Usuário: admin${process.env.SENHA_MESTRE ? '' : '  Senha: ' + senha}\n`);
}
const ganchos = {
  criar(t, b) {
    if (fs.existsSync(arquivo(t.id))) throw new Core.Erro(409, 'Já existe um banco de dados com este endereço.');
    const s = banco(t.id); s.tx(() => { s.put('meta', { ...Core.EMPRESA, nome: t.nome, cor: /^#[0-9a-f]{6}$/i.test(b.cor || '') ? b.cor : Core.EMPRESA.cor }); s.put('users', { id: Core.id(), nome: String(b.responsavel || 'Administrador').slice(0, 80), email: String(b.email).toLowerCase(), senha: hash(String(b.senha)), papel: 'admin', ativo: true }); });
  },
  resumo(slug) { const s = banco(slug), n = c => s.db.prepare(`SELECT count(*) n FROM ${c}`).get().n; return { contratos: n('contracts'), veiculos: n('vehicles'), tamanho: fs.statSync(arquivo(slug)).size, cor: s.get('meta', 'empresa')?.cor }; }
};

function backup() {
  const dia = Core.agora().slice(0, 10), raiz = path.join(DADOS, 'backups'), dir = path.join(raiz, dia); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const copia = (s, nome) => { const f = path.join(dir, nome + '.db'); if (fs.existsSync(f)) return; const tmp = f + '.tmp'; fs.rmSync(tmp, { force: true }); s.db.prepare('VACUUM INTO ?').run(tmp); fs.chmodSync(tmp, 0o600); fs.renameSync(tmp, f); };
  copia(mestre, '_mestre'); for (const t of mestre.list('tenants')) copia(banco(t.id), t.id);
  for (const d of fs.readdirSync(raiz).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).sort().slice(0, -DIAS)) fs.rmSync(path.join(raiz, d), { recursive: true });
}
const tentarBackup = () => { try { backup(); } catch (e) { console.error('FALHA NO BACKUP:', e); } };

const tentativas = new Map();
const freio = k => { const n = Date.now(), l = (tentativas.get(k) || []).filter(t => n - t < 9e5); if (l.length >= 8) throw new Core.Erro(429, 'Muitas tentativas. Aguarde 15 minutos.'); l.push(n); tentativas.set(k, l); if (tentativas.size > 5000) tentativas.delete(tentativas.keys().next().value); };
const TIPOS = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const CAB = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };
const envia = (res, st, corpo, tipo = 'application/json', extra = {}) => { res.writeHead(st, { ...CAB, 'Content-Type': tipo + '; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(corpo); };
const escAttr = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const pagina = (res, base, modo, titulo) => envia(res, 200, fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').replace(/<title>.*?<\/title>/, () => `<title>${escAttr(titulo)}</title>`).replace('<!--CONFIG-->', () => `<meta name="base" content="${escAttr(base)}"><meta name="modo" content="${modo}">` + (modo === 'locadora' ? `<link rel="manifest" href="${escAttr(base)}/manifest.json">` : '')), 'text/html');
const ler = req => new Promise((ok, no) => { const p = []; let n = 0; req.on('data', d => { n += d.length; if (n > 2.5e7) { no(new Core.Erro(413, 'Envio grande demais.')); req.destroy(); } else p.push(d); }); req.on('error', no); req.on('end', () => { try { const o = p.length ? JSON.parse(Buffer.concat(p)) : {}; ok(o && typeof o === 'object' ? o : {}); } catch { no(new Core.Erro(400, 'Dados inválidos.')); } }); });

async function atender(req, res) {
  const url = new URL(req.url, 'http://x'), partes = url.pathname.split('/').filter(Boolean), host = String(req.headers.host || '').split(':')[0].toLowerCase();
  const ip = (PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
  const seguro = PROXY && req.headers['x-forwarded-proto'] === 'https';
  if (url.pathname === '/healthz') return envia(res, 200, '{"ok":true}');
  if (partes[0] === 'app') { const f = partes[1]; if (partes.length !== 2 || !/^[a-z]+\.(js|css)$/.test(f) || !fs.existsSync(path.join(PUB, f))) return envia(res, 404, 'Não encontrado', 'text/plain'); return envia(res, 200, fs.readFileSync(path.join(PUB, f)), TIPOS[path.extname(f)], { 'Cache-Control': 'no-cache' }); }
  /* Descobre a locadora: por domínio próprio ou pelo primeiro trecho do endereço */
  const proprio = mestre.list('tenants').find(t => t.dominio && t.dominio === host);
  const ehMestre = !proprio && partes[0] === 'admin', t = proprio || (!ehMestre && partes[0] && mestre.get('tenants', partes[0]));
  if (!ehMestre && !t) return envia(res, 404, 'Endereço não encontrado. Confira o link da sua locadora.', 'text/plain');
  if (!proprio) partes.shift();
  const base = proprio ? '' : ehMestre ? '/admin' : '/' + t.id, s = ehMestre ? mestre : banco(t.id), nomeCookie = 's_' + (ehMestre ? 'admin' : t.id);
  if (partes[0] === 'manifest.json' && t) { const m = s.get('meta', 'empresa') || {}; return envia(res, 200, JSON.stringify({ name: m.nome, short_name: String(m.nome).slice(0, 14), start_url: base + '/', scope: base + '/', display: 'standalone', background_color: '#ffffff', theme_color: m.cor, icons: m.logo ? [{ src: base + '/icone', sizes: 'any', type: m.logo.slice(5, m.logo.indexOf(';')) }] : [] })); }
  if (partes[0] === 'icone' && t) { const l = s.get('meta', 'empresa')?.logo; if (!l) return envia(res, 404, ''); return envia(res, 200, Buffer.from(l.split(',')[1], 'base64'), l.slice(5, l.indexOf(';'))); }
  if (partes[0] !== 'api') { if (!proprio && !partes.length && !url.pathname.endsWith('/')) { res.writeHead(302, { Location: base + '/' }); return res.end(); } return pagina(res, base, ehMestre ? 'mestre' : 'locadora', ehMestre ? 'Painel do revendedor' : t.nome); }

  partes.shift(); const post = req.method === 'POST';
  if (!post && req.method !== 'GET') throw new Core.Erro(405, 'Método não permitido.');
  if (post && !String(req.headers['content-type']).startsWith('application/json')) throw new Core.Erro(415, 'Envie JSON.');
  if (t && t.status === 'suspenso') throw new Core.Erro(402, 'O acesso desta locadora está suspenso. Fale com o suporte.');
  const corpo = post ? await ler(req) : {}, cookie = (String(req.headers.cookie || '').match(new RegExp(`(?:^|; )${nomeCookie}=([a-f0-9]{64})`)) || [])[1];
  const põe = (v, max) => ({ 'Set-Cookie': `${nomeCookie}=${v}; Path=${base || '/'}; HttpOnly; SameSite=Strict; Max-Age=${max}${seguro ? '; Secure' : ''}` });
  if (post && partes[0] === 'entrar') {
    const email = String(corpo.email || '').toLowerCase().trim(), k = nomeCookie + '|' + ip; freio(k);
    const u = s.list('users').find(x => x.email === email && x.ativo !== false); if (!confere(corpo.senha || '', u?.senha)) throw new Core.Erro(401, 'E-mail ou senha incorretos.');
    tentativas.delete(k); return envia(res, 200, '{"ok":true}', undefined, põe(criarSessao(s, u), 43200));
  }
  if (post && partes[0] === 'sair') { if (cookie) s.db.prepare('DELETE FROM sessoes WHERE id=?').run(resumo(cookie)); return envia(res, 200, '{"ok":true}', undefined, põe('', 0)); }
  const user = lerSessao(s, cookie), caminho = partes.map(decodeURIComponent).join('/') + url.search;
  if (ehMestre) {
    if (!user) throw new Core.Erro(401, 'Entre para continuar.');
    if (partes[0] === 'mestre') partes.shift();
    if (partes[0] === 'banco') { const alvo = mestre.get('tenants', partes[1]); if (!alvo) throw new Core.Erro(404, 'Locadora não encontrada.'); const tmp = path.join(DADOS, `exp-${Core.id()}.db`); banco(alvo.id).db.prepare('VACUUM INTO ?').run(tmp); const d = fs.readFileSync(tmp); fs.rmSync(tmp); return envia(res, 200, d, 'application/octet-stream', { 'Content-Disposition': `attachment; filename="${alvo.id}.db"` }); }
    if (post && partes[0] === 'senha') { if (!confere(corpo.atual || '', user.senha)) throw new Core.Erro(400, 'Senha atual incorreta.'); if (String(corpo.nova || '').length < 10) throw new Core.Erro(400, 'Use pelo menos 10 caracteres.'); mestre.put('users', { ...user, senha: hash(corpo.nova) }); mestre.db.exec('DELETE FROM sessoes'); return envia(res, 200, '{"ok":true}'); }
    return envia(res, 200, JSON.stringify(mestre.tx(() => Core.tratarMestre(mestre, ganchos, req.method, partes.join('/'), corpo))));
  }
  const r = s.tx(() => Core.tratar(s, { user, ip, hash }, req.method, caminho, corpo));
  if (post && partes[0] === 'usuarios' && (corpo.senha || corpo.ativo === false) && r.id !== user.id) s.db.prepare('DELETE FROM sessoes WHERE usuario=?').run(r.id);
  envia(res, 200, JSON.stringify(r));
}
const srv = http.createServer((q, r) => atender(q, r).catch(e => { if (!(e instanceof Core.Erro) && !(e instanceof URIError)) console.error(e); if (!r.headersSent) envia(r, e.status || (e instanceof URIError ? 400 : 500), JSON.stringify({ erro: e instanceof Core.Erro ? e.message : 'Erro interno. Tente de novo.' })); }));
srv.listen(PORTA, () => console.log(`Rodando em http://localhost:${srv.address().port}/admin`)); tentarBackup(); setInterval(tentarBackup, 6 * 36e5).unref();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { srv.close(); srv.closeAllConnections(); mestre.db.close(); abertos.forEach(b => b.db.close()); process.exit(0); });
