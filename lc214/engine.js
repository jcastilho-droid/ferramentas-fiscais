/* Motor de busca da LC 214/2025: porte em JavaScript do scripts/busca.py da skill lc214-ibs-cbs. */
(function (root) {
  const STOP = new Set(("a o e de da do das dos em no na nos nas para por com sem que se ao aos as os um uma uns umas " +
    "ou nao sao ser como pelo pela pelos pelas sobre entre ate este esta esse essa isso deste desta " +
    "neste nesta qual quais quando onde ha seu sua seus suas lei complementar art artigo inciso " +
    "paragrafo caput alinea").split(/\s+/));
  const ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100 };

  const fold = s => s.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
  function tokens(s) {
    const out = [];
    for (const t of fold(s).match(/[a-z0-9]+/g) || []) {
      if (STOP.has(t) || t.length < 2) continue;
      out.push(!/^\d+$/.test(t) && t.length > 6 ? t.slice(0, 6) : t);
    }
    return out;
  }
  const paras = text => text.split("\n\n").filter(p => p.trim()).map(p => p.trim());
  function romanToInt(r) {
    r = r.toUpperCase(); let t = 0;
    for (let i = 0; i < r.length; i++) {
      const v = ROMAN[r[i]]; if (!v) return NaN;
      t += i + 1 < r.length && ROMAN[r[i + 1]] > v ? -v : v;
    }
    return t;
  }

  let docs = [], arts = new Map(), annexes = new Map(), avg = 1, df = new Map();

  function init(data) {
    docs = []; arts = new Map(); annexes = new Map();
    for (const [id, text] of data.a) {
      arts.set(id, text);
      const ps = paras(text);
      docs.push({ kind: "art", id, title: ps[0].replace(/^#\s*/, ""), paras: ps.slice(1), text });
    }
    for (const [n, text] of data.x) {
      annexes.set(n, text);
      const parts = paras(text);
      const head = parts.filter(p => !p.startsWith("|"));
      const rows = parts.filter(p => p.startsWith("|")).flatMap(p => p.split("\n")).filter(l => !l.startsWith("|---"));
      const title = head[0].replace(/^#\s*/, "");
      const headerTxt = head.slice(1, 3).join(" ");
      for (let i = 0; i < Math.max(rows.length, 1); i += 25) {
        const chunk = rows.slice(i, i + 25);
        const ps = i === 0 ? head.slice(1).concat(chunk) : ["(continuação) " + headerTxt].concat(chunk);
        docs.push({ kind: "anexo", n, title, paras: ps, text: head.concat(chunk).join("\n") });
      }
    }
    df = new Map(); let total = 0;
    for (const d of docs) {
      const t = tokens(d.text); d.len = t.length; total += t.length; d.folded = fold(d.text);
      d.tf = new Map(); for (const x of t) d.tf.set(x, (d.tf.get(x) || 0) + 1);
      for (const x of d.tf.keys()) df.set(x, (df.get(x) || 0) + 1);
    }
    avg = total / docs.length;
  }

  function bestParas(d, query, k = 3, limit = 900) {
    const q = new Set(tokens(query)); const ranked = []; let ctx = "";
    d.paras.forEach((p, i) => {
      if (p.startsWith("Localização:")) return;
      const m = p.match(/^(§\s*\d+\s*[º°]?(?:-[A-Z]+)?|Parágrafo único)/);
      if (p.startsWith("Art.")) ctx = ""; else if (m) ctx = m[1];
      let hit = 0; for (const t of new Set(tokens(p))) if (q.has(t)) hit++;
      if (hit) {
        if (ctx && !m && /^([IVXLC]+(?:-[A-Z]+)?\s*[-–]|[a-z]\)|\d+\.)/.test(p)) p = `[${ctx}] ${p}`;
        ranked.push([hit, i, p]);
      }
    });
    ranked.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    const out = ranked.slice(0, k).sort((a, b) => a[1] - b[1]).map(([, , p]) => p.length <= limit ? p : p.slice(0, limit) + " […]");
    const first = d.paras.find(p => !p.startsWith("Localização:")) || "";
    if (first && !out.includes(first) && first.startsWith("Art.")) out.unshift(first.length <= limit ? first : first.slice(0, limit) + " […]");
    return out;
  }

  function search(query, top = 5, k1 = 1.2, b = 0.75) {
    const q = [...new Set(tokens(query))]; if (!q.length) return [];
    const n = docs.length, phrase = fold(query).trim(), scored = [];
    for (const d of docs) {
      let s = 0;
      for (const term of q) {
        const tf = d.tf.get(term); if (!tf) continue;
        const f = df.get(term), idf = Math.log(1 + (n - f + 0.5) / (f + 0.5));
        s += idf * tf * (k1 + 1) / (tf + k1 * (1 - b + b * d.len / avg));
      }
      if (s && phrase.length > 4 && d.folded.includes(phrase)) s *= 1.5;
      if (s) scored.push([s, d]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const seen = new Set(), out = [];
    for (const [s, d] of scored) {
      const key = d.kind === "art" ? "a" + d.id : "x" + d.n + d.paras[0];
      if (seen.has(key)) continue; seen.add(key);
      out.push({ kind: d.kind, id: d.id, n: d.n, title: d.title, score: s,
        loc: (d.paras.find(p => p.startsWith("Localização:")) || "").replace(/^Localização:\s*/, ""),
        paras: bestParas(d, query) });
      if (out.length >= top) break;
    }
    return out;
  }

  function normArticle(s) {
    const m = String(s).match(/^\s*(?:art\.?\s*)?(\d+)\s*[º°o]?\s*(?:-?\s*([a-z]{1,2}))?\s*$/i);
    if (!m) return null;
    return String(parseInt(m[1], 10)).padStart(4, "0") + (m[2] ? "-" + m[2].toUpperCase() : "");
  }
  function article(s) {
    const id = normArticle(s);
    if (!id) return { error: `Número de artigo inválido: ${s}. Exemplos: 5, 7-A, 323-B` };
    if (!arts.has(id)) {
      const base = id.split("-")[0];
      const near = [...arts.keys()].filter(k => k.split("-")[0] === base).sort();
      return { error: "Artigo não encontrado." + (near.length ? " Variantes existentes: " + near.map(label).join(", ") : "") };
    }
    return { id, text: arts.get(id) };
  }
  function label(id) {
    const [num, suf] = id.split("-"); const n = parseInt(num, 10);
    return "Art. " + n + (n < 10 ? "º" : "") + (suf ? "-" + suf : "");
  }
  function annex(s) {
    const r = String(s).toUpperCase().replace("ANEXO", "").trim();
    const n = /^\d+$/.test(r) ? parseInt(r, 10) : romanToInt(r);
    if (!annexes.has(n)) return { error: "Anexo não encontrado. A LC 214 tem os Anexos I a XXIII (o XIV foi revogado)." };
    return { n, text: annexes.get(n) };
  }
  function ncm(s) {
    const q = String(s).replace(/\D/g, "");
    if (q.length < 2) return { error: "Informe ao menos 2 dígitos do código NCM." };
    const out = [];
    for (const [n, text] of [...annexes.entries()].sort((a, b) => a[0] - b[0])) {
      const parts = paras(text);
      const title = parts.slice(0, 3).filter(p => !p.startsWith("|")).join(" | ").replace(/^#\s*/, "");
      const cited = parts.find(p => p.startsWith("Citado em:")) || "";
      const rows = text.split("\n").filter(l => l.startsWith("|") && !l.startsWith("|---"));
      const found = [];
      const cap = new RegExp(`Cap[íi]tulo\\s+0?${parseInt(q.slice(0, 2), 10)}\\b`);
      for (const row of rows) {
        let hit = false;
        for (const c of row.match(/\d{2}(?:\.?\d{2}){0,3}(?:\.\d{1,2})?|\d{4,8}/g) || []) {
          const d = c.replace(/\D/g, "");
          if (d.length >= 4 && (q.startsWith(d) || d.startsWith(q))) { hit = true; break; }
        }
        if (hit || cap.test(row)) found.push(row);
      }
      if (found.length) out.push({ n, title, cited, rows: found });
    }
    return { q, hits: out };
  }

  const api = { init, search, article, annex, ncm, label, normArticle, fold };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LC = api;
})(typeof window !== "undefined" ? window : globalThis);
