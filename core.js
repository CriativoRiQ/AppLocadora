/* Regras de negócio da locadora. O MESMO arquivo roda no servidor (SQLite) e na demonstração (navegador).
   Recebe um "store" com get/list/put/del e responde às rotas da API. */
(function (g) {
  'use strict';
  class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }
  const falha = (msg, st = 400) => { throw new Erro(st, msg); };
  const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const num = (v, nome, min = 0, max = 1e7) => {
    const n = v === '' || v == null ? 0 : Number(v);
    if (!Number.isFinite(n) || n < min || n > max) falha(`Valor inválido em "${nome}".`);
    return r2(n);
  };
  const txt = (v, max = 300) => String(v ?? '').trim().slice(0, max);
  const dig = v => String(v ?? '').replace(/\D/g, '');
  const reDT = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, reD = /^\d{4}-\d\d-\d\d$/;
  const ms = s => { const m = /^(\d+)-(\d+)-(\d+)(?:T(\d+):(\d+))?/.exec(s || ''); return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4] || 0, m[5] || 0) : NaN; };
  const dt = (v, nome) => { v = String(v || ''); if (!reDT.test(v) || Number.isNaN(ms(v))) falha(`Informe data e hora em "${nome}".`); return v; };
  const dOpc = v => (reD.test(v || '') ? v : '');
  const deMs = n => new Date(n).toISOString().slice(0, 16);
  const agora = (tz = 'America/Fortaleza', d = new Date()) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  };
  const cpfOk = v => {
    const c = dig(v); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
    const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += c[i] * (n + 1 - i); return (s * 10 % 11) % 10; };
    return dv(9) === +c[9] && dv(10) === +c[10];
  };
  const id = () => { const b = new Uint8Array(16); g.crypto.getRandomValues(b); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };

  /* SHA-256 síncrono, para o lacre do contrato ser igual no servidor e no navegador */
  const sha256 = s => {
    const R = (x, n) => (x >>> n) | (x << (32 - n)), K = [], H = [];
    const frac = x => ((x - Math.floor(x)) * 4294967296) | 0;
    for (let n = 2; K.length < 64; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) { if (H.length < 8) H.push(frac(Math.sqrt(n))); K.push(frac(Math.cbrt(n))); } }
    const b = new TextEncoder().encode(s), l = b.length, t = new Uint8Array(((l + 72) >> 6) << 6); t.set(b); t[l] = 128;
    const v = new DataView(t.buffer); v.setUint32(t.length - 8, Math.floor(l / 536870912)); v.setUint32(t.length - 4, (l << 3) >>> 0);
    const w = new Int32Array(64);
    for (let o = 0; o < t.length; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = v.getInt32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = w[i - 15], c = w[i - 2]; w[i] = w[i - 16] + (R(a, 7) ^ R(a, 18) ^ (a >>> 3)) + w[i - 7] + (R(c, 17) ^ R(c, 19) ^ (c >>> 10)); }
      let [a, B, c, d, e, f, G, h] = H;
      for (let i = 0; i < 64; i++) {
        const x = (h + (R(e, 6) ^ R(e, 11) ^ R(e, 25)) + ((e & f) ^ (~e & G)) + K[i] + w[i]) | 0;
        const y = ((R(a, 2) ^ R(a, 13) ^ R(a, 22)) + ((a & B) ^ (a & c) ^ (B & c))) | 0;
        h = G; G = f; f = e; e = (d + x) | 0; d = c; c = B; B = a; a = (x + y) | 0;
      }
      [a, B, c, d, e, f, G, h].forEach((x, i) => H[i] = (H[i] + x) | 0);
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  };

  const CLAUSULAS = `1. O locatário recebe o veículo nas condições descritas na vistoria de saída e deve devolvê-lo no mesmo estado, salvo desgaste natural do uso.
2. O locatário é responsável pelas multas e penalidades decorrentes de infrações às leis e aos regulamentos de trânsito cometidas durante a locação.
3. O veículo só pode ser conduzido pelo locatário e pelo condutor adicional identificado neste contrato, ambos com habilitação válida.
4. É proibido conduzir o veículo em outros estados sem autorização prévia da locadora.
5. A devolução após a data e hora combinadas gera cobrança de diária adicional, respeitada a tolerância informada pela locadora.
6. O veículo deve ser devolvido com o mesmo nível de combustível da saída; a diferença será cobrada.
7. Em caso de acidente, furto ou roubo, o locatário deve comunicar a locadora imediatamente e registrar boletim de ocorrência.
8. As partes aceitam a assinatura eletrônica deste contrato como meio válido de comprovar autoria e integridade, nos termos do art. 10, § 2º, da MP 2.200-2/2001.`;
  const EMPRESA = {
    id: 'empresa', nome: 'Minha Locadora', razao: '', cnpj: '', endereco: '', telefone: '', email: '', cor: '#1c4fa1', logo: '',
    tz: 'America/Fortaleza', taxaServico: 5, toleranciaHoras: 1, prefixo: '', proximo: 1, clausulas: CLAUSULAS,
    acessorios: ['Macaco', 'Chave de rodas', 'Estepe', 'Extintor', 'Triângulo', 'Som', 'Antena', 'Trava de direção'],
    seguros: ['Sem proteção', 'Parcial', 'Total'], avisoDias: [30, 15, 5], avisoKm: [1000, 500, 200]
  };
  /* Manutenção preventiva. Os ids ficam gravados no banco: pode mudar o nome, nunca o id. */
  const ITENS = [['oleo', 'Troca de óleo do motor'], ['filtro-oleo', 'Substituição do filtro de óleo'], ['filtro-ar', 'Substituição do filtro de ar'], ['pneus', 'Calibragem e inspeção dos pneus'], ['freios', 'Revisão das pastilhas e discos de freio'], ['arrefecimento', 'Verificação do líquido de arrefecimento'], ['bateria', 'Inspeção da bateria'], ['velas', 'Verificação das velas de ignição'], ['suspensao', 'Verificação dos amortecedores e suspensão'], ['alinhamento', 'Alinhamento e balanceamento']].map(([id, nome]) => ({ id, nome }));
  /* Nível: -1 sem prazo, 0 em dia, 1 primeiro aviso, 2 segundo aviso, 3 aviso final, 4 atrasada. Vale o que vencer antes: data ou km. */
  const manutencao = (v, e, hoje) => ITENS.map(it => {
    const p = v.plano?.[it.id] || {}, niv = (falta, av) => falta < 0 ? 4 : falta <= av[2] ? 3 : falta <= av[1] ? 2 : falta <= av[0] ? 1 : 0, n = x => x.toLocaleString('pt-BR'), t = [];
    const dias = p.proxData ? Math.round((ms(p.proxData) - ms(hoje.slice(0, 10))) / 864e5) : null, km = p.proxKm ? p.proxKm - (v.km || 0) : null;
    const nd = dias == null ? -1 : niv(dias, e.avisoDias), nk = km == null ? -1 : niv(km, e.avisoKm), nivel = Math.max(nd, nk), D = x => `${n(x)} ${x === 1 ? 'dia' : 'dias'}`;
    if (dias != null) t.push([nd, dias < 0 ? `Atrasada há ${D(-dias)}` : dias === 0 ? 'Vence hoje' : `Vence em ${D(dias)}`]);
    if (km != null) t.push([nk, km < 0 ? `Passou ${n(-km)} km do prazo` : km === 0 ? 'Chegou no KM do prazo' : `Faltam ${n(km)} km`]);
    return { ...it, ...p, nivel, texto: t.filter(x => x[0] === nivel).map(x => x[1]).join(' · ') || 'Sem prazo definido', completo: t.map(x => x[1]).join(' · ') || 'Sem prazo definido' };
  });
  const FORMAS = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência'];

  const diarias = (a, b, tol = 1) => { const h = (ms(b) - ms(a)) / 36e5; if (!(h > 0)) return 1; return Math.max(1, Math.floor(h / 24) + (h % 24 > tol ? 1 : 0)); };
  /* Conta do contrato, na ordem do formulário de papel */
  const calcular = (c, tol = 1) => {
    const ch = c.chegada, dias = ch ? ch.dias : diarias(c.saida, c.devolucao, tol);
    const rodados = ch ? (c.kmAntes || 0) + ch.km - c.kmSaida : null;
    const excedente = !c.kmLivre && rodados != null ? Math.max(0, rodados - c.franquiaKm * dias) : 0;
    const L = [];
    const add = (nome, valor) => { if (valor) L.push({ nome, valor: r2(valor) }); };
    add(`${dias} ${dias > 1 ? 'diárias' : 'diária'}`, dias * c.diaria);
    add(`Proteção ${String(c.seguro.tipo).toLowerCase()}`, dias * c.seguro.valor);
    add(`${excedente} km excedentes`, excedente * c.valorKm);
    add('Taxa de retorno', c.taxaRetorno); add('Outros', c.outros);
    if (ch) { add('Combustível', ch.valorComb); add('Avarias', ch.valorAvarias); add('Outros na devolução', ch.extras); }
    const sub = r2(L.reduce((s, x) => s + x.valor, 0)), desconto = Math.min(sub, c.desconto || 0);
    const servico = r2((sub - desconto) * (c.taxaServico || 0) / 100), total = r2(sub - desconto + servico);
    const pago = r2((c.pagamentos || []).reduce((s, p) => s + p.valor, 0));
    return { dias, rodados, excedente, linhas: L, subtotal: sub, desconto, servico, total, pago, saldo: r2(total - pago) };
  };

  const imagem = v => { v = String(v || ''); if (v.length > 3e6 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) falha('Imagem inválida ou grande demais.'); return v; };
  const empresa = s => ({ ...EMPRESA, ...(s.get('meta', 'empresa') || {}) });
  const marca = e => ({ nome: e.nome, cor: e.cor, logo: e.logo, telefone: e.telefone });
  const semSenha = u => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel, ativo: u.ativo });
  const evento = (c, ctx, texto) => (c.eventos ||= []).push({ em: ctx.now, por: ctx.user?.nome || 'Cliente', texto });
  const guarda = (s, img) => { const f = { id: id(), data: imagem(img) }; s.put('files', f); return f.id; };
  /* Fotos: aceita imagem nova (data:) ou o id de uma já salva neste contrato */
  const fotos = (s, lista, antigas = []) => (Array.isArray(lista) ? lista.slice(0, 12) : []).map(f => antigas.includes(f) ? f : guarda(s, f));

  const instantaneo = (s, c) => {
    const e = empresa(s), cl = s.get('customers', c.clienteId) || {}, v = s.get('vehicles', c.veiculoId) || {}, k = calcular({ ...c, chegada: null }, e.toleranciaHoras);
    const P = (o, ks) => Object.fromEntries(ks.map(x => [x, o[x] ?? '']));
    return {
      numero: c.numero, emitidoPor: c.emitidoPor, criadoEm: c.criadoEm,
      empresa: P(e, ['nome', 'razao', 'cnpj', 'endereco', 'telefone', 'email', 'toleranciaHoras']),
      cliente: P(cl, ['nome', 'cpf', 'rg', 'passaporte', 'nascimento', 'telefone', 'email', 'endereco', 'bairro', 'cidade', 'uf', 'cep', 'cnh', 'cnhCategoria', 'cnhValidade']),
      veiculo: P(v, ['marca', 'modelo', 'placa', 'ano', 'cor']),
      ...P(c, ['saida', 'devolucao', 'localSaida', 'localDevolucao', 'kmSaida', 'kmLivre', 'franquiaKm', 'valorKm', 'diaria', 'acessorios', 'combSaida', 'avariasSaida', 'fotosSaida', 'condutor', 'seguro', 'caucao', 'taxaServico', 'obs', 'pagamentos']),
      conta: k, clausulas: e.clausulas
    };
  };
  const documento = (s, c) => {
    const d = s.get('docs', c.id);
    if (d) return { texto: d.texto, snap: JSON.parse(d.texto), integro: sha256(d.texto + '|' + d.selo) === c.assinatura.hash };
    const texto = JSON.stringify(instantaneo(s, c)); return { texto, snap: JSON.parse(texto), integro: null };
  };
  const completo = (s, c) => {
    const d = documento(s, c), f = x => x ? s.get('files', x)?.data || '' : '';
    return { contrato: c, doc: d.snap, versao: sha256(d.texto), integro: d.integro, conta: calcular(c, empresa(s).toleranciaHoras), assinaturaImg: f(c.assinatura?.fileId), locadorImg: f(c.locadorFile) };
  };
  const assinar = (s, c, b, ctx) => {
    if (c.status !== 'rascunho') falha('Este contrato já foi assinado ou cancelado.', 409);
    if (!b.aceite) falha('É preciso aceitar os termos para assinar.');
    const texto = JSON.stringify(instantaneo(s, c));
    if (b.versao !== sha256(texto)) falha('O contrato mudou depois de aberto. Recarregue e confira antes de assinar.', 409);
    const img = imagem(b.assinatura), nome = txt(b.nome, 120); if (nome.length < 3) falha('Informe o nome de quem assina.');
    if (b.locador && ctx.user) c.locadorFile = guarda(s, b.locador);
    const selo = [ctx.now, nome, ctx.ip || '', sha256(img)].join('|');
    s.put('docs', { id: c.id, texto, selo });
    c.assinatura = { em: ctx.now, nome, ip: ctx.ip || '', origem: ctx.user ? 'Presencial' : 'Pelo link', fileId: guarda(s, img), hash: sha256(texto + '|' + selo) };
    c.status = 'aberto'; evento(c, ctx, `Contrato assinado por ${nome} (${c.assinatura.origem.toLowerCase()})`);
    s.put('contracts', c); return completo(s, c);
  };
  const conflito = (s, vid, de, ate, menos, now) => s.list('contracts').find(c => c.id !== menos && c.veiculoId === vid && (c.status === 'aberto' || c.status === 'rascunho')
    && c.saida < ate && (c.status === 'aberto' && c.devolucao < now ? now : c.devolucao) > de);

  const salvarCliente = (s, b) => {
    const a = b.id ? s.get('customers', b.id) || falha('Cliente não encontrado.', 404) : { id: id() };
    const c = { id: a.id, nome: txt(b.nome, 120), cpf: dig(b.cpf), passaporte: txt(b.passaporte, 30), rg: txt(b.rg, 30), nascimento: dOpc(b.nascimento), telefone: txt(b.telefone, 30), email: txt(b.email, 120), endereco: txt(b.endereco), bairro: txt(b.bairro, 80), cidade: txt(b.cidade, 80), uf: txt(b.uf, 2).toUpperCase(), cep: txt(b.cep, 10), cnh: dig(b.cnh).slice(0, 11), cnhCategoria: txt(b.cnhCategoria, 5).toUpperCase(), cnhValidade: dOpc(b.cnhValidade) };
    if (c.nome.length < 3) falha('Informe o nome completo do cliente.');
    if (c.cpf ? !cpfOk(c.cpf) : !c.passaporte) falha(c.cpf ? 'CPF inválido. Confira os números.' : 'Informe o CPF ou o passaporte.');
    if (!c.cnh || !c.cnhValidade) falha('Informe o número e a validade da CNH.');
    if (c.cpf && s.list('customers').some(x => x.id !== c.id && x.cpf === c.cpf)) falha('Já existe um cliente com este CPF.', 409);
    s.put('customers', c); return c;
  };
  const salvarContrato = (s, b, ctx, e) => {
    const velho = b.id ? s.get('contracts', b.id) || falha('Contrato não encontrado.', 404) : null;
    if (velho && velho.status !== 'rascunho') falha('Contrato assinado não pode ser alterado.', 409);
    const cl = s.get('customers', b.clienteId) || falha('Escolha o cliente.'), v = s.get('vehicles', b.veiculoId) || falha('Escolha o veículo.');
    if (v.inativo || v.manutencao) falha('Este veículo não está disponível.', 409);
    const saida = dt(b.saida, 'Saída'), devolucao = dt(b.devolucao, 'Devolução');
    if (devolucao <= saida) falha('A devolução precisa ser depois da saída.');
    if (cl.cnhValidade < devolucao.slice(0, 10)) falha('A CNH do cliente vence antes da devolução.');
    const cf = conflito(s, v.id, saida, devolucao, velho?.id, ctx.now); if (cf) falha(`Veículo ocupado neste período pelo contrato ${cf.numero}.`, 409);
    const cd = b.condutor || {}, sg = b.seguro || {}, ca = b.caucao || {};
    if (cd.nome && (!cd.cnh || !reD.test(cd.validade || ''))) falha('Informe a CNH e a validade do condutor adicional.');
    if (cd.nome && cd.validade < devolucao.slice(0, 10)) falha('A CNH do condutor adicional vence antes da devolução.');
    const c = {
      id: velho?.id || id(), token: velho?.token || id() + id(), numero: velho?.numero, status: 'rascunho',
      clienteId: cl.id, clienteNome: cl.nome, clienteTel: cl.telefone, veiculoId: v.id, placa: v.placa, veiculoNome: `${v.marca} ${v.modelo}`,
      saida, devolucao, localSaida: txt(b.localSaida, 120), localDevolucao: txt(b.localDevolucao, 120),
      kmSaida: num(b.kmSaida, 'KM de saída'), kmAntes: 0, kmLivre: !!b.kmLivre, franquiaKm: num(b.franquiaKm, 'Franquia'), valorKm: num(b.valorKm, 'Valor por km'),
      diaria: num(b.diaria, 'Diária', 0.01), acessorios: (b.acessorios || []).filter(a => e.acessorios.includes(a)), combSaida: Math.round(num(b.combSaida, 'Combustível', 0, 8)),
      avariasSaida: txt(b.avariasSaida, 1000), fotosSaida: fotos(s, b.fotosSaida, velho?.fotosSaida),
      condutor: cd.nome ? { nome: txt(cd.nome, 120), cnh: dig(cd.cnh), validade: dOpc(cd.validade) } : null,
      seguro: { tipo: e.seguros.includes(sg.tipo) ? sg.tipo : e.seguros[0], valor: num(sg.valor, 'Proteção') }, caucao: { valor: num(ca.valor, 'Caução'), forma: txt(ca.forma, 40) },
      taxaRetorno: num(b.taxaRetorno, 'Taxa de retorno'), outros: num(b.outros, 'Outros'), desconto: num(b.desconto, 'Desconto'), taxaServico: num(b.taxaServico, 'Taxa de serviço', 0, 100),
      obs: txt(b.obs, 2000), pagamentos: [], emitidoPor: velho?.emitidoPor || ctx.user.nome, criadoEm: velho?.criadoEm || ctx.now, eventos: velho?.eventos || [],
      uso: [{ veiculoId: v.id, placa: v.placa, de: saida, ate: null }]
    };
    if (c.kmSaida < (v.km || 0)) falha(`O KM de saída é menor que o último registrado (${v.km}).`);
    const pg = num(b.pago, 'Pago na saída'); if (pg) c.pagamentos.push({ em: ctx.now, valor: pg, forma: FORMAS.includes(b.formaPago) ? b.formaPago : FORMAS[0] });
    if (!velho) { c.numero = e.prefixo + String(e.proximo).padStart(5, '0'); s.put('meta', { ...e, proximo: e.proximo + 1 }); }
    evento(c, ctx, velho ? 'Contrato alterado antes da assinatura' : 'Contrato emitido'); s.put('contracts', c); return completo(s, c);
  };

  const acoes = {
    assinar,
    cancelar(s, c, b, ctx) { if (c.status !== 'rascunho') falha('Só é possível cancelar antes da assinatura.', 409); c.status = 'cancelado'; evento(c, ctx, 'Contrato cancelado'); },
    pagar(s, c, b, ctx) {
      if (c.status === 'cancelado' || c.status === 'rascunho') falha('Assine o contrato antes de lançar pagamentos.', 409);
      const valor = num(b.valor, 'Valor', 0.01), forma = FORMAS.includes(b.forma) ? b.forma : FORMAS[0]; c.pagamentos.push({ em: ctx.now, valor, forma }); evento(c, ctx, `Pagamento de R$ ${valor.toFixed(2).replace('.', ',')} em ${forma}`);
    },
    prorrogar(s, c, b, ctx) {
      if (c.status !== 'aberto') falha('O contrato não está em andamento.', 409);
      const ate = dt(b.devolucao, 'Nova devolução'); if (ate <= c.devolucao) falha('A nova data precisa ser depois da atual.');
      if ((s.get('customers', c.clienteId)?.cnhValidade || '') < ate.slice(0, 10)) falha('A CNH do cliente vence antes da nova data.');
      const cf = conflito(s, c.veiculoId, c.saida, ate, c.id, ctx.now); if (cf) falha(`Veículo já reservado no contrato ${cf.numero}.`, 409);
      const [d, h] = ate.split('T'); c.devolucao = ate; evento(c, ctx, `Prorrogado até ${d.split('-').reverse().join('/')} às ${h}`);
    },
    trocar(s, c, b, ctx) {
      if (c.status !== 'aberto') falha('O contrato não está em andamento.', 409);
      const novo = s.get('vehicles', b.veiculoId) || falha('Escolha o novo veículo.'), old = s.get('vehicles', c.veiculoId);
      if (novo.id === old.id || novo.inativo || novo.manutencao) falha('Escolha outro veículo disponível.');
      const cf = conflito(s, novo.id, ctx.now, c.devolucao > ctx.now ? c.devolucao : ctx.now + 'z', c.id, ctx.now); if (cf) falha(`Veículo ocupado pelo contrato ${cf.numero}.`, 409);
      const kd = num(b.kmDevolvido, 'KM do veículo devolvido'), kn = num(b.kmNovo, 'KM do novo veículo');
      if (kd < c.kmSaida) falha('O KM devolvido é menor que o de saída.'); if (kn < (novo.km || 0)) falha(`O KM do novo veículo é menor que o registrado (${novo.km}).`);
      old.km = kd; old.manutencao = !!b.manutencao; s.put('vehicles', old);
      c.kmAntes = (c.kmAntes || 0) + kd - c.kmSaida; c.kmSaida = kn; c.uso[c.uso.length - 1].ate = ctx.now; c.uso.push({ veiculoId: novo.id, placa: novo.placa, de: ctx.now, ate: null });
      evento(c, ctx, `Veículo trocado: ${c.placa} (${kd} km) por ${novo.placa} (${kn} km)`); c.veiculoId = novo.id; c.placa = novo.placa; c.veiculoNome = `${novo.marca} ${novo.modelo}`;
    },
    encerrar(s, c, b, ctx, e) {
      if (c.status !== 'aberto') falha('O contrato não está em andamento.', 409);
      const data = dt(b.data, 'Chegada'), km = num(b.km, 'KM de chegada'); if (data < c.saida) falha('A chegada é anterior à saída.');
      if (km < c.kmSaida) falha(`O KM de chegada é menor que o de saída (${c.kmSaida}).`);
      c.chegada = { data, km, comb: Math.round(num(b.comb, 'Combustível', 0, 8)), avarias: txt(b.avarias, 1000), fotos: fotos(s, b.fotos), dias: Math.round(num(b.dias || diarias(c.saida, data, e.toleranciaHoras), 'Diárias', 1, 3650)), valorComb: num(b.valorComb, 'Combustível'), valorAvarias: num(b.valorAvarias, 'Avarias'), extras: num(b.extras, 'Outros') };
      const pg = num(b.pago, 'Recebido'); if (pg) c.pagamentos.push({ em: ctx.now, valor: pg, forma: FORMAS.includes(b.forma) ? b.forma : FORMAS[0] });
      c.uso[c.uso.length - 1].ate = data; c.status = 'encerrado'; const v = s.get('vehicles', c.veiculoId); v.km = km; v.manutencao = !!b.manutencao; s.put('vehicles', v);
      evento(c, ctx, `Veículo devolvido com ${km} km. Contrato encerrado por ${ctx.user.nome}`);
    }
  };

  /* Rotas da locadora. ctx = {user, now, ip, hash(senha)} */
  function tratar(s, ctx, metodo, caminho, b = {}) {
    const [a, i, acao] = caminho.split('?')[0].split('/').filter(Boolean), q = new URLSearchParams(caminho.split('?')[1] || ''), e = empresa(s);
    ctx = { ...ctx, now: ctx.now || agora(e.tz) }; const M = metodo + ' ' + a, admin = () => ctx.user?.papel === 'admin' || falha('Somente o administrador pode fazer isso.', 403);
    if (M === 'GET marca') return marca(e);
    if (a === 'pub') {
      const c = s.list('contracts').find(x => x.token === i && x.status !== 'cancelado') || falha('Contrato não encontrado.', 404);
      if (metodo === 'POST' && acao === 'assinar') assinar(s, c, b, { ...ctx, user: null });
      const f = completo(s, c); return { marca: marca(e), status: c.status, clienteNome: c.clienteNome, assinatura: c.assinatura && { ...c.assinatura, fileId: '' }, doc: f.doc, versao: f.versao, integro: f.integro, assinaturaImg: f.assinaturaImg, locadorImg: f.locadorImg };
    }
    if (!ctx.user) falha('Entre para continuar.', 401);
    const leve = c => ({ ...c, conta: calcular(c, e.toleranciaHoras) });
    switch (M) {
      case 'GET inicio': {
        const cs = s.list('contracts').sort((x, y) => (x.criadoEm < y.criadoEm ? 1 : -1)), rec = cs.slice(0, 300);
        return { empresa: e, usuario: semSenha(ctx.user), agora: ctx.now, formas: FORMAS, veiculos: s.list('vehicles'), clientes: s.list('customers'), usuarios: ctx.user.papel === 'admin' ? s.list('users').map(semSenha) : [], contratos: cs.filter((c, n) => n < rec.length || c.status === 'aberto' || c.status === 'rascunho').map(leve) };
      }
      case 'POST clientes': return salvarCliente(s, b);
      case 'POST veiculos': {
        const o = b.id ? s.get('vehicles', b.id) || falha('Veículo não encontrado.', 404) : { id: id() }, placa = txt(b.placa, 8).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!/^[A-Z]{3}\d[A-Z0-9]\d\d$/.test(placa)) falha('Placa inválida. Use ABC1D23 ou ABC1234.');
        if (s.list('vehicles').some(v => v.id !== o.id && v.placa === placa)) falha('Já existe um veículo com esta placa.', 409);
        const v = { id: o.id, placa, marca: txt(b.marca, 40), modelo: txt(b.modelo, 60), ano: txt(b.ano, 9), cor: txt(b.cor, 30), categoria: txt(b.categoria, 40), km: num(b.km, 'KM'), diaria: num(b.diaria, 'Diária'), manutencao: !!b.manutencao, inativo: !!b.inativo, plano: o.plano || {}, servicos: o.servicos || [] };
        if (!v.marca || !v.modelo) falha('Informe marca e modelo.'); s.put('vehicles', v); return v;
      }
      case 'POST manutencoes': {
        const hoje = ctx.now.slice(0, 10);
        if (i === 'ciente') { /* cada usuário confirma o aviso uma vez por nível */
          for (const v of s.list('vehicles')) { let mudou = 0; for (const m of manutencao(v, e, hoje)) if (m.nivel > 0 && (m.ciente?.[ctx.user.id] || 0) < m.nivel) { (v.plano[m.id].ciente ||= {})[ctx.user.id] = m.nivel; mudou = 1; } if (mudou) s.put('vehicles', v); }
          return { ok: true };
        }
        const v = s.get('vehicles', i) || falha('Veículo não encontrado.', 404), inteiro = (x, nome) => Math.round(num(x, nome));
        if (acao === 'km') { const km = inteiro(b.km, 'KM atual'); if (km < (v.km || 0)) falha(`O KM não pode ser menor que o registrado (${v.km}). Para corrigir, use Editar dados.`); v.km = km; s.put('vehicles', v); return v; }
        const it = ITENS.find(x => x.id === acao) || falha('Item de manutenção desconhecido.', 404), data = dOpc(b.data), proxData = dOpc(b.proxData), proxKm = inteiro(b.proxKm, 'Próximo KM'), km = inteiro(b.km, 'KM no dia do serviço');
        if (data > hoje) falha('A data do serviço não pode ser no futuro.');
        if (!proxData && !proxKm) falha('Informe a próxima data, o próximo KM ou os dois.');
        if (data && proxData && proxData <= data) falha('A próxima data precisa ser depois do serviço.'); if (proxKm && proxKm <= km) falha('O próximo KM precisa ser maior que o KM do serviço.');
        v.plano ||= {}; v.servicos ||= []; const reg = { item: it.id, data, km, valor: num(b.valor, 'Valor'), oficina: txt(b.oficina, 120), obs: txt(b.obs, 500), por: ctx.user.nome, em: ctx.now };
        const ult = b.corrigir ? v.servicos.findLast(x => x.item === it.id) : null;
        if (ult) Object.assign(ult, reg); else if (data) v.servicos.push(reg);
        if (km > (v.km || 0)) v.km = km;
        v.plano[it.id] = { data, km, proxData, proxKm }; s.put('vehicles', v); return v;
      }
      case 'GET contratos': {
        if (i) { const c = s.get('contracts', i) || falha('Contrato não encontrado.', 404); return completo(s, c); }
        const t = (q.get('q') || '').toLowerCase(); return s.list('contracts').filter(c => `${c.numero} ${c.clienteNome} ${c.placa} ${c.veiculoNome}`.toLowerCase().includes(t)).sort((x, y) => (x.criadoEm < y.criadoEm ? 1 : -1)).slice(0, 100).map(leve);
      }
      case 'POST contratos': {
        if (!i) return salvarContrato(s, b, ctx, e);
        const c = s.get('contracts', i) || falha('Contrato não encontrado.', 404); if (!Object.hasOwn(acoes, acao || '')) falha('Ação desconhecida.', 404);
        acoes[acao](s, c, b, ctx, e); s.put('contracts', c); return completo(s, c);
      }
      case 'GET arquivos': return { data: s.get('files', i)?.data || falha('Arquivo não encontrado.', 404) };
      case 'GET multas': { /* quem estava com a placa naquele momento? */
        const p = txt(q.get('placa'), 8).toUpperCase().replace(/[^A-Z0-9]/g, ''), quando = dt(q.get('quando'), 'Data da infração');
        return s.list('contracts').filter(c => c.assinatura && c.uso.some(u => u.placa === p && u.de <= quando && (u.ate || '9999') >= quando)).map(c => ({ id: c.id, numero: c.numero, veiculoNome: c.veiculoNome, saida: c.saida, chegada: c.chegada?.data || '', condutor: c.condutor, cliente: s.get('customers', c.clienteId) }));
      }
      case 'POST empresa': {
        admin(); const cor = /^#[0-9a-f]{6}$/i.test(b.cor || '') ? b.cor : e.cor, lista = v => String(v || '').split('\n').map(x => txt(x, 40)).filter(Boolean).slice(0, 30);
        const avisos = (o, atual, nome) => { if (!o) return atual; const l = [o.a, o.b, o.c].map(x => Math.round(num(x, 'Avisos', 0, 1e6))); if (!(l[0] > l[1] && l[1] > l[2])) falha(`Nos avisos em ${nome}, cada aviso precisa ser menor que o anterior.`); return l; };
        const n = { ...e, nome: txt(b.nome, 80) || falha('Informe o nome da locadora.'), razao: txt(b.razao, 120), cnpj: txt(b.cnpj, 20), endereco: txt(b.endereco), telefone: txt(b.telefone, 60), email: txt(b.email, 120), cor, logo: b.logo ? imagem(b.logo) : '', taxaServico: num(b.taxaServico, 'Taxa de serviço', 0, 100), toleranciaHoras: num(b.toleranciaHoras, 'Tolerância', 0, 23), prefixo: txt(b.prefixo, 8), clausulas: txt(b.clausulas, 30000), acessorios: lista(b.acessorios), seguros: lista(b.seguros), avisoDias: avisos(b.avisoDias, e.avisoDias, 'dias'), avisoKm: avisos(b.avisoKm, e.avisoKm, 'km') };
        if (!n.seguros.length) n.seguros = ['Sem proteção']; s.put('meta', n); return n;
      }
      case 'POST usuarios': {
        admin(); const o = b.id ? s.get('users', b.id) || falha('Usuário não encontrado.', 404) : { id: id() }, email = txt(b.email, 120).toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email)) falha('E-mail inválido.'); if (s.list('users').some(u => u.id !== o.id && u.email === email)) falha('Já existe um usuário com este e-mail.', 409);
        const u = { ...o, nome: txt(b.nome, 80) || falha('Informe o nome.'), email, papel: b.papel === 'admin' ? 'admin' : 'atendente', ativo: b.ativo !== false };
        if (u.id === ctx.user.id && (u.papel !== 'admin' || !u.ativo)) falha('Você não pode remover o seu próprio acesso de administrador.');
        if (b.senha) { if (String(b.senha).length < 8) falha('A senha precisa de pelo menos 8 caracteres.'); u.senha = ctx.hash(String(b.senha)); } else if (!u.senha) falha('Defina uma senha.');
        s.put('users', u); return semSenha(u);
      }
      case 'GET backup': admin(); return { geradoEm: ctx.now, empresa: e, veiculos: s.list('vehicles'), clientes: s.list('customers'), contratos: s.list('contracts'), documentos: s.list('docs'), arquivos: s.list('files') };
    }
    falha('Rota não encontrada.', 404);
  }

  /* Rotas do revendedor (dono do sistema). h = {criar(t,b), resumo(slug)} */
  const RESERVADOS = ['admin', 'app', 'api', 'www', 'static', 'healthz'];
  function tratarMestre(s, h, metodo, caminho, b = {}) {
    const [a, slug] = caminho.split('/').filter(Boolean);
    if (a !== 'locadoras') falha('Rota não encontrada.', 404);
    if (metodo === 'GET') return s.list('tenants').map(t => ({ ...t, ...h.resumo(t.id) })).sort((x, y) => x.nome.localeCompare(y.nome));
    const t = slug ? s.get('tenants', slug) || falha('Locadora não encontrada.', 404) : null;
    const dominio = txt(b.dominio, 120).toLowerCase(); if (dominio && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(dominio)) falha('Domínio inválido.');
    if (dominio && s.list('tenants').some(x => x.id !== slug && x.dominio === dominio)) falha('Este domínio já está em uso.', 409);
    const comum = { nome: txt(b.nome, 80) || falha('Informe o nome da locadora.'), plano: txt(b.plano, 40), mensalidade: num(b.mensalidade, 'Mensalidade'), contato: txt(b.contato, 120), dominio, status: b.status === 'suspenso' ? 'suspenso' : 'ativo' };
    if (t) { const n = { ...t, ...comum }; s.put('tenants', n); return n; }
    const novo = txt(b.id, 40).toLowerCase(); if (!/^[a-z0-9][a-z0-9-]{1,38}$/.test(novo) || RESERVADOS.includes(novo)) falha('Endereço inválido. Use letras minúsculas, números e hífen.');
    if (s.get('tenants', novo)) falha('Este endereço já está em uso.', 409);
    if (!/^\S+@\S+\.\S+$/.test(b.email || '')) falha('Informe o e-mail do administrador.'); if (String(b.senha || '').length < 8) falha('A senha inicial precisa de pelo menos 8 caracteres.');
    const n = { id: novo, criadoEm: agora().slice(0, 10), ...comum }; h.criar(n, b); s.put('tenants', n); return n;
  }

  const Core = { Erro, ITENS, manutencao, tratar, tratarMestre, calcular, diarias, agora, cpfOk, sha256, ms, deMs, dig, id, EMPRESA, FORMAS };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core; else g.Core = Core;
})(globalThis);
