'use strict';
/* Demonstração: as mesmas regras do servidor, com os dados guardados só neste navegador. */
{
  const K = 'demo-locadora-v1', COL = ['meta', 'vehicles', 'customers', 'contracts', 'users', 'files', 'docs'];
  let bd = null; try { bd = JSON.parse(localStorage.getItem(K)); } catch {}
  const loja = o => ({ get: (c, i) => { const x = o[c].find(r => r.id === i); return x ? structuredClone(x) : null; }, list: c => structuredClone(o[c]), put: (c, r) => { const i = o[c].findIndex(x => x.id === r.id); r = structuredClone(r); i < 0 ? o[c].push(r) : o[c][i] = r; } });
  const salvar = () => { try { localStorage.setItem(K, JSON.stringify(bd)); } catch {} };
  const vazio = () => Object.fromEntries(COL.map(c => [c, []]));
  const rabisco = n => { const c = document.createElement('canvas'); c.width = 420; c.height = 150; const x = c.getContext('2d'); x.strokeStyle = '#101c4a'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.moveTo(40, 95); for (let i = 0; i < 6; i++) x.bezierCurveTo(60 + i * 50, 20 + (n * 13 + i * 29) % 60, 70 + i * 50, 140 - (n * 7 + i * 17) % 40, 95 + i * 50, 80 + (i * n) % 20); x.moveTo(60, 122); x.quadraticCurveTo(220, 105, 380, 116); x.stroke(); return c.toDataURL('image/png'); };
  const logo = (cor, tipo) => { const c = document.createElement('canvas'); c.width = 200; c.height = 120; const x = c.getContext('2d'); x.fillStyle = cor; if (tipo) { x.beginPath(); x.arc(100, 66, 34, Math.PI, 0); x.fill(); x.fillRect(20, 70, 160, 8); x.fillRect(40, 86, 120, 8); x.fillRect(66, 102, 68, 8); } else { x.beginPath(); x.moveTo(20, 100); x.lineTo(84, 20); x.lineTo(116, 20); x.lineTo(180, 100); x.lineTo(124, 100); x.lineTo(108, 48); x.lineTo(92, 48); x.lineTo(76, 100); x.fill(); } return c.toDataURL('image/png'); };
  const criar = (slug, nome, extra) => { bd.lojas[slug] = vazio(); const s = loja(bd.lojas[slug]); s.put('meta', { ...Core.EMPRESA, nome, ...extra }); s.put('users', { id: 'adm', nome: 'Marina', email: 'marina@exemplo.com', senha: 'x', papel: 'admin', ativo: true }); s.put('users', { id: 'at', nome: 'Jorge', email: 'jorge@exemplo.com', senha: 'x', papel: 'atendente', ativo: true }); return s; };
  const cpf = b => { let c = b; for (let n = 9; n < 11; n++) { let s = 0; for (let i = 0; i < n; i++) s += c[i] * (n + 1 - i); c += (s * 10 % 11) % 10; } return c; };
  function semear() {
    bd = { atual: 'rota-litoral', tenants: [], lojas: {} }; const hoje = Core.agora(), dia = (n, h) => Core.deMs(Core.ms(hoje.slice(0, 10) + 'T' + h) + n * 864e5);
    const montar = (slug, nome, extra, carros, gente, locs) => {
      const s = criar(slug, nome, extra), u = s.get('users', 'adm'), R = (now, m, c, b) => Core.tratar(s, { user: u, now, hash: x => x }, m, c, b);
      const V = carros.map(([placa, marca, modelo, ano, cor, km, diaria, manutencao]) => R(hoje, 'POST', 'veiculos', { placa, marca, modelo, ano, cor, km, diaria, manutencao }));
      const C = gente.map(([nome, b, bairro], i) => R(hoje, 'POST', 'clientes', { nome, cpf: cpf(b), rg: '000.00' + i, nascimento: `19${80 + i}-0${i + 1}-15`, telefone: `(84) 5550-010${i}`, email: `cliente${i + 1}@exemplo.com`, endereco: `Rua de Exemplo, ${120 + i * 15}`, bairro, cidade: 'Natal', uf: 'RN', cnh: '0000000000' + i, cnhCategoria: i % 2 ? 'B' : 'AB', cnhValidade: `203${i}-0${i + 2}-10` }));
      for (const [c, v, a, ha, z, hz, o = {}] of locs) {
        const now = dia(a, ha), km = s.get('vehicles', V[v].id).km; let f = R(now, 'POST', 'contratos', { clienteId: C[c].id, veiculoId: V[v].id, saida: now, devolucao: dia(z, hz), localSaida: 'Na locadora', localDevolucao: 'Na locadora', kmSaida: km, kmLivre: true, combSaida: 8, acessorios: ['Macaco', 'Chave de rodas', 'Estepe', 'Extintor', 'Triângulo'], diaria: V[v].diaria, seguro: { tipo: 'Parcial', valor: 0 }, taxaServico: 0, pago: o.pago ?? V[v].diaria, formaPago: 'Pix', avariasSaida: o.av || '' });
        if (o.rascunho) continue; const i = f.contrato.id; f = R(now, 'POST', `contratos/${i}/assinar`, { versao: f.versao, nome: C[c].nome, aceite: true, assinatura: rabisco(c + 2), locador: rabisco(9) });
        if (o.fim) R(dia(z, hz), 'POST', `contratos/${i}/encerrar`, { data: dia(z, hz), km: km + o.fim, comb: 8, pago: f.conta.saldo, forma: 'Pix' });
      }
    };
    montar('rota-litoral', 'Rota Litoral', { cor: '#1c4fa1', logo: logo('#1c4fa1', 1), razao: 'Empresa fictícia de demonstração', cnpj: '00.000.000/0000-00', endereco: 'Av. de Exemplo, 1000, Natal/RN', telefone: '(84) 5550-0100' },
      [['ABC1D23', 'Fiat', 'Mobi', '2024', 'Branco', 31420, 220], ['ABC2E34', 'Hyundai', 'HB20', '2025', 'Prata', 18210, 180], ['ABC3F45', 'Chevrolet', 'Onix', '2024', 'Preto', 27650, 190], ['ABC4G56', 'Jeep', 'Renegade', '2025', 'Cinza', 9840, 320], ['ABC5H67', 'Fiat', 'Argo', '2023', 'Vermelho', 45300, 170], ['ABC6J78', 'VW', 'Buggy', '2022', 'Amarelo', 22100, 350, true]],
      [['Carlos Exemplo da Silva', '000000011', 'Lagoa Nova'], ['Ana Modelo de Souza', '000000022', 'Ponta Negra'], ['Pedro Amostra Lima', '000000033', 'Tirol'], ['Beatriz Teste Rocha', '000000044', 'Petrópolis']],
      [[1, 0, -20, '09:00', -17, '09:00', { fim: 410 }], [2, 1, -12, '10:00', -8, '10:00', { fim: 620 }], [3, 3, -9, '08:30', -7, '08:30', { fim: 280 }], [1, 4, -6, '14:00', -3, '14:00', { fim: 350 }], [2, 2, -3, '09:00', -1, '09:00', { pago: 200, av: 'Risco na porta traseira direita' }], [0, 0, -1, '09:30', 0, '23:50', { pago: 200 }], [3, 3, -1, '15:00', 3, '15:00'], [1, 4, 0, '00:05', 2, '09:00', { rascunho: 1, pago: 0 }]]);
    montar('serra-verde', 'Serra Rent a Car', { cor: '#a3281e', logo: logo('#a3281e', 0), razao: 'Empresa fictícia de demonstração', cnpj: '00.000.000/0000-00', endereco: 'Rua de Exemplo, 50, Campina Grande/PB', telefone: '(83) 5550-0200' },
      [['XYZ1A11', 'Toyota', 'Corolla', '2025', 'Branco', 12400, 290], ['XYZ2B22', 'Renault', 'Kwid', '2024', 'Laranja', 20150, 140], ['XYZ3C33', 'Fiat', 'Toro', '2024', 'Preto', 33900, 340]],
      [['Lucas Exemplo Ferreira', '000000055', 'Centro'], ['Marta Modelo Alves', '000000066', 'Prata']], [[0, 1, -8, '09:00', -5, '09:00', { fim: 300 }], [1, 0, -2, '10:00', 4, '10:00']]);
    bd.tenants = [{ id: 'rota-litoral', nome: 'Rota Litoral', plano: 'Mensal', mensalidade: 199, contato: 'Marina', dominio: '', status: 'ativo' }, { id: 'serra-verde', nome: 'Serra Rent a Car', plano: 'Mensal', mensalidade: 149, contato: 'Marina', dominio: '', status: 'ativo' }]; salvar();
  }
  /* Exemplos de manutenção; também entram em demonstrações abertas antes desta versão */
  const exemplos = () => {
    const h = Core.agora().slice(0, 10), D = n => Core.deMs(Core.ms(h) + n * 864e5).slice(0, 10), E = { ABC1D23: { oleo: [-168, 9000, 12, 400], pneus: [-20, 500, 40, 0], bateria: [-300, 6000, 65, 0] }, ABC2E34: { oleo: [-190, 9500, -6, 700], 'filtro-oleo': [-190, 9500, -6, 700], freios: [-60, 3000, 120, 7000] }, ABC3F45: { alinhamento: [-175, 8200, 5, 1800], oleo: [-90, 4000, 90, 6000] }, ABC4G56: { oleo: [-40, 2000, 140, 8000], arrefecimento: [-335, 7000, 28, 0] }, ABC5H67: { suspensao: [-200, 9900, 150, -120], 'filtro-ar': [-100, 5000, 80, 5000] }, XYZ1A11: { oleo: [-160, 8000, 15, 2000] }, XYZ2B22: { freios: [-30, 1000, 150, 9000] } };
    for (const l of Object.values(bd.lojas)) for (const v of l.vehicles) if (!v.plano || (!v.servicos?.length && !v.exemplo && E[v.placa] && !Object.keys(v.plano).length)) { v.plano = {}; v.servicos = []; v.exemplo = 1; for (const [i, [a, k, b, r]] of Object.entries(E[v.placa] || {})) { const km = Math.max(0, v.km - k); v.plano[i] = { data: D(a), km, proxData: D(b), proxKm: r ? v.km + r : 0 }; v.servicos.push({ item: i, data: D(a), km, valor: { oleo: 220, 'filtro-oleo': 45, freios: 380, alinhamento: 130, suspensao: 540, bateria: 0, pneus: 0 }[i] ?? 90, oficina: 'Oficina Exemplo', obs: '', por: 'Marina', em: D(a) + 'T10:00' }); } }
    salvar();
  };
  if (!bd?.lojas) semear(); exemplos();
  const mestreLoja = { get: (_, i) => bd.tenants.find(t => t.id === i) || null, list: () => bd.tenants, put: (_, t) => { const i = bd.tenants.findIndex(x => x.id === t.id); i < 0 ? bd.tenants.push(t) : bd.tenants[i] = t; } };
  const ganchos = { criar: (t, b) => { const s = criar(t.id, t.nome, { cor: b.cor }); const u = s.get('users', 'adm'); s.put('users', { ...u, nome: b.responsavel, email: b.email }); bd.lojas[t.id].users.length = 1; }, resumo: i => { const l = bd.lojas[i]; return { contratos: l.contracts.length, veiculos: l.vehicles.length, tamanho: JSON.stringify(l).length, cor: l.meta[0].cor }; } };
  window.DEMO = {
    mestre: false,
    async api(c, b) {
      const m = b ? 'POST' : 'GET', antes = JSON.stringify(bd);
      try { let r; if (c.startsWith('mestre/')) r = Core.tratarMestre(mestreLoja, ganchos, m, c.slice(7), b && { senha: 'demonstracao', ...b }); else { if (bd.tenants.find(t => t.id === bd.atual)?.status === 'suspenso') throw new Core.Erro(402, 'O acesso desta locadora está suspenso. Fale com o suporte.'); const s = loja(bd.lojas[bd.atual]); r = Core.tratar(s, { user: s.get('users', 'adm'), hash: () => 'x' }, m, c, b && { ...(c === 'usuarios' && !b.id ? { senha: 'demonstracao' } : {}), ...b }); } if (b) salvar(); return structuredClone(r); } catch (e) { bd = JSON.parse(antes); throw e; }
    },
    tarja: esc => `<div class="tarja noprint"><select id="demoSel" aria-label="Ver como">${bd.tenants.map(t => `<option value="${esc(t.id)}" ${!DEMO.mestre && t.id === bd.atual ? 'selected' : ''}>Locadora: ${esc(t.nome)}</option>`).join('')}<option value="*" ${DEMO.mestre ? 'selected' : ''}>Seu painel de revendedor</option></select><button data-a="zerarDemo">Recomeçar</button><small style="color:#c9d0d7;flex-basis:100%">Demonstração com dados fictícios. O que você digitar fica só neste aparelho.</small></div>`,
    trocar(i) { DEMO.mestre = i === '*'; if (!DEMO.mestre) { bd.atual = i; salvar(); } App.limpa(); },
    zerar() { DEMO.mestre = false; semear(); exemplos(); App.limpa(); }
  };
}
