(function () {
  const VIEW_META = {
    inventory: { title: 'Inventori Gudang' },
    'stock-in': { title: 'Barang Masuk' },
    'stock-out': { title: 'Barang Keluar' },
  };

  const navButtons = document.querySelectorAll('.nav-btn[data-view]');
  const panels = document.querySelectorAll('.view-panel');
  const pageTitle = document.getElementById('pageTitle');
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const toastEl = document.getElementById('mockupToast');

  let toastTimer = null;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function setSidebarOpen(isOpen) {
    if (!sidebar) return;
    sidebar.classList.toggle('open', isOpen);
    if (sidebarBackdrop) sidebarBackdrop.classList.toggle('open', isOpen);
    if (mobileMenuBtn) mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
  }

  function switchView(viewName) {
    if (!VIEW_META[viewName]) return;

    panels.forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${viewName}`);
    });

    navButtons.forEach((btn) => {
      const isActive = btn.dataset.view === viewName;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    if (pageTitle) pageTitle.textContent = VIEW_META[viewName].title;
    setSidebarOpen(false);
  }

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  if (mobileMenuBtn) {
    mobileMenuBtn.addEventListener('click', () => {
      setSidebarOpen(!sidebar.classList.contains('open'));
    });
  }

  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));
  }

  // Category & status dropdown filters + search
  const categoryFilter = document.getElementById('categoryFilter');
  const statusFilter = document.getElementById('statusFilter');
  const catalogSearch = document.getElementById('catalogSearch');
  const catalogBody = document.getElementById('catalogTableBody');

  function applyCatalogFilter() {
    if (!catalogBody) return;
    const activeCategory = categoryFilter ? categoryFilter.value : 'all';
    const activeStatus = statusFilter ? statusFilter.value : 'all';
    const query = (catalogSearch ? catalogSearch.value : '').trim().toLowerCase();
    const rows = Array.from(catalogBody.querySelectorAll('tr:not(.empty-state-row)'));
    let visibleCount = 0;

    rows.forEach((row) => {
      const cat = row.dataset.cat || '';
      const isLow = row.dataset.low === 'true';
      const rowText = row.textContent.toLowerCase();

      const matchesCategory = activeCategory === 'all' || cat === activeCategory;
      const matchesStatus =
        activeStatus === 'all' ||
        (activeStatus === 'low' ? isLow : !isLow);
      const matchesSearch = !query || rowText.includes(query);
      const isVisible = matchesCategory && matchesStatus && matchesSearch;

      row.style.display = isVisible ? '' : 'none';
      if (isVisible && !row.classList.contains('variant-row')) visibleCount += 1;
    });

    let emptyRow = catalogBody.querySelector('.empty-state-row');
    if (visibleCount === 0) {
      if (!emptyRow) {
        emptyRow = document.createElement('tr');
        emptyRow.className = 'empty-state-row';
        emptyRow.innerHTML =
          '<td colspan="8" class="empty-state-cell">Tidak ada furniture yang cocok dengan filter ini.</td>';
        catalogBody.appendChild(emptyRow);
      }
    } else if (emptyRow) {
      emptyRow.remove();
    }
  }

  if (categoryFilter) categoryFilter.addEventListener('change', applyCatalogFilter);
  if (statusFilter) statusFilter.addEventListener('change', applyCatalogFilter);
  if (catalogSearch) catalogSearch.addEventListener('input', applyCatalogFilter);

  // Density toggle
  const densityButtons = document.querySelectorAll('.density-btn');
  const inventoryTable = document.getElementById('inventoryTable');

  densityButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      densityButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (inventoryTable) {
        inventoryTable.classList.toggle('density-compact', btn.dataset.density === 'compact');
      }
    });
  });

  // Quick copy SKU
  document.querySelectorAll('.copy-sku-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sku = btn.dataset.copy;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(sku).catch(() => {});
      }
      showToast(`SKU ${sku} disalin`);
    });
  });

  // Contextual Movement Drawer (+ Masuk / - Keluar)
  const moveDrawer = document.getElementById('moveDrawer');
  const moveDrawerTitle = document.getElementById('moveDrawerTitle');
  const moveItemSelect = document.getElementById('move-item-select');
  const moveQtyInput = document.getElementById('move-qty');
  const moveReasonGroup = document.getElementById('moveReasonGroup');
  const movePartyLabel = document.getElementById('movePartyLabel');
  const movePartyInput = document.getElementById('move-party');
  const moveRefLabel = document.getElementById('moveRefLabel');
  const moveRefInput = document.getElementById('move-ref');
  const balanceFormula = document.getElementById('balanceFormula');
  const balanceResult = document.getElementById('balanceResult');
  const closeMoveDrawerBtn = document.getElementById('closeMoveDrawerBtn');
  const cancelMoveDrawerBtn = document.getElementById('cancelMoveDrawerBtn');
  const saveMoveDrawerBtn = document.getElementById('saveMoveDrawerBtn');

  let currentMoveType = 'in';

  function updateBalancePreview() {
    if (!moveItemSelect || !moveQtyInput || !balanceFormula || !balanceResult) return;
    const currentStock = parseInt(moveItemSelect.value, 10) || 0;
    const qty = Math.max(0, parseInt(moveQtyInput.value, 10) || 0);

    if (currentMoveType === 'in') {
      const next = currentStock + qty;
      balanceFormula.textContent = `Fisik ${currentStock} + ${qty}`;
      balanceResult.textContent = `Saldo baru: ${next}`;
      balanceResult.style.color = 'var(--green)';
    } else {
      const next = currentStock - qty;
      balanceFormula.textContent = `Fisik ${currentStock} - ${qty}`;
      balanceResult.textContent = next < 0 ? `Saldo kurang (${next})` : `Saldo baru: ${next}`;
      balanceResult.style.color = next < 0 ? 'var(--red)' : 'var(--ink)';
    }
  }

  function openMoveDrawer(type, sku) {
    currentMoveType = type === 'out' ? 'out' : 'in';

    if (moveDrawerTitle) {
      moveDrawerTitle.textContent = currentMoveType === 'in' ? 'Catat Barang Masuk' : 'Catat Barang Keluar';
    }
    if (moveReasonGroup) {
      moveReasonGroup.style.display = currentMoveType === 'out' ? 'flex' : 'none';
    }
    if (movePartyLabel && movePartyInput) {
      movePartyLabel.textContent = currentMoveType === 'in' ? 'Supplier / Pengrajin' : 'Tujuan / Pelanggan';
      movePartyInput.placeholder = currentMoveType === 'in' ? 'Workshop Kayu Jepara' : 'Ibu Sari — Pondok Indah';
    }
    if (moveRefLabel && moveRefInput) {
      moveRefLabel.textContent = currentMoveType === 'in' ? 'No. Surat Jalan' : 'No. DO / Nota';
      moveRefInput.placeholder = currentMoveType === 'in' ? 'SJ-2026-090' : 'DO-313';
    }

    if (sku && moveItemSelect) {
      const match = Array.from(moveItemSelect.options).find((opt) => opt.dataset.sku === sku);
      if (match) moveItemSelect.value = match.value;
    }

    updateBalancePreview();
    if (moveDrawer) {
      moveDrawer.classList.add('open');
      if (moveQtyInput) setTimeout(() => moveQtyInput.focus(), 50);
    }
  }

  function closeMoveDrawer() {
    if (moveDrawer) moveDrawer.classList.remove('open');
  }

  document.querySelectorAll('[data-move]').forEach((btn) => {
    btn.addEventListener('click', () => openMoveDrawer(btn.dataset.move, btn.dataset.sku));
  });

  document.querySelectorAll('[data-move-global]').forEach((btn) => {
    btn.addEventListener('click', () => openMoveDrawer(btn.dataset.moveGlobal));
  });

  if (moveItemSelect) moveItemSelect.addEventListener('change', updateBalancePreview);
  if (moveQtyInput) moveQtyInput.addEventListener('input', updateBalancePreview);
  if (closeMoveDrawerBtn) closeMoveDrawerBtn.addEventListener('click', closeMoveDrawer);
  if (cancelMoveDrawerBtn) cancelMoveDrawerBtn.addEventListener('click', closeMoveDrawer);
  if (saveMoveDrawerBtn) {
    saveMoveDrawerBtn.addEventListener('click', () => {
      closeMoveDrawer();
      showToast(
        currentMoveType === 'in'
          ? 'Mockup: Barang masuk dicatat (preview statis)'
          : 'Mockup: Barang keluar dicatat (preview statis)'
      );
    });
  }
  if (moveDrawer) {
    moveDrawer.addEventListener('click', (e) => {
      if (e.target === moveDrawer) closeMoveDrawer();
    });
  }

  // Input Barang Drawer
  const inputDrawer = document.getElementById('inputDrawer');
  const openDrawerBtn = document.getElementById('openInputDrawerBtn');
  const closeDrawerBtn = document.getElementById('closeInputDrawerBtn');
  const cancelDrawerBtn = document.getElementById('cancelInputDrawerBtn');
  const saveDrawerBtn = document.getElementById('saveMockDrawerBtn');

  function setInputDrawerOpen(isOpen) {
    if (!inputDrawer) return;
    inputDrawer.classList.toggle('open', isOpen);
    if (isOpen) {
      const firstInput = inputDrawer.querySelector('input, select');
      if (firstInput) setTimeout(() => firstInput.focus(), 50);
    }
  }

  if (openDrawerBtn) openDrawerBtn.addEventListener('click', () => setInputDrawerOpen(true));
  if (closeDrawerBtn) closeDrawerBtn.addEventListener('click', () => setInputDrawerOpen(false));
  if (cancelDrawerBtn) cancelDrawerBtn.addEventListener('click', () => setInputDrawerOpen(false));
  if (saveDrawerBtn) {
    saveDrawerBtn.addEventListener('click', () => {
      setInputDrawerOpen(false);
      showToast('Mockup: Barang baru disimpan (preview statis)');
    });
  }
  if (inputDrawer) {
    inputDrawer.addEventListener('click', (e) => {
      if (e.target === inputDrawer) setInputDrawerOpen(false);
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (moveDrawer && moveDrawer.classList.contains('open')) {
        closeMoveDrawer();
      } else if (inputDrawer && inputDrawer.classList.contains('open')) {
        setInputDrawerOpen(false);
      } else if (sidebar && sidebar.classList.contains('open')) {
        setSidebarOpen(false);
      }
    }
  });
})();
