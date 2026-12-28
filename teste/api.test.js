/* node teste/api.test.js : sobe o servidor numa pasta temporária e testa o fluxo inteiro */
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), { DatabaseSync } = require('node:sqlite');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loc-')), P = 3977, U = `http://localhost:${P}`;
const p = spawn(process.execPath, [path.join(__dirname, '../server.js')], { env: { ...process.env, DADOS: dir, PORT: P, SENHA_MESTRE: 'mestre-teste-1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const cli = base => { let ck = ''; return async (c, b, st = 200) => { const r = await fetch(`${U}/${base}/api/${c}`, { method: b ? 'POST' : 'GET', headers: { cookie: ck, ...(b && { 'content-type': 'application/json' }) }, body: b && JSON.stringify(b) }); const s = r.headers.get('set-cookie'); if (s) ck = s.split(';')[0]; const j = await r.json(); assert.equal(r.status, st, `${c}: ${JSON.stringify(j).slice(0, 200)}`); cli.ck = ck; return j; }; };
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
(async () => {
  await new Promise(r => p.stdout.on('data', d => /Rodando/.test(d) && r()));
  const m = cli('admin'); await m('mestre/locadoras', null, 401); await m('entrar', { email: 'admin', senha: 'errada' }, 401); await m('entrar', { email: 'admin', senha: 'mestre-teste-1' });
  for (const id of ['alfa', 'beta']) await m('mestre/locadoras', { id, nome: id, email: `dono@${id}.com`, senha: 'senha12345', responsavel: 'Dono', mensalidade: 150 });
  await m('mestre/locadoras', { id: 'alfa', nome: 'x', email: 'a@a.com', senha: 'senha12345' }, 409); await m('mestre/locadoras', { id: '../x', nome: 'x', email: 'a@a.com', senha: 'senha12345' }, 400);
  const a = cli('alfa'), b = cli('beta'); await a('inicio', null, 401); await a('entrar', { email: 'dono@alfa.com', senha: 'senha12345' }); const cookieA = cli.ck; await b('entrar', { email: 'dono@beta.com', senha: 'senha12345' });
  const cl = await a('clientes', { nome: 'Cliente Teste', cpf: '529.982.247-25', cnh: '123', cnhValidade: '2035-01-01' }), v = await a('veiculos', { placa: 'abc-1d23', marca: 'Fiat', modelo: 'Mobi', km: 1000, diaria: 220 }), v2 = await a('veiculos', { placa: 'ABC2D34', marca: 'VW', modelo: 'Gol', km: 50, diaria: 100 });
  await a('clientes', { nome: 'Outro', cpf: '111.111.111-11', cnh: '1', cnhValidade: '2035-01-01' }, 400);
  /* isolamento: beta não vê nada de alfa, nem com o cookie de alfa */
  assert.equal((await b('inicio')).clientes.length, 0); const r = await fetch(`${U}/beta/api/inicio`, { headers: { cookie: cookieA.replace('s_alfa', 's_beta') } }); assert.equal(r.status, 401);
  const base = { clienteId: cl.id, veiculoId: v.id, saida: '2026-12-27T09:30', devolucao: '2026-12-29T09:30', kmSaida: 1000, kmLivre: false, franquiaKm: 100, valorKm: 1, combSaida: 8, acessorios: ['Macaco'], diaria: 220, seguro: { tipo: 'Parcial', valor: 0 }, taxaServico: 5, pago: 200, formaPago: 'Pix' };
  let c = await a('contratos', base); assert.equal(c.contrato.numero, '00001'); assert.equal(c.conta.total, 462); assert.equal(c.conta.saldo, 262);
  await a('contratos', { ...base, saida: '2026-12-28T10:00', devolucao: '2026-12-30T10:00' }, 409);
  const pub = cli('alfa'), t = 'pub/' + c.contrato.token, x = await pub(t); await pub(t + '/assinar', { versao: x.versao, nome: 'Cliente Teste', assinatura: PNG }, 400); await pub(t + '/assinar', { versao: 'velha', aceite: true, nome: 'Cliente Teste', assinatura: PNG }, 409);
  const s = await pub(t + '/assinar', { versao: x.versao, aceite: true, nome: 'Cliente Teste', assinatura: PNG }); assert.equal(s.integro, true); await pub(t + '/assinar', { versao: x.versao, aceite: true, nome: 'Cliente Teste', assinatura: PNG }, 409); await pub('contratos/' + c.contrato.id, null, 401);
  const i = 'contratos/' + c.contrato.id; await a('contratos', { ...base, id: c.contrato.id }, 409); await a(i + '/constructor', {}, 404); await a(i + '/prorrogar', { devolucao: '2026-12-30T09:30' });
  await a(i + '/encerrar', { data: '2026-12-30T09:30', km: 900 }, 400); c = await a(i + '/encerrar', { data: '2026-12-30T09:30', km: 1350, comb: 6, valorComb: 40, pago: 100, forma: 'Pix' });
  /* 3x220 + 50 km + 40 = 750 + 5% = 787,50; pago 300 */ assert.equal(c.conta.total, 787.5); assert.equal(c.conta.saldo, 487.5); assert.equal(c.integro, true);
  assert.equal((await a('multas?placa=ABC1D23&quando=2026-12-28T12:00')).length, 1); assert.equal((await a('multas?placa=ABC1D23&quando=2027-01-02T12:00')).length, 0);
  await a('usuarios', { nome: 'Aten', email: 'at@alfa.com', papel: 'atendente', senha: 'senha12345' }); const at = cli('alfa'); await at('entrar', { email: 'at@alfa.com', senha: 'senha12345' }); assert.equal((await at('inicio')).usuarios.length, 0); await at('backup', null, 403); await at('empresa', { nome: 'x' }, 403); await at('usuarios', { nome: 'x' }, 403);
  assert(!JSON.stringify(await a('inicio')).includes('"senha"')); assert(!JSON.stringify(await a('backup')).includes('"senha"'));
  /* adulteração direta no banco precisa ser percebida */
  const db = new DatabaseSync(path.join(dir, 'locadoras/alfa.db')); db.exec(`UPDATE docs SET dados=replace(dados,'Cliente Teste','Cliente Falso')`); db.close(); assert.equal((await a(i)).integro, false);
  await m('mestre/locadoras/alfa', { nome: 'alfa', status: 'suspenso' }); await a('inicio', null, 402); await b('inicio');
  const bk = path.join(dir, 'backups'); assert(fs.readdirSync(path.join(bk, fs.readdirSync(bk)[0])).includes('_mestre.db'));
  console.log('Todos os testes passaram');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { p.kill(); setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500); });
