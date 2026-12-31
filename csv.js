(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ExpenseCSV = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function detectDelimiter(text) {
    const line = text.split(/\r?\n/, 1)[0] || '';
    const candidates = [';', ',', '\t'];
    let best = ',';
    let bestCount = -1;
    candidates.forEach((d) => {
      const count = line.split(d).length - 1;
      if (count > bestCount) {
        best = d;
        bestCount = count;
      }
    });
    return bestCount > 0 ? best : ',';
  }

  function parseCSV(text) {
    const delimiter = detectDelimiter(text);
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
    if (field !== '' || row.length > 0) {
      row.push(field);
      if (row.length > 1 || row[0] !== '') rows.push(row);
    }
    return rows;
  }

  function normalizeHeader(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function rowsToObjects(rows) {
    if (rows.length < 2) return [];
    const headers = rows[0].map(normalizeHeader);
    return rows.slice(1).map((cells) => {
      const obj = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = cells[i] == null ? '' : String(cells[i]).trim();
      });
      return obj;
    });
  }

  const ALIASES = {
    date: ['date', 'jour', 'day'],
    label: ['label', 'description', 'libelle', 'nom', 'title', 'memo', 'note', 'commentaire', 'payee'],
    amount: ['amount', 'montant', 'total', 'value', 'price', 'prix', 'debit', 'somme'],
    categories: ['categories', 'category', 'categorie', 'cat', 'type', 'tags']
  };

  function pick(obj, aliases) {
    for (const alias of aliases) {
      if (obj[alias] != null && String(obj[alias]).trim() !== '') return obj[alias];
    }
    return '';
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function parseDate(value) {
    if (value == null) return null;
    const s = String(value).trim();
    if (!s) return null;
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3]);
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (m) return m[3] + '-' + pad2(m[2]) + '-' + pad2(m[1]);
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    return null;
  }

  function parseAmount(value) {
    if (typeof value === 'number') return isFinite(value) ? Math.abs(value) : null;
    if (value == null) return null;
    let s = String(value).trim();
    if (!s) return null;
    s = s.replace(/[^0-9,.\-]/g, '');
    if (s.includes(',') && s.includes('.')) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (s.includes(',')) {
      s = s.replace(',', '.');
    }
    const n = parseFloat(s);
    return isFinite(n) ? Math.abs(n) : null;
  }

  function parse(text) {
    const objects = rowsToObjects(parseCSV(text));
    const items = [];
    let skipped = 0;
    objects.forEach((obj) => {
      const date = parseDate(pick(obj, ALIASES.date));
      const amount = parseAmount(pick(obj, ALIASES.amount));
      if (!date || amount == null || amount === 0) {
        skipped++;
        return;
      }
      const categoriesRaw = pick(obj, ALIASES.categories);
      const categories = categoriesRaw
        ? categoriesRaw.split('|').map((s) => s.trim()).filter((s) => s !== '')
        : [];
      items.push({
        date: date,
        label: pick(obj, ALIASES.label),
        amount: amount,
        category: categories.length ? categories[0] : '',
        categories: categories
      });
    });
    return { items: items, skipped: skipped };
  }

  return { parse: parse, parseCSV: parseCSV, parseDate: parseDate, parseAmount: parseAmount };
});
