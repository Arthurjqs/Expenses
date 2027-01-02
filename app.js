(function () {
  'use strict';

  const config = window.APP_CONFIG;
  const supabase = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey);

  const state = {
    user: null,
    accounts: [],
    categories: [],
    trips: [],
    transactions: [],
    tab: 'dashboard',
    month: new Date().toISOString().slice(0, 7),
    tripFilter: 'all',
    editingTransactionId: null,
    editingCategoryId: null,
    editingAccountId: null,
    importItems: [],
    importSkipped: 0
  };

  const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  const MONTH_NAMES = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const PRESET_COLORS = ['#ff4d00', '#436B95', '#2e7d32', '#c62828', '#6a1b9a', '#00838f', '#f9a825', '#ad1457', '#5d4037', '#607d8b', '#1565c0', '#00695c', '#4a148c', '#e65100', '#37474f', '#6d4c41'];

  function $(selector) {
    return document.querySelector(selector);
  }

  function fmt(value) {
    return euros.format(Number(value) || 0);
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function setAuthStatus(message, isError) {
    const el = $('#auth-status');
    el.textContent = message || '';
    el.classList.toggle('error', Boolean(isError));
  }

  function setAppStatus(message, isError) {
    const el = $('#app-status');
    el.textContent = message || '';
    el.classList.toggle('error', Boolean(isError));
  }

  function currentMonth() {
    return new Date().toISOString().slice(0, 7);
  }

  function lastNMonths(n) {
    const result = [];
    const now = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      result.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
    }
    return result;
  }

  function monthShort(month) {
    return MONTH_NAMES[Number(month.split('-')[1]) - 1] || month;
  }

  function formatDate(value) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return value || '—';
    return match[3] + '/' + match[2] + '/' + match[1].slice(-2);
  }

  function shiftMonth(delta) {
    const parts = state.month.split('-').map(Number);
    const date = new Date(parts[0], parts[1] - 1 + delta, 1);
    state.month = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
    render();
  }

  function monthTransactions(month) {
    return state.transactions.filter((t) => t.date && t.date.startsWith(month));
  }

  function totals(list) {
    const acc = { expense: 0, income: 0 };
    list.forEach((t) => {
      if (t.kind === 'revenu') acc.income += Number(t.amount);
      else if (t.kind === 'depense') acc.expense += Number(t.amount);
    });
    return acc;
  }

  function accountBalance(account) {
    let balance = Number(account.initial_balance) || 0;
    state.transactions.forEach((t) => {
      const amount = Number(t.amount);
      if (t.kind === 'revenu' && t.account_id === account.id) balance += amount;
      else if (t.kind === 'depense' && t.account_id === account.id) balance -= amount;
      else if (t.kind === 'transfert') {
        if (t.account_id === account.id) balance -= amount;
        if (t.to_account_id === account.id) balance += amount;
      } else if (t.kind === 'tiers' && t.account_id === account.id) {
        if (t.sens === 'remboursement') balance += amount;
        else balance -= amount;
      }
    });
    return balance;
  }

  function tripTotal(tripId) {
    return state.transactions
      .filter((t) => t.trip_id === tripId && t.kind === 'depense')
      .reduce((sum, t) => sum + Number(t.amount), 0);
  }

  function categoryIdsOf(t) {
    return (t.category_ids || '').split(',').map((s) => s.trim()).filter((s) => s !== '');
  }

  function categoryChip(t) {
    const ids = categoryIdsOf(t);
    if (!ids.length) return '<span class="muted">Sans catégorie</span>';
    const chips = ids.map((id) => {
      const c = state.categories.find((x) => x.id === id);
      if (!c) return '';
      return '<span class="chip"><span class="dot" style="background:' + esc(c.color) + '"></span>' + esc(c.name) + '</span>';
    }).filter((s) => s !== '');
    return chips.length ? chips.join(' ') : '<span class="muted">Sans catégorie</span>';
  }

  function optionsHtml(items, selectedId, placeholder) {
    let html = placeholder != null ? '<option value="">' + esc(placeholder) + '</option>' : '';
    items.forEach((item) => {
      html += '<option value="' + esc(item.id) + '"' + (item.id === selectedId ? ' selected' : '') + '>' + esc(item.name) + '</option>';
    });
    return html;
  }

  function categoryOptionsHtml(selectedId) {
    const build = (list) => list.map((c) =>
      '<option value="' + esc(c.id) + '"' + (c.id === selectedId ? ' selected' : '') + '>' + esc(c.name) + '</option>'
    ).join('');
    const depenses = state.categories.filter((c) => c.kind === 'depense');
    const revenus = state.categories.filter((c) => c.kind === 'revenu');
    let html = '<option value="">Sans catégorie</option>';
    if (depenses.length) html += '<optgroup label="Dépenses">' + build(depenses) + '</optgroup>';
    if (revenus.length) html += '<optgroup label="Revenus">' + build(revenus) + '</optgroup>';
    return html;
  }

  function statCard(label, value, cssClass) {
    return '<div class="stat"><div class="stat-label">' + esc(label) + '</div><div class="stat-value ' + (cssClass || '') + '">' + value + '</div></div>';
  }

  function chartAmount(value) {
    return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Number(value) || 0) + ' €';
  }

  function monthlyChart() {
    const data = lastNMonths(6).map((m) => Object.assign({ month: m }, totals(monthTransactions(m))));
    const max = Math.max(1, ...data.map((d) => Math.max(d.expense, d.income)));
    const W = 640;
    const H = 220;
    const padX = 20;
    const padY = 24;
    const groupW = (W - padX * 2) / data.length;
    const barW = 18;
    let bars = '';
    data.forEach((d, i) => {
      const x = padX + i * groupW + groupW / 2;
      const hExpense = (d.expense / max) * (H - padY * 2);
      const hIncome = (d.income / max) * (H - padY * 2);
      const expenseX = x - barW - 2;
      const incomeX = x + 2;
      const expenseY = H - padY - hExpense;
      const incomeY = H - padY - hIncome;
      bars += '<rect x="' + expenseX + '" y="' + expenseY + '" width="' + barW + '" height="' + hExpense + '" fill="#ff4d00"><title>Dépenses ' + esc(monthShort(d.month)) + ' : ' + esc(fmt(d.expense)) + '</title></rect>';
      bars += '<rect x="' + incomeX + '" y="' + incomeY + '" width="' + barW + '" height="' + hIncome + '" fill="#436B95"><title>Revenus ' + esc(monthShort(d.month)) + ' : ' + esc(fmt(d.income)) + '</title></rect>';
      if (d.expense > 0) {
        bars += '<text x="' + (expenseX + barW / 2) + '" y="' + Math.max(12, expenseY - 6) + '" text-anchor="middle" class="chart-value">' + esc(chartAmount(d.expense)) + '</text>';
      }
      bars += '<text x="' + x + '" y="' + (H - 6) + '" text-anchor="middle" class="chart-label">' + monthShort(d.month) + '</text>';
    });
    return '<div class="legend">' +
      '<span><span class="swatch" style="background:#ff4d00"></span>Dépenses</span>' +
      '<span><span class="swatch" style="background:#436B95"></span>Revenus</span>' +
      '</div><svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Dépenses et revenus des six derniers mois">' + bars + '</svg>';
  }

  function categoryBars(month) {
    const list = monthTransactions(month).filter((t) => t.kind === 'depense');
    const byCategory = new Map();
    list.forEach((t) => {
      const ids = categoryIdsOf(t);
      const targets = ids.length ? ids : ['none'];
      targets.forEach((id) => {
        const c = id === 'none' ? null : state.categories.find((x) => x.id === id);
        const entry = byCategory.get(id) || {
          name: c ? c.name : 'Sans catégorie',
          color: c ? c.color : '#9a9a9a',
          total: 0
        };
        entry.total += Number(t.amount);
        byCategory.set(id, entry);
      });
    });
    const rows = Array.from(byCategory.values()).sort((a, b) => b.total - a.total);
    if (!rows.length) return '<p class="muted">Aucune dépense ce mois-ci.</p>';
    const max = Math.max(1, ...rows.map((r) => r.total));
    return rows.map((r) =>
      '<div class="bar-row">' +
        '<span class="bar-label"><span class="dot" style="background:' + esc(r.color) + '"></span>' + esc(r.name) + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + ((r.total / max) * 100).toFixed(1) + '%;background:' + esc(r.color) + '"></span></span>' +
        '<span class="bar-value">' + fmt(r.total) + '</span>' +
      '</div>'
    ).join('');
  }

  function accountName(accountId) {
    const account = state.accounts.find((a) => a.id === accountId);
    return account ? account.name : '—';
  }

  function csvEscape(value) {
    const text = String(value ?? '');
    return /[";\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function transactionsToCsv(list) {
    const headers = ['id', 'date', 'label', 'amount', 'kind', 'sens', 'account', 'to_account', 'categories', 'trip'];
    const nameOfAccount = (id) => {
      const account = state.accounts.find((item) => item.id === id);
      return account ? account.name : '';
    };
    const rows = list.map((transaction) => {
      const categoryIds = categoryIdsOf(transaction);
      if (!categoryIds.length && transaction.category_id) categoryIds.push(transaction.category_id);
      const categories = categoryIds.map((id) => {
        const category = state.categories.find((item) => item.id === id);
        return category ? category.name : '';
      }).filter(Boolean).join('|');
      const trip = state.trips.find((item) => item.id === transaction.trip_id);
      return [
        transaction.id || '',
        transaction.date || '',
        transaction.label || '',
        Number(transaction.amount || 0).toFixed(2).replace('.', ','),
        transaction.kind || '',
        transaction.sens || '',
        nameOfAccount(transaction.account_id),
        nameOfAccount(transaction.to_account_id),
        categories,
        trip ? trip.name : (transaction.trips ? transaction.trips.name : '')
      ];
    });
    return [headers.join(';'), ...rows.map((row) => row.map(csvEscape).join(';'))].join('\r\n');
  }

  function exportTransactionsCsv() {
    const csv = '\ufeff' + transactionsToCsv(state.transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'eagle-expenses-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function transactionsTable(list) {
    if (!list.length) return '<p class="muted">Aucune opération pour cette période.</p>';
    const rows = list.map((t) => {
      let sign = '';
      let cssClass = 'muted';
      if (t.kind === 'depense') {
        sign = '−';
        cssClass = 'txt-depense';
      } else if (t.kind === 'revenu') {
        sign = '+';
        cssClass = 'txt-revenu';
      } else if (t.kind === 'tiers') {
        sign = t.sens === 'remboursement' ? '+' : '−';
      }
      const catCell = t.kind === 'transfert'
        ? '<span class="muted">Transfert</span>'
        : t.kind === 'tiers'
          ? '<span class="muted">' + (t.sens === 'remboursement' ? 'Remboursement' : 'Avance') + '</span>'
          : categoryChip(t);
      let accountCell = esc(accountName(t.account_id));
      if (t.kind === 'transfert') {
        accountCell += ' → ' + esc(accountName(t.to_account_id));
      }
      const labelText = t.label || (t.kind === 'transfert' ? 'Transfert' : '—');
      return '<tr>' +
        '<td>' + esc(formatDate(t.date)) + '</td>' +
        '<td>' + esc(labelText) + '</td>' +
        '<td>' + catCell + '</td>' +
        '<td>' + accountCell + '</td>' +
        '<td>' + esc(t.trips ? t.trips.name : '—') + '</td>' +
        '<td class="amount-cell ' + cssClass + '">' + sign + fmt(t.amount) + '</td>' +
        '<td>' +
          '<button class="btn btn-small" data-action="edit-transaction" data-id="' + esc(t.id) + '">Modifier</button>' +
          '<button class="btn btn-danger" data-action="delete-transaction" data-id="' + esc(t.id) + '">Suppr.</button>' +
        '</td>' +
      '</tr>';
    }).join('');
    return '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Compte</th><th>Voyage</th><th>Montant</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function categoryCheckboxesHtml(editing) {
    const selected = editing ? categoryIdsOf(editing) : [];
    if (!state.categories.length) return '<p class="muted">Créez d\'abord des catégories dans l\'onglet Catégories.</p>';
    return state.categories.map((c) =>
      '<label class="category-check"><input type="checkbox" name="category_ids" value="' + esc(c.id) + '"' + (selected.indexOf(c.id) !== -1 ? ' checked' : '') + '> <span class="dot" style="background:' + esc(c.color) + '"></span> ' + esc(c.name) + '</label>'
    ).join('');
  }

  function transactionFormHtml(mode) {
    const editing = mode === 'import' ? null : state.transactions.find((t) => t.id === state.editingTransactionId);
    const today = new Date().toISOString().slice(0, 10);
    const defaultDate = state.month === currentMonth() ? today : state.month + '-01';
    const value = (key, fallback) => (editing && editing[key] != null ? editing[key] : fallback);
    const kind = value('kind', 'depense');
    const sens = value('sens', 'avance');
    return '<div class="card"><h3>' + (mode === 'import' ? 'Saisie multiple (sans CSV)' : (editing ? 'Modifier l\'opération' : 'Ajouter une opération')) + '</h3>' +
      '<form id="transaction-form"><div class="form-grid">' +
        '<div><label for="t-kind">Type</label><select id="t-kind" name="kind">' +
          '<option value="depense"' + (kind === 'depense' ? ' selected' : '') + '>Dépense</option>' +
          '<option value="revenu"' + (kind === 'revenu' ? ' selected' : '') + '>Revenu</option>' +
          '<option value="transfert"' + (kind === 'transfert' ? ' selected' : '') + '>Transfert</option>' +
          '<option value="tiers"' + (kind === 'tiers' ? ' selected' : '') + '>Tiers</option>' +
        '</select></div>' +
        '<div><label for="t-amount">Montant (€)</label><input id="t-amount" name="amount" type="number" step="0.01" min="0" required value="' + esc(value('amount', '')) + '"></div>' +
        '<div><label for="t-label">Libellé</label><input id="t-label" name="label" type="text" value="' + esc(value('label', '')) + '"></div>' +
        '<div><label for="t-date">Date</label><input id="t-date" name="date" type="date" required value="' + esc(value('date', defaultDate)) + '"></div>' +
        '<div><label for="t-account">Compte</label><select id="t-account" name="account_id">' + optionsHtml(state.accounts, editing ? editing.account_id : '', 'Aucun compte') + '</select></div>' +
        '<div class="only-transfert"><label for="t-to-account">Compte d\'arrivée</label><select id="t-to-account" name="to_account_id">' + optionsHtml(state.accounts, editing ? editing.to_account_id : '', 'Aucun compte') + '</select></div>' +
        '<div class="only-tiers"><label for="t-sens">Sens</label><select id="t-sens" name="sens">' +
          '<option value="avance"' + (sens === 'avance' ? ' selected' : '') + '>Avance (vous payez)</option>' +
          '<option value="remboursement"' + (sens === 'remboursement' ? ' selected' : '') + '>Remboursement (vous recevez)</option>' +
        '</select></div>' +
        '<div class="only-depense"><label>Catégories</label><div class="category-checkboxes">' + categoryCheckboxesHtml(editing) + '</div></div>' +
        '<div class="only-depense-revenu"><label for="t-trip">Voyage</label><select id="t-trip" name="trip_id">' + optionsHtml(state.trips, editing ? editing.trip_id : '', 'Aucun voyage') + '</select></div>' +
      '</div>' +
      '<button class="btn btn-primary" type="submit">' + (editing ? 'Enregistrer' : 'Ajouter') + '</button>' +
      (editing ? '<button class="btn btn-ghost" type="button" data-action="cancel-transaction-edit">Annuler</button>' : '') +
      '</form></div>';
  }

  function accountBalanceAtMonth(account, yearMonth) {
    let balance = Number(account.initial_balance) || 0;
    const parts = yearMonth.split('-');
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const endOfMonth = new Date(y, m, 0);
    state.transactions.forEach((t) => {
      if (!t.date) return;
      const d = new Date(t.date + 'T00:00:00');
      if (d > endOfMonth) return;
      const amount = Number(t.amount);
      if (t.kind === 'revenu' && t.account_id === account.id) balance += amount;
      else if (t.kind === 'depense' && t.account_id === account.id) balance -= amount;
      else if (t.kind === 'transfert') {
        if (t.account_id === account.id) balance -= amount;
        if (t.to_account_id === account.id) balance += amount;
      } else if (t.kind === 'tiers' && t.account_id === account.id) {
        if (t.sens === 'remboursement') balance += amount;
        else balance -= amount;
      }
    });
    return balance;
  }

  function accountLinesChart() {
    if (!state.accounts.length) return '<p class="muted">Aucun compte pour le moment.</p>';
    const months = lastNMonths(6);
    const series = state.accounts.map((a) => ({
      name: a.name,
      color: a.color || '#436B95',
      values: months.map((m) => accountBalanceAtMonth(a, m))
    }));
    let min = Infinity;
    let max = -Infinity;
    series.forEach((s) => s.values.forEach((v) => {
      if (v < min) min = v;
      if (v > max) max = v;
    }));
    if (min === Infinity) { min = 0; max = 0; }
    if (min > 0) min = 0;
    if (max < 0) max = 0;
    if (max === min) max = min + 1;
    const W = 640;
    const H = 240;
    const padL = 64;
    const padR = 16;
    const padT = 16;
    const padB = 32;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = months.length;
    const xAt = (i) => padL + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1));
    const yAt = (v) => padT + plotH - ((v - min) / (max - min)) * plotH;
    const axisLabel = (v) => String(Math.round(v)) + ' €';
    let grid = '';
    [min, (min + max) / 2, max].forEach((v) => {
      const y = yAt(v);
      grid += '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="#e2e2e2" stroke-width="1"></line>';
      grid += '<text x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end" class="chart-label">' + axisLabel(v) + '</text>';
    });
    let monthLabels = '';
    months.forEach((m, i) => {
      monthLabels += '<text x="' + xAt(i) + '" y="' + (H - 8) + '" text-anchor="middle" class="chart-label">' + monthShort(m) + '</text>';
    });
    let lines = '';
    series.forEach((s) => {
      const points = s.values.map((v, i) => xAt(i) + ',' + yAt(v)).join(' ');
      lines += '<polyline points="' + points + '" fill="none" stroke="' + esc(s.color) + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></polyline>';
      s.values.forEach((v, i) => {
        lines += '<circle cx="' + xAt(i) + '" cy="' + yAt(v) + '" r="3.5" fill="' + esc(s.color) + '"></circle>';
      });
    });
    const legend = series.map((s) =>
      '<span><span class="swatch" style="background:' + esc(s.color) + '"></span>' + esc(s.name) + '</span>'
    ).join('');
    return '<div class="legend">' + legend + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="Évolution des soldes par compte sur six mois">' +
      grid + monthLabels + lines +
      '</svg>';
  }

  function viewDashboard() {
    const month = currentMonth();
    const t = totals(monthTransactions(month));
    const balance = t.income - t.expense;
    const recent = state.transactions.slice(0, 5);
    return '<div class="cards-row">' +
        statCard('Dépenses ' + monthShort(month), fmt(t.expense), 'txt-depense') +
        statCard('Revenus ' + monthShort(month), fmt(t.income), 'txt-revenu') +
        statCard('Solde du mois', fmt(balance)) +
      '</div>' +
      '<div class="card"><h3>6 derniers mois</h3>' + monthlyChart() + '</div>' +
      '<div class="card"><h3>Répartition par catégorie (' + monthShort(month) + ')</h3>' + categoryBars(month) + '</div>' +
      '<div class="card"><h3>Évolution des soldes par compte (6 mois)</h3>' + accountLinesChart() + '</div>' +
      '<div class="card"><h3>Opérations récentes</h3>' + transactionsTable(recent) + '</div>';
  }

  function monthOptionsHtml(selectedMonth) {
    const names = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    return names.map((name, i) => {
      const value = String(i + 1).padStart(2, '0');
      return '<option value="' + value + '"' + (value === selectedMonth ? ' selected' : '') + '>' + name + '</option>';
    }).join('');
  }

  function yearOptionsHtml(selectedYear) {
    const currentYear = new Date().getFullYear();
    const options = [];
    for (let y = currentYear + 1; y >= currentYear - 15; y--) {
      options.push('<option value="' + y + '"' + (String(y) === selectedYear ? ' selected' : '') + '>' + y + '</option>');
    }
    return options.join('');
  }

  function viewMonth() {
    let list = monthTransactions(state.month);
    if (state.tripFilter !== 'all') list = list.filter((t) => t.trip_id === state.tripFilter);
    const t = totals(list);
    const expenseCount = list.filter((transaction) => transaction.kind === 'depense').length;
    const monthLabel = monthShort(state.month) + ' ' + state.month.split('-')[0];
    const monthExpenseCount = monthTransactions(state.month).filter((transaction) => transaction.kind === 'depense').length;
    return '<div class="card"><div class="form-grid">' +
        '<div><label for="month-select">Mois</label><div class="month-select-row">' +
          '<button type="button" class="btn btn-small month-arrow" data-action="previous-month" aria-label="Mois précédent" title="Mois précédent">←</button>' +
          '<select id="month-select">' + monthOptionsHtml(state.month.split('-')[1]) + '</select>' +
          '<button type="button" class="btn btn-small month-arrow" data-action="next-month" aria-label="Mois suivant" title="Mois suivant">→</button>' +
        '</div></div>' +
        '<div><label for="year-select">Année</label><select id="year-select">' + yearOptionsHtml(state.month.split('-')[0]) + '</select></div>' +
        '<div><label for="trip-filter">Voyage</label><select id="trip-filter">' +
          '<option value="all">Tous les voyages</option>' +
          state.trips.map((trip) => '<option value="' + esc(trip.id) + '"' + (trip.id === state.tripFilter ? ' selected' : '') + '>' + esc(trip.name) + '</option>').join('') +
        '</select></div>' +
      '</div></div>' +
      '<div class="cards-row">' +
        statCard('Dépenses', fmt(t.expense), 'txt-depense') +
        statCard('Revenus', fmt(t.income), 'txt-revenu') +
        statCard('Solde', fmt(t.income - t.expense)) +
      '</div>' +
      '<div class="month-actions">' +
        '<button type="button" class="btn btn-secondary" data-action="export-csv">Exporter toutes les données en CSV</button>' +
        (monthExpenseCount ? '<button type="button" class="btn btn-danger" data-action="delete-month-expenses">Supprimer les dépenses de ' + esc(monthLabel) + '</button>' : '') +
      '</div>' +
      transactionFormHtml() +
      '<div class="card"><h3>Opérations du mois</h3><p class="muted month-count" aria-live="polite">' + expenseCount + ' dépense(s) affichée(s)</p>' + transactionsTable(list) + '</div>';
  }

  function colorPaletteHtmlFor(items, editingId) {
    const editing = items.find((c) => c.id === editingId);
    const usedColors = items
      .filter((c) => !editing || c.id !== editing.id)
      .map((c) => (c.color || '').toLowerCase());
    const colors = PRESET_COLORS.slice();
    if (editing && editing.color && colors.indexOf(editing.color.toLowerCase()) === -1) colors.push(editing.color);
    let defaultColor = editing ? (editing.color || '').toLowerCase() : '';
    if (!defaultColor) {
      const firstFree = colors.find((c) => usedColors.indexOf(c.toLowerCase()) === -1);
      defaultColor = firstFree ? firstFree.toLowerCase() : colors[0].toLowerCase();
    }
    return colors.map((color) => {
      const isUsed = usedColors.indexOf(color.toLowerCase()) !== -1;
      const isCurrent = color.toLowerCase() === defaultColor;
      const disabled = isUsed && !isCurrent;
      return '<label class="color-option' + (disabled ? ' used' : '') + '" title="' + esc(color) + (disabled ? ' (déjà utilisée)' : '') + '">' +
        '<input type="radio" name="color" value="' + esc(color) + '" style="background:' + esc(color) + '"' +
        (isCurrent ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' +
        '</label>';
    }).join('');
  }

  function colorPaletteHtml(editing) {
    return colorPaletteHtmlFor(state.categories, editing ? editing.id : null);
  }

  function categoryKindFieldHtml(editing) {
    if (editing && editing.kind === 'revenu') {
      return '<div><label>Type</label><p class="muted">Revenu (catégorie existante)</p><input type="hidden" name="kind" value="revenu"></div>';
    }
    return '<div><label for="c-kind">Type</label><select id="c-kind" name="kind"><option value="depense" selected>Dépense</option></select></div>';
  }

  function viewCategories() {
    const editing = state.categories.find((c) => c.id === state.editingCategoryId);
    const categories = state.categories.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
    const rows = categories.map((c) =>
      '<tr><td><span class="dot" style="background:' + esc(c.color) + '"></span></td>' +
      '<td>' + esc(c.name) + '</td><td>' + (c.kind === 'revenu' ? 'Revenu' : 'Dépense') + '</td>' +
      '<td><button class="btn btn-small" data-action="edit-category" data-id="' + esc(c.id) + '">Modifier</button>' +
      '<button class="btn btn-danger" data-action="delete-category" data-id="' + esc(c.id) + '">Suppr.</button></td></tr>'
    ).join('');
    const list = categories.length
      ? '<div class="table-wrap"><table><thead><tr><th></th><th>Nom</th><th>Type</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="muted">Aucune catégorie pour le moment.</p>';
    return '<div class="card"><h3>Catégories</h3>' + list + '</div>' +
      '<div class="card"><h3>' + (editing ? 'Modifier la catégorie' : 'Nouvelle catégorie') + '</h3>' +
      '<form id="category-form"><div class="form-grid">' +
        '<div><label for="c-name">Nom</label><input id="c-name" name="name" type="text" required value="' + esc(editing ? editing.name : '') + '"></div>' +
        categoryKindFieldHtml(editing) +
        '<div><label>Couleur</label><div class="color-palette">' + colorPaletteHtml(editing) + '</div></div>' +
      '</div>' +
      '<button class="btn btn-primary" type="submit">' + (editing ? 'Enregistrer' : 'Ajouter') + '</button>' +
      (editing ? '<button class="btn btn-ghost" type="button" data-action="cancel-category-edit">Annuler</button>' : '') +
      '</form></div>';
  }

  function viewAccounts() {
    const editing = state.accounts.find((a) => a.id === state.editingAccountId);
    const rows = state.accounts.map((a) =>
      '<tr><td><span class="chip"><span class="dot" style="background:' + esc(a.color || '#436B95') + '"></span>' + esc(a.name) + '</span></td><td>' + (a.kind === 'epargne' ? 'Épargne' : 'Courant') + '</td>' +
      '<td class="amount-cell">' + fmt(accountBalance(a)) + '</td>' +
      '<td><button class="btn btn-small" data-action="edit-account" data-id="' + esc(a.id) + '">Modifier</button>' +
      '<button class="btn btn-danger" data-action="delete-account" data-id="' + esc(a.id) + '">Suppr.</button></td></tr>'
    ).join('');
    const list = state.accounts.length
      ? '<div class="table-wrap"><table><thead><tr><th>Nom</th><th>Type</th><th>Solde</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="muted">Aucun compte pour le moment.</p>';
    return '<div class="card"><h3>Comptes</h3>' + list + '</div>' +
      '<div class="card"><h3>' + (editing ? 'Modifier le compte' : 'Nouveau compte') + '</h3>' +
      '<form id="account-form"><div class="form-grid">' +
        '<div><label for="a-name">Nom</label><input id="a-name" name="name" type="text" required value="' + esc(editing ? editing.name : '') + '"></div>' +
        '<div><label for="a-kind">Type</label><select id="a-kind" name="kind">' +
          '<option value="courant"' + (!editing || editing.kind === 'courant' ? ' selected' : '') + '>Courant</option>' +
          '<option value="epargne"' + (editing && editing.kind === 'epargne' ? ' selected' : '') + '>Épargne</option>' +
        '</select></div>' +
        '<div><label for="a-balance">Solde de départ (€)</label><input id="a-balance" name="initial_balance" type="number" step="0.01" value="' + esc(editing ? editing.initial_balance : '0') + '"></div>' +
        '<div><label>Couleur</label><div class="color-palette">' + colorPaletteHtmlFor(state.accounts, state.editingAccountId) + '</div></div>' +
      '</div>' +
      '<button class="btn btn-primary" type="submit">' + (editing ? 'Enregistrer' : 'Ajouter') + '</button>' +
      (editing ? '<button class="btn btn-ghost" type="button" data-action="cancel-account-edit">Annuler</button>' : '') +
      '</form></div>';
  }

  function viewTrips() {
    const rows = state.trips.map((trip) =>
      '<tr><td>' + esc(trip.name) + '</td><td class="amount-cell txt-depense">' + fmt(tripTotal(trip.id)) + '</td>' +
      '<td><button class="btn btn-small" data-action="filter-trip" data-id="' + esc(trip.id) + '">Voir les dépenses</button>' +
      '<button class="btn btn-danger" data-action="delete-trip" data-id="' + esc(trip.id) + '">Suppr.</button></td></tr>'
    ).join('');
    const list = state.trips.length
      ? '<div class="table-wrap"><table><thead><tr><th>Voyage</th><th>Total dépenses</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="muted">Aucun voyage pour le moment.</p>';
    return '<div class="card"><h3>Voyages / vacances</h3>' + list + '<p class="muted">Les dépenses isolées par voyage permettent de comparer leur coût.</p></div>' +
      '<div class="card"><h3>Nouveau voyage</h3><form id="trip-form">' +
      '<label for="v-name">Nom</label><input id="v-name" name="name" type="text" required>' +
      '<button class="btn btn-primary" type="submit">Ajouter</button></form></div>';
  }

  function viewImport() {
    const items = state.importItems;
    const preview = items.length
      ? '<h3>Aperçu (' + items.length + ' ligne(s) détectée(s))</h3><div class="table-wrap"><table><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Montant</th></tr></thead><tbody>' +
        items.slice(0, 8).map((it) => '<tr><td>' + esc(formatDate(it.date)) + '</td><td>' + esc(it.label || '—') + '</td><td>' + esc(it.categories && it.categories.length ? it.categories.join(' | ') : (it.category || '—')) + '</td><td class="amount-cell">' + fmt(it.amount) + '</td></tr>').join('') +
        '</tbody></table></div>'
      : '';
    return transactionFormHtml('import') +
      '<div class="card"><h3>Import CSV</h3>' +
      '<p>Importez un fichier <strong>CSV</strong> (un seul tableau). Colonnes reconnues : <strong>date</strong>, <strong>label</strong>, <strong>amount</strong>, <strong>categories</strong> (facultatif).</p>' +
      '<p class="muted">Dates : JJ/MM/AAAA ou AAAA-MM-JJ. Montants : 42,50 ou 42.50. Pour plusieurs catégories dans la colonne <strong>categories</strong>, séparez-les par <strong>|</strong> (ex. <code>Restaurants|Extra</code>). Les noms doivent correspondre à vos catégories existantes.</p>' +
      '<p><a href="import-modele.csv?v=4" download="import-modele.csv" type="text/csv">Télécharger le modèle CSV</a> · Pour Tricount, exportez d\'abord en CSV (outil tiers) puis importez.</p>' +
      '<form id="import-form">' +
      '<label for="import-file">Fichier CSV</label><input id="import-file" type="file" accept=".csv,text/csv">' +
      (items.length ? '<div class="form-grid">' +
        '<div><label for="i-account">Compte par défaut</label><select id="i-account" name="account_id">' + optionsHtml(state.accounts, '', 'Aucun compte') + '</select></div>' +
        '<div><label for="i-category">Catégorie par défaut</label><select id="i-category" name="category_id">' + categoryOptionsHtml('') + '</select></div>' +
        '<div><label for="i-trip">Voyage par défaut</label><select id="i-trip" name="trip_id">' + optionsHtml(state.trips, '', 'Aucun voyage') + '</select></div>' +
      '</div>' +
      '<button class="btn btn-primary" type="submit">Importer ' + items.length + ' dépense(s)</button>' : '') +
      '</form></div>' +
      (items.length ? '<div class="card">' + preview + (state.importSkipped ? '<p class="muted">' + state.importSkipped + ' ligne(s) ignorée(s) (date ou montant invalide).</p>' : '') + '</div>' : '');
  }

  function updateTransactionFormFields(kind) {
    const form = $('#transaction-form');
    if (!form) return;
    form.querySelectorAll('.only-transfert').forEach((el) => el.classList.toggle('hidden', kind !== 'transfert'));
    form.querySelectorAll('.only-tiers').forEach((el) => el.classList.toggle('hidden', kind !== 'tiers'));
    form.querySelectorAll('.only-depense').forEach((el) => el.classList.toggle('hidden', kind !== 'depense'));
    form.querySelectorAll('.only-depense-revenu').forEach((el) => el.classList.toggle('hidden', kind === 'transfert' || kind === 'tiers'));
    const labelEl = form.querySelector('label[for="t-label"]');
    if (labelEl) labelEl.textContent = kind === 'tiers' ? 'Personne' : 'Libellé';
  }

  function viewDettes() {
    const byPerson = new Map();
    state.transactions.filter((t) => t.kind === 'tiers').forEach((t) => {
      const person = (t.label || '').trim() || 'Sans nom';
      const entry = byPerson.get(person) || { person: person, avances: 0, remboursements: 0 };
      if (t.sens === 'remboursement') entry.remboursements += Number(t.amount);
      else entry.avances += Number(t.amount);
      byPerson.set(person, entry);
    });
    const rows = Array.from(byPerson.values()).map((entry) => {
      const solde = entry.avances - entry.remboursements;
      let statut = 'Soldé';
      if (solde > 0) statut = 'Ils vous doivent ' + fmt(solde);
      else if (solde < 0) statut = 'Vous leur devez ' + fmt(-solde);
      return { person: entry.person, avances: entry.avances, remboursements: entry.remboursements, statut: statut };
    }).sort((a, b) => a.person.localeCompare(b.person));
    if (!rows.length) {
      return '<div class="card"><h3>Dettes / tiers</h3><p class="muted">Aucune opération « Tiers » pour le moment. Ajoutez-en une dans l\'onglet Mois avec le type « Tiers ».</p></div>';
    }
    const tableRows = rows.map((r) =>
      '<tr><td>' + esc(r.person) + '</td><td class="amount-cell">' + fmt(r.avances) + '</td><td class="amount-cell">' + fmt(r.remboursements) + '</td><td>' + esc(r.statut) + '</td></tr>'
    ).join('');
    return '<div class="card"><h3>Dettes / tiers</h3><p class="muted">Suivi automatique de ce que vous avez avancé et de ce qui vous a été remboursé.</p><div class="table-wrap"><table><thead><tr><th>Personne</th><th>Avancé</th><th>Remboursé</th><th>Solde</th></tr></thead><tbody>' + tableRows + '</tbody></table></div></div>';
  }

  function viewProfile() {
    const user = state.user || {};
    const meta = user.user_metadata || {};
    const fullName = meta.full_name || '';
    return '<div class="card"><h3>Mon profil</h3>' +
      '<form id="profile-name-form">' +
      '<label for="p-fullname">Prénom et nom</label>' +
      '<input id="p-fullname" name="full_name" type="text" value="' + esc(fullName) + '">' +
      '<button class="btn btn-primary" type="submit">Enregistrer le nom</button>' +
      '</form>' +
      '<form id="profile-email-form">' +
      '<label for="p-email">Adresse e-mail</label>' +
      '<input id="p-email" name="email" type="email" value="' + esc(user.email || '') + '">' +
      '<button class="btn btn-primary" type="submit">Modifier l\'e-mail</button>' +
      '<p class="muted">Un e-mail de confirmation sera envoyé à la nouvelle adresse.</p>' +
      '</form>' +
      '<button class="btn btn-ghost" data-action="logout" type="button">Se déconnecter</button>' +
      '</div>';
  }

  function render() {
    const tabs = [
      ['dashboard', 'Tableau de bord'],
      ['mois', 'Mois'],
      ['categories', 'Catégories'],
      ['comptes', 'Comptes'],
      ['voyages', 'Voyages'],
      ['dettes', 'Dettes'],
      ['importer', 'Importer'],
      ['profile', 'Profil']
    ];
    $('#tabs').innerHTML = tabs.map(([id, label]) =>
      '<button class="tab' + (state.tab === id ? ' active' : '') + '" data-tab="' + id + '">' + label + '</button>'
    ).join('') + '<button class="tab push-right" data-action="refresh">Actualiser</button>';
    const container = $('#view-container');
    if (state.tab === 'dashboard') container.innerHTML = viewDashboard();
    else if (state.tab === 'mois') container.innerHTML = viewMonth();
    else if (state.tab === 'categories') container.innerHTML = viewCategories();
    else if (state.tab === 'comptes') container.innerHTML = viewAccounts();
    else if (state.tab === 'voyages') container.innerHTML = viewTrips();
    else if (state.tab === 'dettes') container.innerHTML = viewDettes();
    else if (state.tab === 'profile') container.innerHTML = viewProfile();
    else container.innerHTML = viewImport();
    const kindSelect = $('#t-kind');
    if (kindSelect) updateTransactionFormFields(kindSelect.value);
  }

  async function loadData() {
    if (!state.user) return;
    setAppStatus('Chargement…');
    const [accounts, categories, trips, transactions] = await Promise.all([
      supabase.from('accounts').select('*').order('created_at'),
      supabase.from('categories').select('*').order('created_at'),
      supabase.from('trips').select('*').order('created_at'),
      supabase.from('transactions').select('*, trips(name)').order('date', { ascending: false })
    ]);
    const error = accounts.error || categories.error || trips.error || transactions.error;
    if (error) {
      setAppStatus(error.message, true);
      return;
    }
    state.accounts = accounts.data || [];
    state.categories = categories.data || [];
    state.trips = trips.data || [];
    state.transactions = transactions.data || [];
    setAppStatus('');
    render();
  }

  function enterApp(user) {
    state.user = user;
    $('#auth-view').classList.add('hidden');
    $('#main-view').classList.remove('hidden');
    const userNameEl = $('#user-name');
    if (userNameEl) {
      const meta = user.user_metadata || {};
      const fullName = meta.full_name && meta.full_name.trim() ? meta.full_name : '';
      userNameEl.textContent = fullName || user.email || '';
      userNameEl.classList.remove('hidden');
    }
    loadData();
  }

  function exitApp() {
    state.user = null;
    state.accounts = [];
    state.categories = [];
    state.trips = [];
    state.transactions = [];
    state.importItems = [];
    state.importSkipped = 0;
    $('#main-view').classList.add('hidden');
    $('#auth-view').classList.remove('hidden');
    const userNameEl = $('#user-name');
    if (userNameEl) {
      userNameEl.classList.add('hidden');
      userNameEl.textContent = '';
    }
  }

  function bindAuth() {
    $('#auth-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = $('#auth-email').value.trim();
      const password = $('#auth-password').value;
      const mode = $('#auth-mode').value;
      setAuthStatus('');
      if (mode === 'signup') {
        const firstName = $('#auth-firstname').value.trim();
        const lastName = $('#auth-lastname').value.trim();
        const fullName = (firstName + ' ' + lastName).trim();
        const { data, error } = await supabase.auth.signUp({ email: email, password: password, options: { data: { full_name: fullName } } });
        if (error) return setAuthStatus(error.message, true);
        if (!data.session) setAuthStatus('Compte créé. Vérifiez votre e-mail pour confirmer votre inscription, puis connectez-vous.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email, password: password });
        if (error) setAuthStatus(error.message, true);
      }
    });
    $('#auth-toggle').addEventListener('click', () => {
      const modeInput = $('#auth-mode');
      const signup = modeInput.value === 'login';
      modeInput.value = signup ? 'signup' : 'login';
      $('#name-fields').classList.toggle('hidden', !signup);
      $('#auth-title').textContent = signup ? 'Créer un compte' : 'Connexion';
      $('#auth-submit').textContent = signup ? 'Créer le compte' : 'Se connecter';
      $('#auth-toggle').textContent = signup ? 'J\'ai déjà un compte' : 'Créer un compte';
      setAuthStatus('');
    });
  }

  function bindTabs() {
    $('#tabs').addEventListener('click', (event) => {
      const tabBtn = event.target.closest('[data-tab]');
      if (tabBtn) {
        state.tab = tabBtn.dataset.tab;
        render();
        return;
      }
      if (event.target.closest('[data-action="refresh"]')) loadData();
    });
  }

  async function saveTransaction(form) {
    const fd = new FormData(form);
    const kind = fd.get('kind');
    const editingTransaction = state.transactions.find((t) => t.id === state.editingTransactionId);
    const preservedCategoryIds = kind === 'revenu' && editingTransaction && editingTransaction.kind === 'revenu'
      ? (editingTransaction.category_ids || editingTransaction.category_id || '')
      : null;
    const payload = {
      user_id: state.user.id,
      kind: kind,
      amount: Math.abs(Number(fd.get('amount'))),
      label: String(fd.get('label') || '').trim(),
      date: fd.get('date'),
      account_id: fd.get('account_id') || null,
      category_id: null,
      category_ids: kind === 'depense' ? fd.getAll('category_ids').join(',') : preservedCategoryIds,
      trip_id: kind === 'depense' || kind === 'revenu' ? fd.get('trip_id') || null : null,
      to_account_id: kind === 'transfert' ? fd.get('to_account_id') || null : null,
      sens: kind === 'tiers' ? fd.get('sens') : null
    };
    if (!payload.amount || !payload.date) return setAppStatus('Le montant et la date sont obligatoires.', true);
    if (kind === 'transfert' && (!payload.account_id || !payload.to_account_id)) {
      return setAppStatus('Pour un transfert, choisissez le compte de départ et le compte d\'arrivée.', true);
    }
    if (kind === 'transfert' && payload.account_id === payload.to_account_id) {
      return setAppStatus('Le compte de départ et le compte d\'arrivée doivent être différents.', true);
    }
    if (kind === 'tiers' && !payload.sens) return setAppStatus('Pour un tiers, choisissez le sens (avance ou remboursement).', true);
    const result = state.editingTransactionId
      ? await supabase.from('transactions').update(payload).eq('id', state.editingTransactionId)
      : await supabase.from('transactions').insert(payload);
    if (result.error) return setAppStatus(result.error.message, true);
    state.editingTransactionId = null;
    await loadData();
  }

  async function saveCategory(form) {
    const fd = new FormData(form);
    const editingCategory = state.categories.find((c) => c.id === state.editingCategoryId);
    const payload = {
      user_id: state.user.id,
      name: String(fd.get('name') || '').trim(),
      kind: editingCategory ? editingCategory.kind : 'depense',
      color: fd.get('color')
    };
    if (!payload.name) return setAppStatus('Le nom de la catégorie est obligatoire.', true);
    const color = (payload.color || '').toLowerCase();
    const duplicate = state.categories.find((c) => c.id !== state.editingCategoryId && (c.color || '').toLowerCase() === color);
    if (duplicate) return setAppStatus('Cette couleur est déjà utilisée par la catégorie « ' + duplicate.name + ' ». Choisissez une autre couleur.', true);
    const result = state.editingCategoryId
      ? await supabase.from('categories').update(payload).eq('id', state.editingCategoryId)
      : await supabase.from('categories').insert(payload);
    if (result.error) return setAppStatus(result.error.message, true);
    state.editingCategoryId = null;
    await loadData();
  }

  async function saveAccount(form) {
    const fd = new FormData(form);
    const payload = {
      user_id: state.user.id,
      name: String(fd.get('name') || '').trim(),
      kind: fd.get('kind'),
      initial_balance: Number(fd.get('initial_balance')) || 0,
      color: fd.get('color') || '#436B95'
    };
    if (!payload.name) return setAppStatus('Le nom du compte est obligatoire.', true);
    const color = (payload.color || '').toLowerCase();
    const duplicate = state.accounts.find((a) => a.id !== state.editingAccountId && (a.color || '').toLowerCase() === color);
    if (duplicate) return setAppStatus('Cette couleur est déjà utilisée par le compte « ' + duplicate.name + ' ». Choisissez une autre couleur.', true);
    const result = state.editingAccountId
      ? await supabase.from('accounts').update(payload).eq('id', state.editingAccountId)
      : await supabase.from('accounts').insert(payload);
    if (result.error) return setAppStatus(result.error.message, true);
    state.editingAccountId = null;
    await loadData();
  }

  async function importTransactions(form) {
    const fd = new FormData(form);
    const accountId = fd.get('account_id') || null;
    const categoryId = fd.get('category_id') || null;
    const tripId = fd.get('trip_id') || null;
    const existing = new Set(
      state.transactions
        .filter((t) => t.kind === 'depense')
        .map((t) => t.date + '|' + t.label + '|' + Number(t.amount))
    );
    const seen = new Set();
    let duplicates = 0;
    const rows = [];
    state.importItems.forEach((it) => {
      const key = it.date + '|' + it.label + '|' + it.amount;
      if (existing.has(key) || seen.has(key)) {
        duplicates++;
        return;
      }
      seen.add(key);
      const names = it.categories && it.categories.length ? it.categories : (it.category ? [it.category] : []);
      const ids = [];
      names.forEach((name) => {
        const match = state.categories.find((c) => c.kind === 'depense' && c.name.toLowerCase() === name.toLowerCase());
        if (match && ids.indexOf(match.id) === -1) ids.push(match.id);
      });
      if (!ids.length && categoryId) ids.push(categoryId);
      rows.push({
        user_id: state.user.id,
        kind: 'depense',
        amount: it.amount,
        label: it.label || names[0] || 'Import Tricount',
        date: it.date,
        account_id: accountId,
        category_id: null,
        category_ids: ids.join(','),
        trip_id: tripId
      });
    });
    if (!rows.length) {
      return setAppStatus(duplicates ? 'Toutes les lignes sont déjà présentes (doublons ignorés).' : 'Aucune ligne à importer.', true);
    }
    setAppStatus('Import en cours…');
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from('transactions').insert(rows.slice(i, i + 200));
      if (error) return setAppStatus(error.message, true);
    }
    state.importItems = [];
    state.importSkipped = 0;
    state.tab = 'mois';
    await loadData();
    setAppStatus(rows.length + ' dépense(s) importée(s).' + (duplicates ? ' ' + duplicates + ' doublon(s) ignoré(s).' : ''));
  }

  async function deleteMonthExpenses() {
    const month = state.month;
    const expenses = state.transactions.filter((transaction) =>
      transaction.kind === 'depense' && transaction.date && transaction.date.startsWith(month)
    );
    if (!expenses.length) {
      return setAppStatus('Aucune dépense à supprimer pour ' + month + '.', true);
    }
    const label = monthShort(month) + ' ' + month.split('-')[0];
    const message = 'Supprimer les ' + expenses.length + ' dépense(s) de ' + label + ' ? Cette action est irréversible. Les revenus, transferts et opérations Tiers seront conservés.';
    if (!confirm(message)) return;
    const ids = expenses.map((transaction) => transaction.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('transactions').delete()
        .eq('user_id', state.user.id)
        .in('id', ids.slice(i, i + 200));
      if (error) {
        await loadData();
        return setAppStatus(error.message, true);
      }
    }
    await loadData();
    setAppStatus(expenses.length + ' dépense(s) supprimée(s) de ' + label + '.');
  }

  function bindView() {
    const container = $('#view-container');

    container.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === 'export-csv') {
        exportTransactionsCsv();
      } else if (action === 'delete-month-expenses') {
        await deleteMonthExpenses();
      } else if (action === 'previous-month') {
        shiftMonth(-1);
      } else if (action === 'next-month') {
        shiftMonth(1);
      } else if (action === 'edit-transaction') {
        state.editingTransactionId = id;
        render();
      } else if (action === 'cancel-transaction-edit') {
        state.editingTransactionId = null;
        render();
      } else if (action === 'delete-transaction') {
        if (!confirm('Supprimer cette opération ?')) return;
        const { error } = await supabase.from('transactions').delete().eq('id', id);
        if (error) return setAppStatus(error.message, true);
        await loadData();
      } else if (action === 'edit-category') {
        state.editingCategoryId = id;
        render();
      } else if (action === 'cancel-category-edit') {
        state.editingCategoryId = null;
        render();
      } else if (action === 'delete-category') {
        if (!confirm('Supprimer cette catégorie ? Les opérations existantes seront conservées sans catégorie.')) return;
        const { error } = await supabase.from('categories').delete().eq('id', id);
        if (error) return setAppStatus(error.message, true);
        await loadData();
      } else if (action === 'edit-account') {
        state.editingAccountId = id;
        render();
      } else if (action === 'cancel-account-edit') {
        state.editingAccountId = null;
        render();
      } else if (action === 'delete-account') {
        if (!confirm('Supprimer ce compte ? Les opérations existantes seront conservées sans compte.')) return;
        const { error } = await supabase.from('accounts').delete().eq('id', id);
        if (error) return setAppStatus(error.message, true);
        await loadData();
      } else if (action === 'delete-trip') {
        if (!confirm('Supprimer ce voyage ? Les dépenses existantes seront conservées sans voyage.')) return;
        const { error } = await supabase.from('trips').delete().eq('id', id);
        if (error) return setAppStatus(error.message, true);
        await loadData();
      } else if (action === 'filter-trip') {
        state.tripFilter = id;
        state.tab = 'mois';
        render();
      } else if (action === 'logout') {
        await supabase.auth.signOut();
      }
    });

    container.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      if (form.id === 'transaction-form') await saveTransaction(form);
      else if (form.id === 'category-form') await saveCategory(form);
      else if (form.id === 'account-form') await saveAccount(form);
      else if (form.id === 'profile-name-form') {
        const fullName = String(new FormData(form).get('full_name') || '').trim();
        const { error } = await supabase.auth.updateUser({ data: { full_name: fullName } });
        if (error) return setAppStatus(error.message, true);
        const { data } = await supabase.auth.getUser();
        if (data.user) enterApp(data.user);
        setAppStatus('Nom mis à jour.');
      }
      else if (form.id === 'profile-email-form') {
        const email = String(new FormData(form).get('email') || '').trim();
        const { error } = await supabase.auth.updateUser({ email: email });
        if (error) return setAppStatus(error.message, true);
        setAppStatus('Un e-mail de confirmation a été envoyé à la nouvelle adresse.');
      }
      else if (form.id === 'trip-form') {
        const name = String(new FormData(form).get('name') || '').trim();
        if (!name) return;
        const { error } = await supabase.from('trips').insert({ user_id: state.user.id, name: name });
        if (error) return setAppStatus(error.message, true);
        await loadData();
      } else if (form.id === 'import-form') {
        await importTransactions(form);
      }
    });

    container.addEventListener('change', (event) => {
      const target = event.target;
      if (target.id === 't-kind') {
        updateTransactionFormFields(target.value);
      } else if (target.id === 'month-select') {
        state.month = $('#year-select').value + '-' + target.value;
        render();
      } else if (target.id === 'year-select') {
        state.month = target.value + '-' + state.month.split('-')[1];
        render();
      } else if (target.id === 'trip-filter') {
        state.tripFilter = target.value;
        render();
      } else if (target.id === 'import-file') {
        const file = target.files && target.files[0];
        if (!file) return;
        file.text().then((text) => {
          const result = window.ExpenseCSV.parse(text);
          state.importItems = result.items;
          state.importSkipped = result.skipped;
          render();
        }).catch((error) => setAppStatus('Lecture du fichier impossible : ' + error.message, true));
      }
    });
  }

  function init() {
    if (!window.supabase) {
      setAuthStatus('Impossible de charger la connexion Supabase. Vérifiez votre connexion internet.', true);
      return;
    }
    bindAuth();
    bindTabs();
    bindView();
    $('#user-name').addEventListener('click', () => {
      if (state.user) {
        state.tab = 'profile';
        render();
      }
    });
    supabase.auth.onAuthStateChange((_event, session) => {
      if (session && session.user) enterApp(session.user);
      else exitApp();
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session && data.session.user) enterApp(data.session.user);
      else exitApp();
    });
    window.addEventListener('focus', () => {
      if (state.user) loadData();
    });
  }

  init();
})();
