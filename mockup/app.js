(function () {
  const CATALOG = [
    { code: 'SPR-CMF-160', name: 'Springbed Comforta — 160×200', unit: 'Unit', stock: 4, cost: 3100000, sell: 4200000 },
    { code: 'SPR-CMF-180', name: 'Springbed Comforta — 180×200', unit: 'Unit', stock: 3, cost: 3600000, sell: 4900000 },
    { code: 'LMR-OLY-3P', name: 'Lemari Pakaian 3 Pintu Sliding', unit: 'Unit', stock: 4, cost: 1850000, sell: 2600000 },
    { code: 'SFA-MNL-ABU', name: 'Sofa L Minimalis — Abu-abu', unit: 'Set', stock: 3, cost: 3900000, sell: 5500000 },
    { code: 'MJA-JTI-4K', name: 'Meja Makan Jati + 4 Kursi', unit: 'Set', stock: 4, cost: 2400000, sell: 3300000 },
  ];

  const rp = (n) => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  // View switching
  const navBtns = document.querySelectorAll('[data-view]');
  const panels = document.querySelectorAll('.view-panel');
  function switchView(v) {
    if (!document.getElementById(`view-${v}`)) return;
    panels.forEach((p) => p.classList.toggle('active', p.id === `view-${v}`));
    navBtns.forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  }
  navBtns.forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));

  // Sales State
  let saleLines = [{ idx: 0, qty: 1, sell: CATALOG[0].sell }];
  let payRows = [{ method: 'Cash / Tunai', amount: CATALOG[0].sell }];
  let activePreset = 'cash';
  let hideCost = false;

  const linesEl = document.getElementById('saleLinesContainer');
  const payEl = document.getElementById('paymentRowsContainer');

  function getTotals() {
    let totalSell = 0;
    let totalCost = 0;
    saleLines.forEach((line) => {
      const item = CATALOG[line.idx];
      totalSell += (Number(line.sell) || 0) * (Number(line.qty) || 0);
      totalCost += item.cost * (Number(line.qty) || 0);
    });
    return { totalSell, totalCost, profit: totalSell - totalCost };
  }

  function applyPreset(preset) {
    activePreset = preset;
    document.querySelectorAll('.pay-preset-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === preset);
    });
    const { totalSell } = getTotals();
    if (preset === 'cash') {
      payRows = [{ method: 'Cash / Tunai', amount: totalSell }];
    } else if (preset === 'transfer') {
      payRows = [{ method: 'Transfer Bank', amount: totalSell }];
    } else if (preset === 'qris') {
      payRows = [{ method: 'QRIS', amount: totalSell }];
    } else if (preset === 'split') {
      const half = Math.round(totalSell / 2);
      payRows = [
        { method: 'Cash / Tunai', amount: half },
        { method: 'Transfer Bank', amount: Math.max(0, totalSell - half) },
      ];
    } else if (preset === 'dp') {
      payRows = [{ method: 'DP / Uang Muka', amount: Math.round(totalSell * 0.3) }];
    } else if (preset === 'credit') {
      payRows = [{ method: 'Cash / Tunai', amount: 0 }];
    }
    renderPayRows();
  }

  function recalcSummary() {
    const { totalSell, totalCost, profit } = getTotals();
    if (activePreset === 'cash' || activePreset === 'transfer' || activePreset === 'qris') {
      if (payRows.length === 1) {
        payRows[0].amount = totalSell;
        const amtInput = payEl?.querySelector('.pay-amt');
        if (amtInput) amtInput.value = String(totalSell);
      }
    }
    const paid = payRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const receivable = Math.max(0, totalSell - paid);

    const topEl = document.getElementById('sumSellTop');
    if (topEl) topEl.textContent = rp(totalSell);
    document.getElementById('sumCost').textContent = rp(totalCost);
    const profEl = document.getElementById('sumProfit');
    profEl.textContent = rp(profit);
    profEl.style.color = profit < 0 ? 'var(--red)' : 'var(--green)';
    document.getElementById('sumPaid').textContent = rp(paid);
    const recEl = document.getElementById('sumReceivable');
    recEl.textContent = rp(receivable);
    recEl.style.color = receivable > 0 ? 'var(--red)' : 'var(--green)';
  }

  function renderSaleLines() {
    if (!linesEl) return;
    linesEl.innerHTML = '';
    saleLines.forEach((line, i) => {
      const item = CATALOG[line.idx];
      const subSell = (Number(line.sell) || 0) * (Number(line.qty) || 0);
      const subCost = item.cost * (Number(line.qty) || 0);
      const margin = subSell - subCost;
      const belowCost = (Number(line.sell) || 0) < item.cost;

      const wrap = document.createElement('div');
      wrap.className = 'line-item';
      wrap.innerHTML = `
        <div class="line-item-top">
          <select class="select line-item-select">
            ${CATALOG.map((c, ci) => `<option value="${ci}" ${ci === line.idx ? 'selected' : ''}>${c.name} (${c.code})</option>`).join('')}
          </select>
          ${saleLines.length > 1 ? '<button type="button" class="btn-remove" title="Hapus">×</button>' : ''}
        </div>
        <div class="grid-2">
          <div class="field">
            <label>Jumlah (${item.unit}) <span class="req">*</span></label>
            <div class="stepper">
              <button type="button" class="stepper-btn step-dec">−</button>
              <span class="stepper-val">${line.qty}</span>
              <button type="button" class="stepper-btn step-inc">+</button>
            </div>
          </div>
          <div class="field">
            <label>Harga Jual / ${item.unit} <span class="opt">(Acuan: ${rp(item.sell)})</span></label>
            <input type="number" min="0" class="input mono line-sell" value="${line.sell}" />
          </div>
        </div>
        <div class="margin-bar">
          <span>Subtotal: <strong class="mono">${rp(subSell)}</strong></span>
          <span class="mono cost-sensitive" style="${hideCost ? 'display:none;' : ''} color:${belowCost ? 'var(--red)' : 'var(--green)'}; font-weight:600;">
            ${belowCost ? '⚠ Di bawah modal! ' : 'Laba: '}${rp(margin)}
          </span>
        </div>
      `;

      wrap.querySelector('.line-item-select').addEventListener('change', (e) => {
        const nextIdx = Number(e.target.value);
        saleLines[i].idx = nextIdx;
        saleLines[i].sell = CATALOG[nextIdx].sell;
        renderSaleLines();
      });

      wrap.querySelector('.step-dec').addEventListener('click', () => {
        if (saleLines[i].qty > 1) {
          saleLines[i].qty -= 1;
          renderSaleLines();
        }
      });

      wrap.querySelector('.step-inc').addEventListener('click', () => {
        saleLines[i].qty += 1;
        renderSaleLines();
      });

      wrap.querySelector('.line-sell').addEventListener('input', (e) => {
        saleLines[i].sell = Math.max(0, Number(e.target.value) || 0);
        recalcSummary();
        const s = saleLines[i].sell * saleLines[i].qty;
        const m = s - item.cost * saleLines[i].qty;
        const bar = wrap.querySelector('.margin-bar');
        bar.querySelector('strong').textContent = rp(s);
        const mSpan = bar.querySelector('.cost-sensitive');
        mSpan.style.color = saleLines[i].sell < item.cost ? 'var(--red)' : 'var(--green)';
        mSpan.textContent = (saleLines[i].sell < item.cost ? '⚠ Di bawah modal! ' : 'Laba: ') + rp(m);
      });

      const rmBtn = wrap.querySelector('.btn-remove');
      if (rmBtn) {
        rmBtn.addEventListener('click', () => {
          saleLines.splice(i, 1);
          renderSaleLines();
        });
      }
      linesEl.appendChild(wrap);
    });
    recalcSummary();
  }

  function renderPayRows() {
    if (!payEl) return;
    payEl.innerHTML = '';
    const methods = ['Cash / Tunai', 'Transfer Bank', 'QRIS', 'DP / Uang Muka', 'Pelunasan'];
    payRows.forEach((row, i) => {
      const div = document.createElement('div');
      div.className = 'pay-row';
      div.innerHTML = `
        <select class="select pay-method">
          ${methods.map((m) => `<option ${m === row.method ? 'selected' : ''}>${m}</option>`).join('')}
        </select>
        <input type="number" min="0" class="input mono pay-amt" value="${row.amount}" placeholder="Nominal Rp" />
        <button type="button" class="btn-remove" title="Hapus">×</button>
      `;
      div.querySelector('.pay-method').addEventListener('change', (e) => {
        payRows[i].method = e.target.value;
      });
      div.querySelector('.pay-amt').addEventListener('input', (e) => {
        activePreset = 'custom';
        document.querySelectorAll('.pay-preset-btn').forEach((b) => b.classList.remove('active'));
        payRows[i].amount = Math.max(0, Number(e.target.value) || 0);
        recalcSummary();
      });
      div.querySelector('.btn-remove').addEventListener('click', () => {
        if (payRows.length > 1) {
          payRows.splice(i, 1);
          renderPayRows();
        }
      });
      payEl.appendChild(div);
    });
    recalcSummary();
  }

  // Smart searchable item picker + 3 top-seller quick chips
  const saleItemSearch = document.getElementById('saleItemSearch');
  const pickerResults = document.getElementById('pickerResults');
  const quickChips = document.querySelectorAll('[data-add-idx]');

  function addItemToSale(idx) {
    const existing = saleLines.find((l) => l.idx === idx);
    if (existing) {
      existing.qty += 1;
    } else {
      saleLines.push({ idx, qty: 1, sell: CATALOG[idx].sell });
    }
    renderSaleLines();
    if (saleItemSearch) saleItemSearch.value = '';
    if (pickerResults) pickerResults.classList.remove('open');
  }

  function renderPickerResults(query) {
    if (!pickerResults) return;
    const q = query.trim().toLowerCase();
    const matches = CATALOG.map((c, idx) => ({ ...c, idx }))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
      .slice(0, 6);

    if (matches.length === 0) {
      pickerResults.innerHTML =
        '<div style="padding:12px; font-size:12.5px; color:var(--ink-3); text-align:center;">Barang tidak ditemukan</div>';
    } else {
      pickerResults.innerHTML = matches
        .map(
          (m) => `
        <button type="button" class="picker-row" data-pick-idx="${m.idx}">
          <div>
            <div style="font-size:13px; font-weight:600; color:var(--ink);">${m.name}</div>
            <div style="font-size:11.5px; color:var(--ink-3);">${m.code} · Stok: ${m.stock} ${m.unit}</div>
          </div>
          <strong style="font-size:12.5px; color:var(--primary); white-space:nowrap;">${rp(m.sell)}</strong>
        </button>
      `
        )
        .join('');
      pickerResults.querySelectorAll('[data-pick-idx]').forEach((btn) => {
        btn.addEventListener('click', () => addItemToSale(Number(btn.dataset.pickIdx)));
      });
    }
    pickerResults.classList.add('open');
  }

  saleItemSearch?.addEventListener('focus', () => renderPickerResults(saleItemSearch.value));
  saleItemSearch?.addEventListener('input', () => renderPickerResults(saleItemSearch.value));
  document.addEventListener('click', (e) => {
    if (pickerResults && !e.target.closest('.picker-wrap')) {
      pickerResults.classList.remove('open');
    }
  });

  quickChips.forEach((chip) => {
    chip.addEventListener('click', () => addItemToSale(Number(chip.dataset.addIdx)));
  });

  // Payment preset buttons
  document.querySelectorAll('.pay-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
  });

  document.getElementById('addPayRowBtn')?.addEventListener('click', () => {
    activePreset = 'custom';
    document.querySelectorAll('.pay-preset-btn').forEach((b) => b.classList.remove('active'));
    const { totalSell } = getTotals();
    const paid = payRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    payRows.push({ method: 'Transfer Bank', amount: Math.max(0, totalSell - paid) });
    renderPayRows();
  });

  // Hide cost/profit toggle (for customer-facing screen)
  const toggleCostBtn = document.getElementById('toggleCostBtn');
  toggleCostBtn?.addEventListener('click', () => {
    hideCost = !hideCost;
    toggleCostBtn.textContent = hideCost ? 'Tampilkan Modal' : 'Sembunyikan Modal';
    document.querySelectorAll('.cost-sensitive').forEach((el) => {
      el.style.display = hideCost ? 'none' : '';
    });
  });

  renderSaleLines();
  renderPayRows();

  // Items filter
  const itemSearch = document.getElementById('itemSearch');
  const itemCat = document.getElementById('itemCatFilter');
  const itemsBody = document.getElementById('itemsTableBody');
  function filterItems() {
    if (!itemsBody) return;
    const q = (itemSearch?.value || '').trim().toLowerCase();
    const c = itemCat?.value || 'all';
    itemsBody.querySelectorAll('tr').forEach((tr) => {
      const matchCat = c === 'all' || tr.dataset.cat === c;
      const matchQ = !q || tr.textContent.toLowerCase().includes(q);
      tr.style.display = matchCat && matchQ ? '' : 'none';
    });
  }
  itemSearch?.addEventListener('input', filterItems);
  itemCat?.addEventListener('change', filterItems);

  // Report Daily / Monthly toggle + date/month picker
  const repBtns = document.querySelectorAll('[data-report]');
  const dailyPanel = document.getElementById('reportDailyPanel');
  const monthlyPanel = document.getElementById('reportMonthlyPanel');
  const datePick = document.getElementById('reportDatePick');
  const monthPick = document.getElementById('reportMonthPick');
  repBtns.forEach((b) => {
    b.addEventListener('click', () => {
      repBtns.forEach((x) => {
        x.classList.remove('btn-primary');
        x.classList.add('btn-outline');
      });
      b.classList.remove('btn-outline');
      b.classList.add('btn-primary');
      const isMonthly = b.dataset.report === 'monthly';
      if (dailyPanel) dailyPanel.style.display = isMonthly ? 'none' : 'block';
      if (monthlyPanel) monthlyPanel.style.display = isMonthly ? 'block' : 'none';
      if (datePick) datePick.style.display = isMonthly ? 'none' : '';
      if (monthPick) monthPick.style.display = isMonthly ? '' : 'none';
    });
  });

  // WA / Print Nota Modal
  const waModal = document.getElementById('waModal');
  const waPreviewText = document.getElementById('waPreviewText');
  function openWaModal() {
    const { totalSell } = getTotals();
    const paid = payRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const rem = Math.max(0, totalSell - paid);
    const cust = document.getElementById('customerName')?.value.trim() || 'Pelanggan Umum';
    const itemsTxt = saleLines
      .map((l) => `- ${CATALOG[l.idx].name} (${l.qty} ${CATALOG[l.idx].unit}) = ${rp(l.sell * l.qty)}`)
      .join('\n');
    const payTxt = payRows.map((p) => `  • ${p.method}: ${rp(p.amount)}`).join('\n');
    if (waPreviewText) {
      waPreviewText.textContent =
        `*NOTA FURNISTOCK*\nPelanggan: ${cust}\nTanggal: ${document.getElementById('saleDate')?.value || ''}\n\n${itemsTxt}\n\nTotal: ${rp(totalSell)}\nPembayaran:\n${payTxt}\n${rem > 0 ? `Sisa Piutang: ${rp(rem)}` : 'Status: LUNAS'}`;
    }
    if (waModal) waModal.style.display = 'flex';
  }
  document.getElementById('saveSaleMockBtn')?.addEventListener('click', () => {
    openWaModal();
    showToast('Mockup: Nota tersimpan, siap kirim ke WA');
  });
  document.querySelectorAll('.open-wa-nota-btn').forEach((b) =>
    b.addEventListener('click', openWaModal)
  );
  document.getElementById('closeWaModalBtn')?.addEventListener('click', () => {
    if (waModal) waModal.style.display = 'none';
  });
  document.getElementById('copyWaBtn')?.addEventListener('click', () => {
    navigator.clipboard?.writeText(waPreviewText?.textContent || '').catch(() => {});
    showToast('Teks nota disalin untuk WhatsApp');
  });

  // Settle Receivable Modal
  const settleModal = document.getElementById('settleModal');
  document.querySelectorAll('.open-settle-btn').forEach((b) =>
    b.addEventListener('click', () => {
      if (settleModal) settleModal.style.display = 'flex';
    })
  );
  document.getElementById('closeSettleModalBtn')?.addEventListener('click', () => {
    if (settleModal) settleModal.style.display = 'none';
  });
  document.getElementById('confirmSettleBtn')?.addEventListener('click', () => {
    if (settleModal) settleModal.style.display = 'none';
    showToast('Mockup: Pelunasan piutang dicatat ke kas hari ini');
  });

  // Item row actions & Void/Retur
  document.querySelectorAll('.item-action-btn').forEach((b) =>
    b.addEventListener('click', () => showToast(`Mockup: Form ${b.dataset.act} dibuka`))
  );
  document.querySelectorAll('.void-sale-btn').forEach((b) =>
    b.addEventListener('click', () => showToast('Mockup: Transaksi diretur, stok dikembalikan'))
  );

  // Other mockup feedback buttons
  document.getElementById('saveExpenseBtn')?.addEventListener('click', () =>
    showToast('Mockup: Pengeluaran toko dicatat')
  );
  document.getElementById('exportItemsBtn')?.addEventListener('click', () =>
    showToast('Mockup: Export Excel Data Barang (.xlsx)')
  );
  document.getElementById('exportReportBtn')?.addEventListener('click', () =>
    showToast('Mockup: Export Excel Laporan (.xlsx)')
  );
  document.getElementById('railExportBtn')?.addEventListener('click', () =>
    showToast('Mockup: Export Excel (.xlsx)')
  );
  document.getElementById('exportDashBtn')?.addEventListener('click', () =>
    showToast('Mockup: Export Excel Ringkasan (.xlsx)')
  );

  // Login Preview Overlay & Role Simulation
  const loginOverlay = document.getElementById('loginOverlay');
  const openLoginBtn = document.getElementById('openLoginBtn');
  const mockLoginSubmit = document.getElementById('mockLoginSubmit');
  const mockLoginRole = document.getElementById('mockLoginRole');
  const userAvatar = document.getElementById('userAvatar');
  const userRoleLbl = document.getElementById('userRoleLbl');
  const userNameLbl = document.getElementById('userNameLbl');

  openLoginBtn?.addEventListener('click', () => {
    if (loginOverlay) loginOverlay.style.display = 'flex';
  });

  mockLoginSubmit?.addEventListener('click', () => {
    const role = mockLoginRole?.value || 'owner';
    const isOwner = role === 'owner';
    hideCost = !isOwner;
    if (toggleCostBtn) toggleCostBtn.textContent = hideCost ? 'Tampilkan Modal' : 'Sembunyikan Modal';
    document.querySelectorAll('.cost-sensitive').forEach((el) => {
      el.style.display = hideCost ? 'none' : '';
    });
    if (userAvatar) userAvatar.textContent = isOwner ? 'YT' : 'KS';
    if (userRoleLbl) userRoleLbl.textContent = isOwner ? 'Owner' : 'Kasir / Staf';
    if (userNameLbl) userNameLbl.textContent = isOwner ? 'Yosua' : 'Staf Toko';
    if (loginOverlay) loginOverlay.style.display = 'none';
    showToast(
      isOwner
        ? 'Masuk sebagai Owner (akses penuh)'
        : 'Masuk sebagai Kasir (modal & laba disembunyikan)'
    );
  });
})();
