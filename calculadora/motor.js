/*
 * Desenvolvido por Jonathan Castilho (github.com/jcastilho-droid). Para copiar ou reutilizar, peça permissão ao autor.
 * Motor de cálculo de CBS, IBS e Imposto Seletivo que roda no navegador.
 * Reproduz as regras da Calculadora de Tributos da Receita Federal
 * (github.com/ReceitaFederal/calculadora-rtc-regime-regular e calculadora-rtc-simples-nacional,
 * licença MIT): as fórmulas vêm do próprio banco oficial (TRATAMENTO_TRIBUTARIO), exportado
 * para dados/rtc.json, e a política numérica é a mesma (conta exata, arredondamento HALF_EVEN,
 * 2 casas nos valores e 4 nas alíquotas publicadas).
 */
(function (raiz) {
  const Dec = (typeof require !== 'undefined' && !raiz.Decimal) ? require('../assets/decimal.js') : raiz.Decimal;
  const D = Dec.clone({ precision: 80, rounding: Dec.ROUND_HALF_EVEN, toExpNeg: -40, toExpPos: 40 });
  const D34 = Dec.clone({ precision: 34, rounding: Dec.ROUND_HALF_EVEN });
  const Z = new D(0), UM = new D(1), CEM = new D(100);
  const dec = v => v == null || v === '' ? null : (v instanceof D ? v : new D(String(v).replace(',', '.')));
  const div = (a, b) => new D(new D34(a.toString()).div(new D34(b.toString())).toString());
  const r2 = v => v == null ? null : v.toDecimalPlaces(2, Dec.ROUND_HALF_EVEN);
  const r4 = v => v == null ? null : v.toDecimalPlaces(4, Dec.ROUND_HALF_EVEN);
  const pf = v => v == null ? null : v.div(CEM);        // percentual -> fração (exato)
  const fp = v => v == null ? null : v.times(CEM);      // fração -> percentual
  const publicar = f => f == null ? null : pf(r4(fp(f))); // alíquota publicada (4 casas, em p.p.)
  const vig = (dt, ini, fim) => (!ini || ini <= dt) && (!fim || fim >= dt);

  class ErroCalculo extends Error { constructor(msg, codigo) { super(msg); this.codigo = codigo; } }

  // ---------- avaliador das fórmulas do banco (aritmética exata) ----------
  function avaliar(expr, vars) {
    const e = String(expr).trim();
    if (e in vars) return vars[e] ?? Z;
    const tk = e.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|[()+\-*/]/g) || [];
    let i = 0;
    const peek = () => tk[i], next = () => tk[i++];
    const prim = () => {
      const t = next();
      if (t === '(') { const v = soma(); if (next() !== ')') throw new ErroCalculo('Expressão inválida: ' + e); return v; }
      if (t === '-') return prim().neg();
      if (t === '+') return prim();
      if (/^\d/.test(t)) return new D(t);
      if (/^[A-Za-z_]/.test(t)) { if (!(t in vars)) throw new ErroCalculo('Variável não mapeada: ' + t); return vars[t] ?? Z; }
      throw new ErroCalculo('Expressão inválida: ' + e);
    };
    const prod = () => { let v = prim(); while (peek() === '*' || peek() === '/') { const op = next(), w = prim(); if (op === '*') v = v.times(w); else { if (w.isZero()) throw new ErroCalculo('Divisão por zero'); v = div(v, w); } } return v; };
    const soma = () => { let v = prod(); while (peek() === '+' || peek() === '-') { const op = next(), w = prod(); v = op === '+' ? v.plus(w) : v.minus(w); } return v; };
    const r = soma();
    if (i !== tk.length) throw new ErroCalculo('Expressão inválida: ' + e);
    return r;
  }

  function Motor(dados) {
    const DD = dados;
    const cstPorId = Object.fromEntries(DD.cst.map(c => [c.id, c]));
    const T = { IS: 1, CBS: 2, IBSUF: 3, IBSMUN: 4 };

    // ---------- consultas (mesmas regras dos repositórios oficiais) ----------
    const situacao = (cd, tributo, dt) => DD.cst.find(s => s.cd === cd && vig(dt, s.ini, s.fim) && s.tributos.includes(tributo)) || null;
    function validarCst(cd, tributo, dt) {
      if (!situacao(cd, tributo, dt)) throw new ErroCalculo(`CST ${cd || '(vazio)'} não encontrado para ${tributo === T.IS ? 'o Imposto Seletivo' : 'a CBS e o IBS'} em ${dt}.`, 'CST');
    }
    function classe(cd, tributo, dt) {
      const c = DD.classes.find(x => x.cd === cd && vig(dt, x.ini, x.fim) && (cstPorId[x.cst]?.tributos || []).includes(tributo));
      if (!c) throw new ErroCalculo(`Classificação tributária ${cd || '(vazia)'} não encontrada${tributo === T.IS ? ' para o Imposto Seletivo' : ''} em ${dt}.`, 'CCLASSTRIB');
      return { ...c, cstCd: cstPorId[c.cst].cd, gRed: cstPorId[c.cst].gRed, gIBSCBS: cstPorId[c.cst].gIBSCBS };
    }
    function tratamento(cltrId, dt) {
      const tc = DD.tratClass.find(([c, , i, f]) => c === cltrId && vig(dt, i, f));
      if (!tc) throw new ErroCalculo('Tratamento tributário não encontrado para a classificação.', 'TRATAMENTO');
      return { id: tc[1], ...DD.tratamentos[tc[1]] };
    }
    const reducao = (cltrId, tributo, dt) => { const r = DD.reducao.find(([c, t, , i, f]) => c === cltrId && t === tributo && vig(dt, i, f)); return r ? dec(r[2]) : null; };
    function aliquotaReferencia(tributo, dt) {
      const r = DD.aliqRef.find(([t, , i, f]) => t === tributo && vig(dt, i, f));
      if (!r) throw new ErroCalculo(`Não há alíquota de referência da ${nomeTrib(tributo)} em ${dt}. A partir de 2027, informe as alíquotas.`, 'ALIQUOTA');
      return dec(r[1]);
    }
    const aliquotaPadrao = (tributo, dt) => aliquotaReferencia(tributo, dt); // ALIQUOTA_PADRAO vazia: vale a referência
    const prefixo = (cod, p) => cod && p && cod.startsWith(p);
    function adValoremPorClasse(tributo, cltrId, dt) {
      const a = Object.values(DD.adValorem).find(([t, , i, f, c]) => t === tributo && c === cltrId && vig(dt, i, f));
      return a && a[1] != null ? dec(a[1]) : null;
    }
    function adValoremServico(nbs, tributo, cltrId, dt) {
      const c = DD.adValoremServico.filter(([cd, id, i, f]) => prefixo(nbs, cd) && vig(dt, i, f) && DD.adValorem[id] && DD.adValorem[id][0] === tributo && (cltrId == null || DD.adValorem[id][4] === cltrId))
        .sort((a, b) => b[0].length - a[0].length)[0];
      return c && DD.adValorem[c[1]][1] != null ? dec(DD.adValorem[c[1]][1]) : null;
    }
    function adValoremProduto(ncm, tributo, dt) {
      const c = DD.adValoremProduto.filter(([cd, id, i, f]) => prefixo(ncm, cd) && vig(dt, i, f) && DD.adValorem[id] && DD.adValorem[id][0] === tributo)
        .sort((a, b) => b[0].length - a[0].length)[0];
      return c ? { existe: true, valor: DD.adValorem[c[1]][1] != null ? dec(DD.adValorem[c[1]][1]) : null } : null;
    }
    function adRemProduto(ncm, tributo, dt) {
      const c = DD.adRemProduto.filter(([cd, id, i, f]) => prefixo(ncm, cd) && vig(dt, i, f) && DD.adRem[id] && DD.adRem[id][0] === tributo)
        .sort((a, b) => b[0].length - a[0].length)[0];
      return c ? { existe: true, valor: DD.adRem[c[1]][1] != null ? dec(DD.adRem[c[1]][1]) : null, unidade: DD.unidades[DD.adRem[c[1]][2]] } : null;
    }
    function validarAnexo(tipo, cod, cl, dt) {
      const lista = (tipo === 'ncm' ? DD.ncmAplic : DD.nbsAplic).filter(([c, , i, f]) => c === cl.id && vig(dt, i, f));
      const T_ = tipo.toUpperCase(), len = tipo === 'ncm' ? 8 : 9;
      if (!lista.length) return false;
      if (!cod || cod.length !== len) throw new ErroCalculo(`A classificação ${cl.cd} exige o ${T_} completo (${len} dígitos), porque vale só para os códigos do anexo da LC 214/2025.`, T_);
      const cobrem = lista.filter(([, p]) => prefixo(cod, p));
      if (!cobrem.length) throw new ErroCalculo(`${T_} ${cod} não está vinculado à classificação ${cl.cd} (fora do anexo da LC 214/2025).`, T_);
      const exc = e => e.filter(([, i, f]) => vig(dt, i, f));
      const temExc = cobrem.some(([, , , , e]) => exc(e).some(([x]) => prefixo(cod, x)));
      const semExc = cobrem.some(([, , , , e]) => exc(e).length === 0);
      if (temExc && !semExc) throw new ErroCalculo(`${T_} ${cod} está nas exceções do anexo da classificação ${cl.cd}.`, T_);
      return true;
    }
    const redutorCompraGov = (tp, dt) => { if (!tp) return Z; const r = DD.redutorCompraGov.find(([, i, f]) => vig(dt, i, f)); if (!r) throw new ErroCalculo('Redutor de compra governamental não encontrado.'); return dec(r[0]); };
    const transfCBS = dt => { const r = DD.transfCBS.find(([, i, f]) => vig(dt, i, f)); return r ? dec(r[0]) : Z; };
    const nomeTrib = t => ({ 1: 'Imposto Seletivo', 2: 'CBS', 3: 'IBS estadual', 4: 'IBS municipal' })[t];
    const fundamentacao = (cltrId, dt) => DD.fundamentacao.find(([c, , , i, f]) => c === cltrId && vig(dt, i, f));
    const tipoEnte = tp => ({ 1: 'UNIAO', 2: 'ESTADO', 3: 'ESTADO', 4: 'MUNICIPIO', 5: 'MUNICIPIO', 6: 'MUNICIPIO' })[tp] || null;

    // ---------- CBS / IBS de um tributo (CalculoCbsIbsService) ----------
    function calcularCbsIbs(tributo, item, cl, tt, isCalculado, temReg, dt, tpEnteGov, pRedutor) {
      if (tt.ajuste) throw new ErroCalculo(`A classificação ${cl.cd} tem ajuste, que o motor oficial ainda não implementa.`, 'NAO_IMPLEMENTADO');
      if (tt.mono) throw new ErroCalculo(`A classificação ${cl.cd} é monofásica (combustíveis), ainda não liberada no motor oficial.`, 'NAO_IMPLEMENTADO');
      const sit = situacao(item.cst, T.CBS, dt);
      let pRed = null;
      if (tt.pRed) { const r = reducao(cl.id, tributo, dt); pRed = r == null ? null : pf(r); }
      const tipoAliq = cl.cd === '510001' ? 'Padrão' : cl.tipoAliquota;
      const nominal = item.aliquotasNominais ? dec({ 2: item.aliquotasNominais.cbs, 3: item.aliquotasNominais.ibsEstadual, 4: item.aliquotasNominais.ibsMunicipal }[tributo]) : null;
      let aliq = null, informada = false, porCem = false;
      switch (tipoAliq) {
        case 'Padrão': aliq = nominal != null ? pf(nominal) : pf(aliquotaPadrao(tributo, dt)); informada = nominal != null; porCem = true; break;
        case 'Uniforme nacional (referência)': aliq = nominal != null ? pf(nominal) : pf(aliquotaReferencia(tributo, dt)); informada = nominal != null; porCem = true; break;
        case 'Uniforme setorial': {
          if (nominal != null) { aliq = pf(nominal); informada = true; }
          else { let v = adValoremServico(item.nbs, tributo, cl.id, dt); if (v == null) v = adValoremPorClasse(tributo, cl.id, dt); if (v == null) throw new ErroCalculo(`Alíquota uniforme setorial não encontrada em ${dt}.`); aliq = pf(v); }
          porCem = true; break;
        }
        case 'Fixa': {
          if (nominal != null) { aliq = pf(nominal); informada = true; }
          else { const v = adValoremPorClasse(tributo, cl.id, dt); if (v == null) throw new ErroCalculo(`Alíquota fixa não encontrada em ${dt}.`); aliq = pf(v); }
          porCem = true; break;
        }
        case 'Sem alíquota': if (nominal != null) { aliq = pf(nominal); informada = true; porCem = true; } else aliq = Z; break;
        default: throw new ErroCalculo(`Tipo de alíquota desconhecido: ${tipoAliq}`);
      }
      const base = { aliquota: aliq, quantidade: dec(item.quantidade), percentualReducao: pRed, aliquotaPadraoOuReferencia: null, aliquotaReferencia: null,
        aliquotaAdValorem: null, aliquotaAdRem: null, ajuste: null, redutor: null, aliquotaAdRemPrincipal: null, aliquotaAdRemSecundaria: null,
        variacaoPontoPercentual: null, pBio: null, percentualDiferimento: null };
      let rAliq = null;
      if (informada && !/\baliquota\b/.test(tt.aliq || '')) rAliq = aliq;
      else if (tt.aliq && tt.aliq.trim()) rAliq = avaliar(tt.aliq, base);
      if (porCem) rAliq = publicar(rAliq);
      let rEfet = null;
      if (tt.efet && tt.efet.trim()) {
        rEfet = avaliar(tt.efet, { ...base, aliquota: rAliq, pRedutorCompraGov: pRedutor });
        if (porCem) rEfet = publicar(rEfet);
      }
      const isInf = item.impostoSeletivo ? (dec(item.impostoSeletivo.impostoInformado) ?? Z) : null;
      const v2 = { ...base, aliquota: rAliq, aliquotaEfetiva: rEfet, impostoSeletivoInformado: isInf, baseCalculoInformada: dec(item.baseCalculo), impostoSeletivoCalculado: isCalculado };
      let rBC = r2(avaliar(tt.bc, v2));
      if (rBC.isNegative()) rBC = Z;
      const v3 = { ...v2, baseCalculo: rBC };
      const exato = avaliar(tt.calc, v3);
      const rCalc = r2(exato);
      let rDev = null, rPDif = null, rVDif = null;
      if (tt.dev && tt.dev.trim()) rDev = r2(avaliar(tt.dev, { ...v3, tributoCalculado: rCalc }));
      if (tt.pDif && tt.pDif.trim() && tt.vDif && tt.vDif.trim()) {
        rPDif = publicar(avaliar(tt.pDif, { ...v3, tributoCalculado: rCalc }));
        rVDif = r2(avaliar(tt.vDif, { ...v3, percentualDiferimento: rPDif, tributoCalculado: exato }));
        rDev = rCalc.minus(rVDif); if (rDev.isNegative()) rDev = Z;
      }
      if (!sit || !sit.gIBSCBS) return null;
      let gTribReg = null;
      if (temReg) {
        let ef = rAliq;
        if (tt.pRed && pRed != null) ef = rAliq.times(UM.minus(pRed));
        if (porCem) ef = publicar(ef);
        gTribReg = { cst: item.tributacaoRegular.cst, cClassTrib: item.tributacaoRegular.cClassTrib, baseCalculo: rBC, aliquotaEfetiva: porCem ? fp(ef) : ef, tributoDevido: r2(rBC.times(ef)) };
      }
      const grupoReducao = (!cl.gRed || (temReg && tpEnteGov == null) || pRed == null || rEfet == null) ? null : { pRedAliq: fp(pRed), pAliqEfet: porCem ? fp(rEfet) : rEfet };
      return {
        tributo, grupoReducao,
        compraGov: tpEnteGov ? { pAliq: fp(rEfet), vTrib: rDev } : null,
        tributacaoRegular: gTribReg,
        grupoDiferimento: rVDif != null && rPDif != null ? { vDif: rVDif, pDif: fp(rPDif) } : null,
        tributoCalculado: temReg ? Z : rCalc, tributoDevido: temReg ? Z : rDev,
        aliquota: temReg ? Z : (porCem && rAliq != null ? fp(rAliq) : rAliq),
        baseCalculo: rBC, aliquotaNominal: rAliq != null ? fp(rAliq) : null, efetiva: rEfet != null ? (porCem ? fp(rEfet) : rEfet) : null,
        percentualReducao: pRed != null ? fp(pRed) : null, tratamento: tt.desc,
      };
    }

    // ---------- Imposto Seletivo (CalculoImpostoSeletivoService) ----------
    function calcularIS(item, tt, aliqIS) {
      const is = item.impostoSeletivo;
      const adVal = aliqIS.adValorem != null ? pf(r4(aliqIS.adValorem)) : null;
      const adRem = aliqIS.adRem != null ? r4(aliqIS.adRem) : null;
      const vars = { quantidade: dec(is.quantidade), aliquota: null, aliquotaEfetiva: null, baseCalculoInformada: dec(is.baseCalculo), impostoSeletivoInformado: dec(is.impostoInformado) ?? Z,
        impostoSeletivoCalculado: Z, percentualReducao: null, aliquotaPadraoOuReferencia: null, aliquotaReferencia: null, aliquotaAdValorem: adVal, aliquotaAdRem: adRem, ajuste: null, redutor: null };
      const bc = r2(avaliar(tt.bc, vars));
      const calc = r2(avaliar(tt.calc, { ...vars, baseCalculo: bc }));
      let dev = null;
      if (tt.dev && tt.dev.trim()) dev = r2(avaliar(tt.dev, { ...vars, baseCalculo: bc, tributoCalculado: calc }));
      return { CSTIS: is.cst, cClassTribIS: is.cClassTrib, vBCIS: bc, pIS: adVal != null ? fp(adVal) : null, adRemIS: adRem, uTrib: is.unidade || null, qTrib: dec(is.quantidade), vIS: dev, tributoCalculado: calc };
    }

    // ---------- item da nota (ProcessamentoItemService + CalculoTributoService) ----------
    function processarItem(op, item0, dt) {
      const item = JSON.parse(JSON.stringify(item0));
      if (item.quantidade == null || item.quantidade === '') item.quantidade = 1;
      if (!item.unidade) item.unidade = 'UN';
      ['ncm', 'nbs'].forEach(k => { if (item[k]) item[k] = String(item[k]).replace(/\D/g, ''); });
      const ano = +dt.slice(0, 4);
      // base de cálculo (legado)
      const is = item.impostoSeletivo;
      if (!is) { if (item.baseCalculo == null || item.baseCalculo === '') throw new ErroCalculo('Informe a base de cálculo do item.', 'BASE'); }
      else {
        if (is.baseCalculo == null || is.baseCalculo === '') throw new ErroCalculo('Informe a base de cálculo do Imposto Seletivo.', 'BASE');
        const bcIS = dec(is.baseCalculo), inf = dec(is.impostoInformado);
        if (item.baseCalculo == null || item.baseCalculo === '') item.baseCalculo = bcIS.plus(inf ?? Z).toString();
        else if (inf != null) { if (!dec(item.baseCalculo).eq(bcIS.plus(inf))) throw new ErroCalculo(`A base de cálculo (${dec(item.baseCalculo)}) deve ser a base do IS (${bcIS}) mais o IS informado (${inf}).`, 'BASE'); }
        else if (dec(item.baseCalculo).lt(bcIS)) throw new ErroCalculo('A base de cálculo de CBS/IBS não pode ser menor que a base do Imposto Seletivo.', 'BASE');
      }
      if (item.ncm && item.nbs) throw new ErroCalculo('Informe NCM ou NBS, não os dois.', 'NCM');
      validarCst(item.cst, T.CBS, dt);
      // alíquotas nominais
      const an = item.aliquotasNominais, informou = an && ['cbs', 'ibsEstadual', 'ibsMunicipal'].some(k => an[k] != null && an[k] !== '');
      if (ano < 2027) { if (informou) throw new ErroCalculo('Até 2026 a calculadora usa as alíquotas oficiais; não informe alíquotas.', 'ALIQUOTA'); item.aliquotasNominais = null; }
      else if (situacao(item.cst, T.CBS, dt)?.gIBSCBS && (!an || ['cbs', 'ibsEstadual', 'ibsMunicipal'].some(k => an[k] == null || an[k] === '')))
        throw new ErroCalculo('A partir de 2027 a Receita ainda não publica alíquotas: informe a CBS, o IBS estadual e o IBS municipal.', 'ALIQUOTA');
      // tratamento
      let cl = classe(item.cClassTrib, T.CBS, dt);
      if ((item.ncm || item.nbs) && cl.cstCd !== item.cst) throw new ErroCalculo(`A classificação ${cl.cd} pertence ao CST ${cl.cstCd}, não ao CST ${item.cst}.`, 'CCLASSTRIB');
      let tt = tratamento(cl.id, dt), ttDeson = null, temReg = false, clDeson = null;
      if (tt.exigeDeson) {
        if (!item.tributacaoRegular || !item.tributacaoRegular.cClassTrib) throw new ErroCalculo(`A classificação ${cl.cd} (${cl.cstCd}) exige o grupo de tributação regular: informe o CST e o cClassTrib da tributação que seria devida.`, 'TRIB_REGULAR');
        clDeson = cl; ttDeson = tt;
        cl = classe(item.tributacaoRegular.cClassTrib, T.CBS, dt);
        if ((item.ncm || item.nbs) && cl.cstCd !== item.tributacaoRegular.cst) throw new ErroCalculo(`Na tributação regular, a classificação ${cl.cd} pertence ao CST ${cl.cstCd}, não ao CST ${item.tributacaoRegular.cst}.`, 'TRIB_REGULAR');
        tt = tratamento(cl.id, dt);
        if (tt.incompSusp) throw new ErroCalculo(`A classificação ${cl.cd} não é compatível com suspensão.`, 'TRIB_REGULAR');
        temReg = true;
      }
      // NCM/NBS existentes e anexos
      let anexo = false;
      if (!item.ncm && !item.nbs) { anexo = validarAnexo('ncm', '', cl, dt) || validarAnexo('nbs', '', cl, dt); }
      if (item.ncm) anexo = validarAnexo('ncm', item.ncm, cl, dt);
      if (item.nbs) anexo = validarAnexo('nbs', item.nbs, cl, dt);
      // Imposto Seletivo
      let clIS = null, aliqIS = null, ttIS = null;
      if (is) {
        validarCst(is.cst, T.IS, dt);
        clIS = classe(is.cClassTrib, T.IS, dt);
        if (clIS.cstCd !== is.cst) throw new ErroCalculo(`A classificação ${clIS.cd} do IS pertence ao CST ${clIS.cstCd}, não ao ${is.cst}.`, 'IS');
      }
      const anIS = an && an.impostoSeletivo, infAdVal = anIS ? dec(anIS.adValorem) : null, infAdRem = anIS ? dec(anIS.adRem) : null;
      if (ano < 2027 && (infAdVal != null || infAdRem != null)) throw new ErroCalculo('Até 2026 não há Imposto Seletivo: não informe alíquotas de IS.', 'IS');
      let adVal = infAdVal, adRem = infAdRem, existeIS = false;
      if (item.ncm && item.ncm.length === 8) {
        const av = adValoremProduto(item.ncm, T.IS, dt), ar = adRemProduto(item.ncm, T.IS, dt);
        existeIS = !!(av || ar);
        if (adVal == null && av) adVal = av.valor;
        if (adRem == null && ar) adRem = ar.valor;
      } else if (item.nbs && item.nbs.length === 9) {
        const sv = DD.adValoremServico.some(([cd, id, i, f]) => prefixo(item.nbs, cd) && vig(dt, i, f) && DD.adValorem[id]?.[0] === T.IS);
        existeIS = sv; if (adVal == null) adVal = adValoremServico(item.nbs, T.IS, null, dt);
      }
      if (adVal != null || adRem != null) aliqIS = { adValorem: adVal, adRem };
      if (!aliqIS && ano >= 2027 && existeIS) {
        if (!is) throw new ErroCalculo(`O ${item.ncm ? 'NCM ' + item.ncm : 'NBS ' + item.nbs} tem Imposto Seletivo: preencha o grupo do IS.`, 'IS');
        throw new ErroCalculo(`O ${item.ncm ? 'NCM ' + item.ncm : 'NBS ' + item.nbs} tem Imposto Seletivo, mas a alíquota ainda não foi definida em lei: informe a alíquota do IS para simular.`, 'IS');
      }
      if (aliqIS) {
        if (!is) throw new ErroCalculo(`O ${item.ncm ? 'NCM ' + item.ncm : 'NBS ' + item.nbs} tem Imposto Seletivo: preencha o grupo do IS.`, 'IS');
        if (aliqIS.adRem != null) {
          if (is.quantidade == null || is.quantidade === '' || !(dec(is.quantidade).gt(0))) throw new ErroCalculo('Informe a quantidade do Imposto Seletivo (alíquota ad rem).', 'IS');
          if (!is.unidade) throw new ErroCalculo('Informe a unidade do Imposto Seletivo (alíquota ad rem).', 'IS');
        }
        ttIS = tratamento(clIS.id, dt);
      }
      if (dec(item.quantidade).lte(0)) throw new ErroCalculo('A quantidade do item deve ser maior do que zero.', 'QTD');
      const pRedutor = redutorCompraGov(op.tpEnteGov, dt);
      const tpEnteGov = op.tpEnteGov || null;

      // cálculo
      const vIS = ttIS ? calcularIS(item, ttIS, aliqIS) : null;
      const isCalc = vIS ? vIS.vIS ?? Z : Z;
      const ttCalc = tt; // tratamento usado nas contas (o regular, quando há desoneração)
      const ttOrig = temReg ? ttDeson : tt;
      const cbs = calcularCbsIbs(T.CBS, item, cl, temReg ? ttCalc : tt, isCalc, temReg, dt, tpEnteGov, pRedutor);
      const ibsUF = calcularCbsIbs(T.IBSUF, item, cl, temReg ? ttCalc : tt, isCalc, temReg, dt, tpEnteGov, pRedutor);
      const ibsMun = calcularCbsIbs(T.IBSMUN, item, cl, temReg ? ttCalc : tt, isCalc, temReg, dt, tpEnteGov, pRedutor);
      // memória de cálculo (texto oficial da classificação)
      const clMem = temReg ? clDeson : cl;
      const memoria = [cbs, ibsUF, ibsMun].map((o, k) => memoriaCbsIbs(clMem, ttOrig, o, dec(item.baseCalculo), item.quantidade, item.unidade, dt));
      // grupo IBSCBS (getGIBSCBS)
      let g = null;
      if (cbs || ibsUF || ibsMun) {
        const vBC = (ibsMun || ibsUF || cbs).baseCalculo;
        let compra = null;
        if (cbs?.compraGov && ibsUF?.compraGov && ibsMun?.compraGov) compra = { pAliqCBS: cbs.compraGov.pAliq, vTribCBS: cbs.compraGov.vTrib, pAliqIBSUF: ibsUF.compraGov.pAliq, vTribIBSUF: ibsUF.compraGov.vTrib, pAliqIBSMun: ibsMun.compraGov.pAliq, vTribIBSMun: ibsMun.compraGov.vTrib };
        if (compra) {
          const ef = valoresEfetivosCompraGov(compra, tpEnteGov, transfCBS(dt), dt, vBC);
          [[cbs, ef.pAliqCBS, ef.vTribCBS], [ibsUF, ef.pAliqIBSUF, ef.vTribIBSUF], [ibsMun, ef.pAliqIBSMun, ef.vTribIBSMun]].forEach(([t, p, v]) => impactoCompraGov(t, p, v, vBC));
        }
        const gReg = cbs?.tributacaoRegular ? { CSTReg: cbs.tributacaoRegular.cst, cClassTribReg: cbs.tributacaoRegular.cClassTrib,
          pAliqEfetRegIBSUF: ibsUF?.tributacaoRegular?.aliquotaEfetiva, vTribRegIBSUF: ibsUF?.tributacaoRegular?.tributoDevido,
          pAliqEfetRegIBSMun: ibsMun?.tributacaoRegular?.aliquotaEfetiva, vTribRegIBSMun: ibsMun?.tributacaoRegular?.tributoDevido,
          pAliqEfetRegCBS: cbs.tributacaoRegular.aliquotaEfetiva, vTribRegCBS: cbs.tributacaoRegular.tributoDevido } : null;
        if (gReg && compra) Object.keys(compra).forEach(k => compra[k] = Z);
        const grupo = t => t ? { gDif: t.grupoDiferimento, gRed: t.grupoReducao } : null;
        g = { vBC,
          gIBSUF: ibsUF ? { pIBSUF: ibsUF.aliquota, ...grupo(ibsUF), vIBSUF: ibsUF.tributoDevido } : null,
          gIBSMun: ibsMun ? { pIBSMun: ibsMun.aliquota, ...grupo(ibsMun), vIBSMun: ibsMun.tributoDevido } : null,
          vIBS: (ibsUF ? ibsUF.tributoDevido : Z).plus(ibsMun ? ibsMun.tributoDevido : Z),
          gCBS: cbs ? { pCBS: cbs.aliquota, ...grupo(cbs), vCBS: cbs.tributoDevido } : null,
          gTribRegular: gReg, gTribCompraGov: compra };
      }
      return {
        IBSCBS: { CST: item0.cst, cClassTrib: item0.cClassTrib, gIBSCBS: g, memoriaCalculo: { cbs: memoria[0], ibsEstadual: memoria[1], ibsMunicipal: memoria[2] } },
        IS: vIS, detalhes: { cbs, ibsUF, ibsMun, classe: clMem.cd, tratamento: ttOrig.desc, anexo, tributacaoRegular: temReg ? cl.cd : null },
      };
    }
    function valoresEfetivosCompraGov(c, tp, pTransf, dt, vBC) {
      if (dt < '2027-01-01') return c;
      const soma = c.pAliqCBS.plus(c.pAliqIBSUF).plus(c.pAliqIBSMun), ent = tipoEnte(tp);
      const com = (a, b, m) => ({ pAliqCBS: a, vTribCBS: r2(vBC.times(pf(a))), pAliqIBSUF: b, vTribIBSUF: r2(vBC.times(pf(b))), pAliqIBSMun: m, vTribIBSMun: r2(vBC.times(pf(m))) });
      if (ent === 'UNIAO') return com(soma, Z, Z);
      const cbsF = r4(c.pAliqCBS.minus(c.pAliqCBS.times(pf(pTransf)))), rec = soma.minus(cbsF);
      if (ent === 'ESTADO') return com(cbsF, rec, Z);
      if (ent === 'MUNICIPIO') return com(cbsF, Z, rec);
      return com(cbsF, Z, Z);
    }
    function impactoCompraGov(t, aliqEf, valor, vBC) {
      if (!t) return;
      if (!t.grupoReducao) t.grupoReducao = { pRedAliq: Z };
      if (t.tributacaoRegular) { t.grupoReducao.pRedAliq = Z; t.grupoReducao.pAliqEfet = Z; t.tributoDevido = Z; t.tributacaoRegular.aliquotaEfetiva = aliqEf; t.tributacaoRegular.tributoDevido = valor; return; }
      t.grupoReducao.pAliqEfet = aliqEf;
      if (!t.grupoDiferimento) { t.tributoDevido = valor; return; }
      const bruto = r2(vBC.times(pf(aliqEf))), vDif = r2(vBC.times(pf(aliqEf)).times(pf(t.grupoDiferimento.pDif)));
      t.grupoDiferimento.vDif = vDif; const dv = bruto.minus(vDif); t.tributoDevido = dv.isNegative() ? Z : dv;
    }
    const moeda = v => (v == null ? Z : v).toDecimalPlaces(2, Dec.ROUND_HALF_EVEN).toNumber().toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = v => (v == null ? Z : v).toDecimalPlaces(4, Dec.ROUND_HALF_EVEN).toNumber().toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    function memoriaCbsIbs(cl, tt, t, baseInf, qtd, un, dt) {
      const o = t || { baseCalculo: baseInf };
      const f = fundamentacao(cl.id, dt);
      const vals = { norma: f ? f[1] : '', tratamento: tt.desc || '', base_calculo: moeda(o.baseCalculo), aliquota_ad_valorem: pct(o.aliquota), aliquota_ad_rem: pct(null), quantidade: String(qtd ?? 0), unidade: un || '',
        percentual_reducao: pct(o.grupoReducao?.pRedAliq), percentual_diferimento: pct(o.grupoDiferimento?.pDif), valor_diferimento: moeda(o.grupoDiferimento?.vDif), aliquota_desoneracao: pct(null), montante_desoneracao: moeda(null) };
      const tx = cl.memoria;
      return !tx || !tx.trim() ? 'Texto de memória de cálculo não encontrado' : tx.replace(/\[(\w+)\]/g, (m, k) => vals[k] ?? '');
    }

    // ---------- nota inteira ----------
    function calcularNota(op) {
      const dt = (op.data || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) throw new ErroCalculo('Informe a data do fato gerador.');
      if (dt < '2026-01-01') throw new ErroCalculo('A calculadora vale para fatos geradores a partir de 01/01/2026.');
      if (!op.uf || !DD.ufs[op.uf]) throw new ErroCalculo('Escolha o estado.');
      if (!op.municipio) throw new ErroCalculo('Escolha o município.');
      const itens = (op.itens || []).map((it, k) => {
        try { return { numero: it.numero ?? k + 1, ok: true, ...processarItem(op, it, dt) }; }
        catch (e) { if (!(e instanceof ErroCalculo)) throw e; return { numero: it.numero ?? k + 1, ok: false, erro: e.message, codigo: e.codigo }; }
      });
      const ok = itens.filter(i => i.ok), s = f => ok.reduce((a, i) => a.plus(f(i) ?? Z), Z);
      const total = { vBCIBSCBS: s(i => i.IBSCBS.gIBSCBS?.vBC), vCBS: s(i => i.IBSCBS.gIBSCBS?.gCBS?.vCBS), vIBSUF: s(i => i.IBSCBS.gIBSCBS?.gIBSUF?.vIBSUF), vIBSMun: s(i => i.IBSCBS.gIBSCBS?.gIBSMun?.vIBSMun), vIS: s(i => i.IS?.vIS), vBCIS: s(i => i.IS?.vBCIS) };
      total.vIBS = total.vIBSUF.plus(total.vIBSMun); total.vTotal = total.vCBS.plus(total.vIBS);
      return { data: dt, simulacao: dt >= '2027-01-01', itens, total };
    }

    // ---------- pedágio (PedagioService) ----------
    function calcularPedagio(op) {
      const dt = (op.data || '').slice(0, 10);
      if (!op.trechos || !op.trechos.length) throw new ErroCalculo('Informe ao menos um trecho.');
      const nums = new Set(); for (const t of op.trechos) { if (nums.has(+t.numero)) throw new ErroCalculo(`Número de trecho duplicado: ${t.numero}`); nums.add(+t.numero); }
      validarCst(op.cst, T.CBS, dt); const cl = classe(op.cClassTrib, T.CBS, dt);
      const trechos = [...op.trechos].sort((a, b) => a.numero - b.numero);
      const ext = trechos.reduce((a, t) => a.plus(dec(t.extensao) ?? Z), Z);
      if (ext.isZero()) throw new ErroCalculo('A extensão total dos trechos não pode ser zero.');
      const base = dec(op.baseCalculo);
      if (base == null || base.isNegative()) throw new ErroCalculo('Informe a base de cálculo do pedágio.');
      const sim = dt >= '2027-01-01';
      const aliq = trib => { if (sim) { const v = dec(op.aliquotas?.[{ 2: 'cbs', 3: 'ibsEstadual', 4: 'ibsMunicipal' }[trib]]); if (v == null) throw new ErroCalculo('A partir de 2027, informe as alíquotas de CBS, IBS estadual e IBS municipal.'); return pf(v); } return pf(aliquotaPadrao(trib, dt)); };
      const ratear = trib => {
        const a = aliq(trib);
        const exatas = trechos.map(t => div(base.times(a).times(dec(t.extensao)), ext));
        const parcelas = rateio(exatas);
        return trechos.map((t, i) => ({ aliquota: fp(a), aliquotaEfetiva: r4(fp(div(a.times(dec(t.extensao)), ext))), tributoCalculado: parcelas[i] }));
      };
      const cbs = ratear(T.CBS), uf = ratear(T.IBSUF), mun = ratear(T.IBSMUN);
      const out = trechos.map((t, i) => ({ numero: t.numero, uf: t.uf, municipio: t.municipio, extensao: dec(t.extensao), cbs: cbs[i], ibsEstadual: uf[i], ibsMunicipal: mun[i] }));
      const tot = k => out.reduce((a, t) => a.plus(t[k].tributoCalculado), Z);
      return { data: dt, simulacao: sim, classe: cl.cd, extensaoTotal: ext, baseCalculo: base, trechos: out, total: { cbs: tot('cbs'), ibsEstadual: tot('ibsEstadual'), ibsMunicipal: tot('ibsMunicipal') } };
    }
    function rateio(exatas) {
      const total = r2(exatas.reduce((a, b) => a.plus(b), Z));
      const parc = exatas.map(e => e.toDecimalPlaces(2, Dec.ROUND_DOWN)), restos = exatas.map((e, i) => e.minus(parc[i]));
      const ordem = exatas.map((_, i) => i).sort((a, b) => restos[b].cmp(restos[a]) || a - b);
      const falt = total.minus(parc.reduce((a, b) => a.plus(b), Z)).times(100).toNumber();
      for (let k = 0; k < Math.round(falt); k++) { const p = ordem[k % ordem.length]; parc[p] = parc[p].plus('0.01'); }
      return parc;
    }

    // ---------- Simples Nacional (SimplesNacionalCalculoService) ----------
    function calcularSimples(op) {
      const dt = (op.data || '').slice(0, 10);
      if (dt < '2027-01-01') throw new ErroCalculo('O cálculo de CBS e IBS no Simples Nacional começa em 01/01/2027.');
      const SN = DD.sn, nfse = String(op.tpDoc) === '91', vocab = nfse ? 'NFSE' : 'CRT';
      const regime = SN.regimes.find(r => r.RASN_CD === op.regime && vig(dt, r.RASN_INICIO_VIGENCIA, r.RASN_FIM_VIGENCIA));
      if (!regime) throw new ErroCalculo('Escolha o regime de apuração.');
      const casas = nfse ? 2 : null, admiteIS = !nfse;
      let fator = null;
      if (op.tpEnteGov && +op.tpEnteGov !== 1) { const f = SN.transicaoCompraGov.find(r => vig(dt, r.TACG_INICIO_VIGENCIA, r.TACG_FIM_VIGENCIA)); fator = f ? dec(f.TACG_FATOR) : Z; }
      const itens = (op.itens || []).map((it, k) => {
        try {
          const cl = DD.classes.find(x => x.cd === it.cClassTrib && vig(dt, x.ini, x.fim) && (cstPorId[x.cst]?.tributos || []).includes(T.CBS));
          if (!cl) throw new ErroCalculo(`Classificação tributária ${it.cClassTrib || '(vazia)'} não encontrada em ${dt}.`);
          const linhas = SN.tiposReceita.filter(t => t.TRBS_CD === cl.tpRBSN && vig(dt, t.TRBS_INICIO_VIGENCIA, t.TRBS_FIM_VIGENCIA));
          const tr = linhas.find(t => t.TRBS_VOCABULARIO_REGIME === vocab) || linhas.find(t => t.TRBS_VOCABULARIO_REGIME == null);
          if (!tr) throw new ErroCalculo(`Sem parametrização do tipo de receita (tpRBSN ${cl.tpRBSN}) em ${dt}.`);
          const base = dec(it.baseCalculo); if (base == null || base.isNegative()) throw new ErroCalculo('Informe a base de cálculo do item.');
          const vIS = admiteIS ? (dec(it.valorImpostoSeletivo) ?? Z) : null;
          const vRB = tr.TRBS_IN_COMPOE_RECEITA ? r2(tr.TRBS_IN_IS_COMPOE_RECEITA && vIS ? base.plus(vIS) : base) : Z;
          let motivo = null;
          const at = SN.atividades.find(a => a.ATSN_CATIVSN === it.cAtivSN && vig(dt, a.ATSN_INICIO_VIGENCIA, a.ATSN_FIM_VIGENCIA));
          if (!regime.RASN_IN_CALCULA_TRIBUTOS) motivo = 'O regime escolhido (regime regular do IBS/CBS) só informa a receita bruta, sem cálculo.';
          else if (tr.TRBS_IN_EXIGE_ALIQUOTA && !at) motivo = 'Atividade do Simples (cAtivSN) ausente ou inválida: o item não é calculado.';
          const exige = tr.TRBS_IN_EXIGE_ALIQUOTA && !motivo;
          let pI = dec(it.pIBSSN), pC = dec(it.pCBSSN);
          if (exige && pC == null) throw new ErroCalculo('Informe a alíquota efetiva da CBS no Simples (pCBSSN).');
          if (exige && regime.RASN_IN_GERA_IBS && pI == null) throw new ErroCalculo('Informe a alíquota efetiva do IBS no Simples (pIBSSN).');
          if (motivo) return { numero: it.numero ?? k + 1, ok: true, calculado: false, motivo, vRBSNitem: vRB, tpRBSN: tr.TRBS_CD, tpRBSNDescricao: tr.TRBS_DESCRICAO };
          // compra governamental: deslocamento CBS -> IBS (arts. 372 e 473)
          if (op.tpEnteGov && (pI != null || pC != null)) {
            const i0 = pI ?? Z, c0 = pC ?? Z;
            if (+op.tpEnteGov === 1) { pI = Z; pC = c0.plus(i0); } else { pI = i0.plus(fator.times(c0)); pC = UM.minus(fator).times(c0); }
          }
          if (casas != null) { pI = pI == null ? null : pI.toDecimalPlaces(casas, Dec.ROUND_HALF_EVEN); pC = pC == null ? null : pC.toDecimalPlaces(casas, Dec.ROUND_HALF_EVEN); }
          const fr = dec(tr.TRBS_FATOR_RECEITA), pend = !!tr.TRBS_IN_PENDENTE_SUSPENSO;
          const vBC = r2(vRB.times(fr));
          const val = p => (p == null || fr.isZero()) ? Z : vRB.times(fr).times(pf(p));
          const rep = v => { const d = pend ? regime.RASN_DESTINO_PENDENTE_SUSPENSO : regime.RASN_DESTINO_DEVIDO; return d === 'DEVIDO' ? { devido: v, pend: Z } : d === 'PENDENTE_SUSPENSO' ? { devido: Z, pend: v } : { devido: Z, pend: Z }; };
          const geraIbs = !!regime.RASN_IN_GERA_IBS;
          const ibs = geraIbs ? rep(r2(val(pI))) : null, cbs = rep(r2(val(pC)));
          const total = (ibs ? ibs.devido : Z).plus(cbs.devido).plus(vIS ?? Z);
          return { numero: it.numero ?? k + 1, ok: true, calculado: true, vRBSNitem: vRB, tpRBSN: tr.TRBS_CD, tpRBSNDescricao: tr.TRBS_DESCRICAO, vBC,
            pIBSSN: geraIbs ? pI : null, vIBSSN: ibs?.devido ?? null, vIBSPendSusp: ibs?.pend ?? null, pCBSSN: pC, vCBSSN: cbs.devido, vCBSPendSusp: cbs.pend, vIS, totalItem: total,
            atividade: at ? `${at.ATSN_CATIVSN} - ${at.ATSN_DESCRICAO}` : null };
        } catch (e) { if (!(e instanceof ErroCalculo)) throw e; return { numero: it.numero ?? k + 1, ok: false, erro: e.message }; }
      });
      const ok = itens.filter(i => i.ok && i.calculado), s = k => ok.reduce((a, i) => a.plus(i[k] ?? Z), Z);
      return { data: dt, regime: regime.RASN_DESCRICAO, itens, total: { vCBSSN: s('vCBSSN'), vIBSSN: s('vIBSSN'), vCBSPendSusp: s('vCBSPendSusp'), vIBSPendSusp: s('vIBSPendSusp'), vIS: s('vIS'), totalItem: s('totalItem') } };
    }

    // ---------- listas para a tela ----------
    function classesDisponiveis(tributo, dt) {
      return DD.classes.filter(c => vig(dt, c.ini, c.fim) && (cstPorId[c.cst]?.tributos || []).includes(tributo))
        .map(c => ({ cd: c.cd, desc: c.desc, cst: cstPorId[c.cst].cd, cstDesc: cstPorId[c.cst].desc, tipoAliquota: c.tipoAliquota, nomenclatura: c.nomenclatura, exigeReg: (() => { try { return tratamento(c.id, dt).exigeDeson; } catch (e) { return false; } })() }));
    }
    const cstsDisponiveis = (tributo, dt) => DD.cst.filter(s => vig(dt, s.ini, s.fim) && s.tributos.includes(tributo)).map(s => ({ cd: s.cd, desc: s.desc }));
    function exigeIS(ncm, nbs, dt) {
      if (ncm && ncm.length === 8) return !!(adValoremProduto(ncm, T.IS, dt) || adRemProduto(ncm, T.IS, dt));
      if (nbs && nbs.length === 9) return DD.adValoremServico.some(([cd, id, i, f]) => prefixo(nbs, cd) && vig(dt, i, f) && DD.adValorem[id]?.[0] === T.IS);
      return false;
    }
    function classesParaCodigo(tipo, cod, dt) {
      return classesDisponiveis(T.CBS, dt).filter(c => { const cl = DD.classes.find(x => x.cd === c.cd && vig(dt, x.ini, x.fim)); try { return validarAnexo(tipo, cod, cl, dt); } catch (e) { return false; } }).map(c => c.cd);
    }
    return { calcularNota, calcularPedagio, calcularSimples, classesDisponiveis, cstsDisponiveis, exigeIS, classesParaCodigo, ErroCalculo,
      versao: DD.versaoBase, atividadesSimples: dt => DD.sn.atividades.filter(a => vig(dt, a.ATSN_INICIO_VIGENCIA, a.ATSN_FIM_VIGENCIA)),
      regimesSimples: dt => DD.sn.regimes.filter(r => vig(dt, r.RASN_INICIO_VIGENCIA, r.RASN_FIM_VIGENCIA)),
      referencia: dt => [2, 3, 4].map(t => { const r = DD.aliqRef.find(([x, , i, f]) => x === t && vig(dt, i, f)); return r ? r[1] : null; }) };
  }
  const api = { Motor, Decimal: D };
  if (typeof module !== 'undefined') module.exports = api; else raiz.RTC = api;
})(typeof window !== 'undefined' ? window : this);
