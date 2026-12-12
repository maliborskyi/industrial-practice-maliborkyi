(() => {
  'use strict';

  const FALLBACK_EUR_RATE = 44.85;
  const BOT_USERNAME = 'padana_pcc_bot';
  const STORAGE_KEYS = {
    COMPARE: 'pcc_compare',
    CART: 'pcc_cart',
    EUR_RATE: 'pcc_eur_rate'
  };

  const $ = (s, r = document) => r.querySelector(s);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(text, cls, action) {
    const btn = el('button', cls, text);
    btn.type = 'button';
    if (action) btn.addEventListener('click', action);
    return btn;
  }

  // Резервний набір даних (якщо відкрити index.html напряму з папки без Live Server)
  const FALLBACK_COMPOUNDS = [
    {
      id: 'ci-7139',
      name: 'DANVIL® CI 7139',
      polymer: 'PVC',
      polymerLabel: 'Пластифікований ПВХ',
      industry: 'cable',
      industryLabel: 'Кабельна',
      shoreA: 78,
      density: 1.34,
      priceEur: 1.85,
      frostResistant: false,
      process: 'Екструзія',
      temp: '165–185 °C',
      image: 'assets/images/granules-black.webp',
      description: 'ПВХ-композиція для екструзії ізоляції кабелів і проводів (аналог європейської марки TI-2).'
    },
    {
      id: 'csa-ls',
      name: 'DANVIL® CSA-LS',
      polymer: 'PVC-LS',
      polymerLabel: 'Вогнестійкий ПВХ (LS)',
      industry: 'cable',
      industryLabel: 'Кабельна (LS)',
      shoreA: 80,
      density: 1.44,
      priceEur: 2.35,
      frostResistant: false,
      process: 'Екструзія',
      temp: '165–185 °C',
      image: 'assets/images/granules-green.webp',
      description: 'Оболонка кабелів із пониженою пожежною небезпекою та низьким газо- і димовиділенням (Low Smoke), стійка до УФ.'
    },
    {
      id: 'sse-3327',
      name: 'DANVIL® SSE 3327',
      polymer: 'PVC-Foam',
      polymerLabel: 'Спінений ПВХ',
      industry: 'footwear',
      industryLabel: 'Взуттєва',
      shoreA: 52,
      density: 0.92,
      priceEur: 2.30,
      frostResistant: true,
      process: 'Лиття під тиском',
      temp: '160–180 °C',
      image: 'assets/images/granules-foamed.webp',
      description: 'Композиція для лиття «супер»-спіненої легкої підошви взуття (повноцінний аналог спіненого поліуретану).'
    },
    {
      id: 'rpp-5126',
      name: 'DANVIL® RPP 5126',
      polymer: 'Rigid-PVC',
      polymerLabel: 'Жорсткий ПВХ',
      industry: 'construction',
      industryLabel: 'Будівельна',
      shoreA: 90,
      density: 1.42,
      priceEur: 1.75,
      frostResistant: false,
      process: 'Екструзія',
      temp: '175–195 °C',
      image: 'assets/images/granules-gray.webp',
      description: 'Непластифікована композиція ПВХ для виробництва електричної гофрованої трубки міцністю 320 Н.'
    },
    {
      id: 'mg-e-80-a',
      name: 'DANVIL® MG E 80 A',
      polymer: 'Medical-PVC',
      polymerLabel: 'Медичний ПВХ',
      industry: 'medical',
      industryLabel: 'Медична',
      shoreA: 80,
      density: 1.23,
      priceEur: 3.05,
      frostResistant: false,
      process: 'Екструзія',
      temp: '170–190 °C',
      image: 'assets/images/granules-medical.webp',
      description: 'Композиція для екструзії прозорих трубок — комплектуючих одноразових інфузійних і трансфузійних пристроїв.'
    },
    {
      id: 'agrilak-10',
      name: 'ПВХ плівка «Агрілак» (1.0 мм)',
      polymer: 'PVC-Film',
      polymerLabel: 'Гідроізоляційна плівка',
      industry: 'films',
      industryLabel: 'Гідроізоляція',
      shoreA: 78,
      density: 1.34,
      priceEur: 3.40,
      frostResistant: true,
      process: 'Рулон 25 м (шир. 4–8 м)',
      temp: 'Морозостійкість -40 °C',
      image: 'assets/images/tape-geomembrane.webp',
      description: 'УФ-стабілізована гідроізоляційна геомембрана (Ca-Zn стабілізатори, без свинцю і барію) для басейнів і штучних озер.'
    }
  ];

  const state = {
    compounds: [],
    eurRate: FALLBACK_EUR_RATE,
    samples: {}, // { [id]: qty }
    compareList: [],
    filters: {
      search: '',
      polymers: new Set(['PVC', 'PVC-LS', 'Rigid-PVC', 'PVC-Foam', 'Medical-PVC', 'PVC-Film']),
      frostOnly: false,
      industry: 'all',
      targetShore: null
    }
  };

  function findCompound(id) {
    return state.compounds.find((item) => item.id === id) || null;
  }

  function formatInt(num) {
    return Math.round(num).toLocaleString('uk-UA');
  }

  function formatGradeCount(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return `Показано: ${count} марка`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `Показано: ${count} марки`;
    return `Показано: ${count} марок`;
  }

  /* localStorage (Порівняння та Зразки) */
  function loadPersistedState() {
    try {
      const savedCompare = JSON.parse(localStorage.getItem(STORAGE_KEYS.COMPARE) || '[]');
      state.compareList = Array.isArray(savedCompare) ? savedCompare.slice(0, 3) : [];
    } catch {
      state.compareList = [];
    }

    try {
      const savedSamples = JSON.parse(localStorage.getItem(STORAGE_KEYS.CART) || '{}');
      state.samples = savedSamples && typeof savedSamples === 'object' && !Array.isArray(savedSamples)
        ? savedSamples
        : {};
    } catch {
      state.samples = {};
    }
  }

  function saveCompare() {
    localStorage.setItem(STORAGE_KEYS.COMPARE, JSON.stringify(state.compareList));
    updateCompareUI();
  }

  function saveSamples() {
    localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(state.samples));
    updateSamplesUI();
  }

  /* API НБУ (Курс EUR) */
  function renderEurBadges() {
    const text = `EUR: ${state.eurRate.toFixed(2)} ₴`;
    document.querySelectorAll('#eurRateBadge, .currency-badge').forEach((badge) => {
      badge.textContent = text;
    });
  }

  async function initEurRate() {
    const cachedRate = Number(sessionStorage.getItem(STORAGE_KEYS.EUR_RATE));
    if (cachedRate > 0) {
      state.eurRate = cachedRate;
      renderEurBadges();
    }

    try {
      const res = await fetch('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=EUR&json');
      if (!res.ok) throw new Error('NBU API error');
      const data = await res.json();
      const rate = Number(data?.[0]?.rate);
      if (rate > 0) {
        state.eurRate = rate;
        sessionStorage.setItem(STORAGE_KEYS.EUR_RATE, String(rate));
        renderEurBadges();
        applyFilters();
        updateCalculator();
      }
    } catch {
      renderEurBadges();
    }
  }

  /* Універсальне модальне вікно <dialog> */
  function openDialog(title, tag, content, opener = document.activeElement) {
    const dialog = el('dialog', 'pcc-dialog');
    const body = el('div', 'dialog-body');
    const head = el('div', 'modal-header');
    const titleBox = el('div');

    if (tag) titleBox.append(el('span', 'tag tag-polymer', tag));
    titleBox.append(el('h3', '', title));

    const closeBtn = button('✕', 'btn-ghost modal-close', () => dialog.close());
    closeBtn.setAttribute('aria-label', 'Закрити');

    head.append(titleBox, closeBtn);
    body.append(head, content);
    dialog.append(body);
    document.body.append(dialog);

    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });

    dialog.addEventListener('close', () => {
      dialog.remove();
      if (opener?.isConnected) opener.focus();
    }, { once: true });

    dialog.showModal();
    return dialog;
  }

  function goToCalculator(id) {
    const select = $('#calcCompound');
    if (select && findCompound(id)) {
      select.value = id;
      updateCalculator();
    }
    $('#calculator')?.scrollIntoView({ behavior: 'smooth' });
  }


  /* 1. Бургер-меню */
  const burgerBtn = $('#burgerBtn');
  const navMenu = $('#navMenu');
  if (burgerBtn && navMenu) {
    burgerBtn.addEventListener('click', () => {
      const open = navMenu.classList.toggle('is-open');
      burgerBtn.setAttribute('aria-expanded', String(open));
    });

    navMenu.addEventListener('click', (e) => {
      if (e.target.closest('.nav-link')) {
        navMenu.classList.remove('is-open');
        burgerBtn.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.main-header') && navMenu.classList.contains('is-open')) {
        navMenu.classList.remove('is-open');
        burgerBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }


  /* 2. Модальне вікно «Деталі» */
  function openTdsModal(id) {
    const item = findCompound(id);
    if (!item) return;

    const wrap = el('div');
    wrap.append(el('p', 'modal-desc', item.description));

    const priceUah = (item.priceEur * state.eurRate).toFixed(2);
    const list = el('ul', 'product-specs modal-specs');
    [
      ['Тип композиції', item.polymerLabel],
      ['Твердість за Шором', `${item.shoreA} Shore A`],
      ['Щільність', `${item.density.toFixed(2)} г/см³`],
      ['Метод переробки', item.process],
      ['Температура переробки', item.temp],
      ['Морозостійкість', item.frostResistant ? 'Так (до -40 °C)' : 'Стандартна'],
      ['Орієнтовна ціна', `${item.priceEur.toFixed(2)} € / ${priceUah} ₴ за кг`],
      ['Сертифікація', 'RoHS & REACH (EU)']
    ].forEach(([label, val]) => {
      const li = el('li');
      li.append(el('span', '', label), el('strong', 'mono', val));
      list.append(li);
    });
    wrap.append(list);

    const footer = el('div', 'modal-footer');
    const dialog = openDialog(item.name, item.industryLabel, wrap);

    footer.append(
      button('Додати зразок (25 кг)', 'btn-outline', () => {
        addSample(id);
        dialog.close();
      }),
      button('Розрахувати партію', 'btn-primary', () => {
        dialog.close();
        goToCalculator(id);
      })
    );
    wrap.append(footer);
  }


  /* 3. Кошик зразків (25 кг) */
const cartCountEl = $('#cartCount');

  function getSampleButtonText(id) {
    const qty = Number(state.samples[id] || 0);
    return qty > 0 ? `+ Ще 25 кг (у кошику: ${qty})` : '+ Зразок 25 кг';
  }

  function updateSamplesUI() {
    if (cartCountEl) {
      const total = Object.values(state.samples).reduce((sum, n) => sum + Number(n || 0), 0);
      cartCountEl.textContent = String(total);
    }

    document.querySelectorAll('[data-sample]').forEach((btn) => {
      if (btn.dataset.flashing === '1') return;
      btn.textContent = getSampleButtonText(btn.dataset.sample);
    });
  }

  function addSample(id, btn = null) {
    if (!findCompound(id)) return;
    const nextQty = (state.samples[id] || 0) + 1;
    state.samples[id] = nextQty;
    saveSamples();

    if (btn) {
      btn.dataset.flashing = '1';
      btn.textContent = `✓ Додано (разом: ${nextQty} × 25 кг)`;
      setTimeout(() => {
        delete btn.dataset.flashing;
        btn.textContent = getSampleButtonText(id);
      }, 1000);
    }
  }

  function openSamplesModal() {
    const wrap = el('div');
    const listBox = el('div');
    const footer = el('div', 'modal-footer');
    let dialog;

    function render() {
      listBox.replaceChildren();
      footer.replaceChildren();
      const entries = Object.entries(state.samples).filter(([id, qty]) => findCompound(id) && qty > 0);

      if (!entries.length) {
        listBox.append(el('p', 'modal-desc', 'Список зразків порожній. Додайте мішки по 25 кг із каталогу.'));
        footer.append(button('Закрити', 'btn-primary', () => dialog.close()));
        return;
      }

      let totalBags = 0;
      let totalEur = 0;

      entries.forEach(([id, qty]) => {
        const item = findCompound(id);
        totalBags += qty;
        totalEur += qty * 25 * item.priceEur;

        const row = el('div', 'sample-row');
        const info = el('div');
        info.append(
          el('strong', '', item.name),
          el('div', 'muted mono', `${qty} міш. × 25 кг = ${qty * 25} кг • ${(qty * 25 * item.priceEur).toFixed(2)} €`)
        );

        const controls = el('div', 'sample-qty');
        controls.append(
          button('−', 'qty-btn', () => {
            if (state.samples[id] <= 1) delete state.samples[id];
            else state.samples[id] -= 1;
            saveSamples();
            render();
          }),
          el('strong', 'mono', String(qty)),
          button('+', 'qty-btn', () => {
            state.samples[id] += 1;
            saveSamples();
            render();
          })
        );

        row.append(info, controls);
        listBox.append(row);
      });

      const totalBox = el('div', 'perk-box');
      totalBox.style.marginTop = '12px';
      totalBox.textContent = `Разом: ${totalBags} міш. (${totalBags * 25} кг) • ${totalEur.toFixed(2)} € / ${formatInt(totalEur * state.eurRate)} ₴`;
      listBox.append(totalBox);

      const payload = 'sample_' + entries.map(([id, qty]) => `${id}x${qty}`).join('_');
      const tgLink = el('a', 'btn-primary', 'Оформити у Telegram');
      tgLink.href = `https://t.me/${BOT_USERNAME}?start=${encodeURIComponent(payload)}`;
      tgLink.target = '_blank';
      tgLink.rel = 'noopener';

      footer.append(
        button('Очистити', 'btn-outline', () => {
          state.samples = {};
          saveSamples();
          dialog.close();
        }),
        tgLink
      );
    }

    render();
    wrap.append(listBox, footer);
    dialog = openDialog('Обрані зразки (25 кг)', 'Тестові зразки', wrap);
  }

  $('#openCartBtn')?.addEventListener('click', openSamplesModal);


  /* 4. Порівняння марок (до 3 штук) */
  const compareCountEl = $('#compareCount');

  function updateCompareUI() {
    if (compareCountEl) compareCountEl.textContent = String(state.compareList.length);

    document.querySelectorAll('[data-compare]').forEach((btn) => {
      const active = state.compareList.includes(btn.dataset.compare);
      btn.classList.toggle('btn-primary', active);
      btn.classList.toggle('btn-outline', !active);
      btn.innerHTML = `<svg class="icon"><use href="assets/images/icons/sprite.svg#icon-scale"></use></svg> ${active ? 'У порівнянні' : 'Порівняти'}`;
    });
  }

  function toggleCompare(id) {
    if (!findCompound(id)) return;
    if (state.compareList.includes(id)) {
      state.compareList = state.compareList.filter((x) => x !== id);
    } else if (state.compareList.length < 3) {
      state.compareList.push(id);
    } else {
      alert('Для порівняння можна обрати максимум 3 марки.');
      return;
    }
    saveCompare();
  }

  function openCompareModal() {
    const wrap = el('div');
    const tableBox = el('div');
    tableBox.style.overflowX = 'auto';
    const footer = el('div', 'modal-footer');
    let dialog;

    function render() {
      tableBox.replaceChildren();
      const items = state.compareList.map(findCompound).filter(Boolean);

      if (!items.length) {
        tableBox.append(el('p', 'modal-desc', 'Оберіть до 3 марок у каталозі кнопкою «Порівняти».'));
        return;
      }

      const table = el('table', 'compare-table');
      const thead = el('thead');
      const headRow = el('tr');
      headRow.append(el('th', '', 'Параметр'));

      items.forEach((item) => {
        const th = el('th');
        th.append(
          el('div', '', item.name),
          button('Прибрати', 'btn-ghost', () => {
            state.compareList = state.compareList.filter((x) => x !== item.id);
            saveCompare();
            if (!state.compareList.length) {
              dialog.close();
            } else {
              render();
            }
          })
        );
        headRow.append(th);
      });
      thead.append(headRow);

      const tbody = el('tbody');
      [
        ['Тип композиції', (i) => i.polymerLabel],
        ['Галузь', (i) => i.industryLabel],
        ['Твердість', (i) => `${i.shoreA} Shore A`],
        ['Щільність', (i) => `${i.density.toFixed(2)} г/см³`],
        ['Переробка', (i) => i.process],
        ['Температура', (i) => i.temp],
        ['Морозостійкість', (i) => (i.frostResistant ? 'Так (-40 °C)' : 'Стандарт')],
        ['Ціна за 1 кг', (i) => `${i.priceEur.toFixed(2)} € (${(i.priceEur * state.eurRate).toFixed(1)} ₴)`]
      ].forEach(([label, getter]) => {
        const tr = el('tr');
        tr.append(el('td', '', label));
        items.forEach((item) => tr.append(el('td', '', getter(item))));
        tbody.append(tr);
      });

      table.append(thead, tbody);
      tableBox.append(table);
    }

    render();
    wrap.append(tableBox, footer);
    dialog = openDialog('Порівняння марок (до 3)', 'Порівняння', wrap);

    footer.append(
      button('Очистити', 'btn-outline', () => {
        state.compareList = [];
        saveCompare();
        dialog.close();
      }),
      button('Закрити', 'btn-primary', () => dialog.close())
    );
  }

  $('#openCompareBtn')?.addEventListener('click', openCompareModal);


  /* 5. Каталог, фільтри та Smart-підбір */
  function renderCatalog(list) {
    const grid = $('#productsGrid');
    const countEl = $('#resultsCount');
    const emptyState = $('#emptyState');
    if (!grid) return;

    if (countEl) {
      let countText = formatGradeCount(list.length);
      if (state.filters.targetShore !== null) {
        countText += ` (твердість ${state.filters.targetShore} ±10 Shore A)`;
      }
      countEl.textContent = countText;
    }

    grid.replaceChildren();

    if (!list.length) {
      if (emptyState) emptyState.hidden = false;
      return;
    }

    if (emptyState) emptyState.hidden = true;

    list.forEach((item) => {
      const card = el('div', 'product-card');
      const priceUah = (item.priceEur * state.eurRate).toFixed(1);
      const isCompared = state.compareList.includes(item.id);

      card.innerHTML = `
        <div class="product-img-wrap">
          <img src="${item.image}" alt="${item.name}" class="product-img" loading="lazy">
          ${item.frostResistant ? '<span class="frost-badge mono">-40°C</span>' : ''}
        </div>
        <div class="product-info">
          <div class="product-tags">
            <span class="tag tag-polymer">${item.polymer}</span>
            <span class="tag">${item.industryLabel}</span>
            <button type="button" class="tag-tds-btn" data-tds="${item.id}">
              <svg class="icon"><use href="assets/images/icons/sprite.svg#icon-file"></use></svg>
              Деталі
            </button>
          </div>
          <h3 class="product-title">${item.name}</h3>
          <ul class="product-specs">
            <li><span>Твердість</span> <strong class="mono">${item.shoreA} Shore A</strong></li>
            <li><span>Щільність</span> <strong class="mono">${item.density.toFixed(2)} г/см³</strong></li>
            <li><span>Ціна / кг</span> <strong class="mono">${item.priceEur.toFixed(2)} € / ${priceUah} ₴</strong></li>
          </ul>
          <div class="card-actions">
            <button type="button" class="${isCompared ? 'btn-primary' : 'btn-outline'} btn-sm" data-compare="${item.id}">
              <svg class="icon"><use href="assets/images/icons/sprite.svg#icon-scale"></use></svg>
              ${isCompared ? 'У порівнянні' : 'Порівняти'}
            </button>
            <button type="button" class="btn-outline btn-sm" data-calc="${item.id}">
              <svg class="icon"><use href="assets/images/icons/sprite.svg#icon-calc"></use></svg>
              Рахувати
            </button>
          </div>
          <button type="button" class="btn-dark btn-full" data-sample="${item.id}">${getSampleButtonText(item.id)}</button>
        </div>
      `;

      grid.append(card);
    });
  }

  function applyFilters() {
    const { search, polymers, frostOnly, industry, targetShore } = state.filters;

    const filtered = state.compounds.filter((item) => {
      if (!polymers.has(item.polymer)) return false;
      if (frostOnly && !item.frostResistant) return false;
      if (industry !== 'all' && item.industry !== industry) return false;
      if (targetShore !== null && Math.abs(item.shoreA - targetShore) > 10) return false;

      if (search) {
        const text = `${item.name} ${item.description} ${item.polymerLabel} ${item.industryLabel}`.toLowerCase();
        if (!text.includes(search)) return false;
      }

      return true;
    });

    renderCatalog(filtered);
  }

  function resetAllFilters() {
    state.filters.search = '';
    state.filters.frostOnly = false;
    state.filters.industry = 'all';
    state.filters.targetShore = null;
    state.filters.polymers.clear();

    const searchInput = $('#searchInput');
    if (searchInput) searchInput.value = '';

    const frostFilter = $('#frostFilter');
    if (frostFilter) frostFilter.checked = false;

    document.querySelectorAll('.polymer-filter').forEach((cb) => {
      cb.checked = true;
      state.filters.polymers.add(cb.value);
    });

    if ($('#cfgIndustry')) $('#cfgIndustry').value = 'all';
    if ($('#cfgPolymer')) $('#cfgPolymer').value = 'all';
    if ($('#cfgShore')) $('#cfgShore').value = '75';
    if ($('#shoreValue')) $('#shoreValue').textContent = '75';

    applyFilters();
  }

  // Події фільтрів сайдбару
  $('#searchInput')?.addEventListener('input', (e) => {
    state.filters.search = e.target.value.trim().toLowerCase();
    applyFilters();
  });

  document.querySelectorAll('.polymer-filter').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.filters.polymers.clear();
      document.querySelectorAll('.polymer-filter:checked').forEach((checked) => {
        state.filters.polymers.add(checked.value);
      });
      applyFilters();
    });
  });

  $('#frostFilter')?.addEventListener('change', (e) => {
    state.filters.frostOnly = e.target.checked;
    applyFilters();
  });

  $('#resetFiltersBtn')?.addEventListener('click', resetAllFilters);
  $('#emptyResetBtn')?.addEventListener('click', resetAllFilters);

  // Події Smart-підбору
  const cfgShore = $('#cfgShore');
  const shoreValue = $('#shoreValue');
  if (cfgShore && shoreValue) {
    cfgShore.addEventListener('input', () => {
      shoreValue.textContent = cfgShore.value;
    });
  }

  $('#applyConfigBtn')?.addEventListener('click', () => {
    const selectedIndustry = $('#cfgIndustry')?.value || 'all';
    const selectedPolymer = $('#cfgPolymer')?.value || 'all';
    const selectedShore = cfgShore ? Number(cfgShore.value) : 75;

    state.filters.industry = selectedIndustry;
    state.filters.targetShore = selectedShore;
    state.filters.search = '';
    if ($('#searchInput')) $('#searchInput').value = '';

    state.filters.polymers.clear();
    document.querySelectorAll('.polymer-filter').forEach((cb) => {
      const checked = selectedPolymer === 'all' || cb.value === selectedPolymer;
      cb.checked = checked;
      if (checked) state.filters.polymers.add(cb.value);
    });

    applyFilters();
    $('#catalog')?.scrollIntoView({ behavior: 'smooth' });
  });

  $('#productsGrid')?.addEventListener('click', (e) => {
    const tdsBtn = e.target.closest('[data-tds]');
    if (tdsBtn) return openTdsModal(tdsBtn.dataset.tds);

    const compareBtn = e.target.closest('[data-compare]');
    if (compareBtn) return toggleCompare(compareBtn.dataset.compare);

    const calcBtn = e.target.closest('[data-calc]');
    if (calcBtn) return goToCalculator(calcBtn.dataset.calc);

    const sampleBtn = e.target.closest('[data-sample]');
    if (sampleBtn) return addSample(sampleBtn.dataset.sample, sampleBtn);
  });


  /* 6. Калькулятор партії та доставки */
  function populateCalculatorSelect() {
    const select = $('#calcCompound');
    if (!select) return;

    select.replaceChildren();
    state.compounds.forEach((item) => {
      const opt = el('option', '', `${item.name} (${item.priceEur.toFixed(2)} €/кг)`);
      opt.value = item.id;
      select.append(opt);
    });

    const preselectedId = new URLSearchParams(window.location.search).get('compound');
    if (preselectedId && findCompound(preselectedId)) {
      select.value = preselectedId;
    }
  }

  function updateCalculator() {
    const select = $('#calcCompound');
    const weightInput = $('#calcWeight');
    const qtyInput = $('#calcQty');
    if (!select || !weightInput || !qtyInput) return;

    const item = findCompound(select.value) || state.compounds[0];
    if (!item) return;

    const weightGrams = Math.max(1, Number(weightInput.value) || 0);
    const qty = Math.max(1, Number(qtyInput.value) || 0);
    const totalKg = Math.ceil((weightGrams * qty) / 1000);

    const packaging = $('#calcPackaging')?.value || 'sack-25';
    const packIconUse = $('#packIcon use');
    if (packaging === 'bigbag-1000') {
      const bags = Math.ceil(totalKg / 1000);
      if ($('#resPacks')) $('#resPacks').textContent = `${bags} біг-бегів (по 1 000 кг)`;
      if (packIconUse) packIconUse.setAttribute('href', 'assets/images/icons/sprite.svg#icon-bigbag');
    } else {
      const sacks = Math.ceil(totalKg / 25);
      if ($('#resPacks')) $('#resPacks').textContent = `${sacks} мішків (по 25 кг)`;
      if (packIconUse) packIconUse.setAttribute('href', 'assets/images/icons/sprite.svg#icon-sack-25');
    }

    const deliveryType = $('#calcDelivery')?.value || 'customer-transport';
    let deliveryUah = 0;
    let deliveryLabel = 'Самовивіз';

    if (deliveryType === 'pcc-transport') {
      deliveryUah = totalKg >= 10000 ? 0 : Math.round(1500 + totalKg * 1.8);
      deliveryLabel = deliveryUah === 0 ? 'Транспорт PCC (0 ₴ від 10 т)' : `Транспорт PCC (~${formatInt(deliveryUah)} ₴)`;
    } else if (deliveryType === 'logistics-partners') {
      deliveryUah = Math.max(800, Math.round(totalKg * 2.4));
      deliveryLabel = `Логістичні партнери (~${formatInt(deliveryUah)} ₴)`;
    }

    const totalEur = totalKg * item.priceEur;
    const totalUah = totalEur * state.eurRate + deliveryUah;

    if ($('#resKg')) $('#resKg').textContent = `${formatInt(totalKg)} кг`;
    if ($('#resDelivery')) $('#resDelivery').textContent = deliveryLabel;
    if ($('#resTotal')) $('#resTotal').textContent = `${formatInt(totalEur)} € / ${formatInt(totalUah)} ₴`;

    const tgOrderLink = $('#tgOrderLink');
    if (tgOrderLink) {
      const payload = `calc_${item.id}_${totalKg}_${packaging}_${deliveryType}`;
      tgOrderLink.href = `https://t.me/${BOT_USERNAME}?start=${encodeURIComponent(payload)}`;
      tgOrderLink.target = '_blank';
      tgOrderLink.rel = 'noopener';
    }
  }

  ['calcCompound', 'calcWeight', 'calcQty', 'calcPackaging', 'calcDelivery'].forEach((id) => {
    const node = document.getElementById(id);
    if (node) {
      node.addEventListener('input', updateCalculator);
      node.addEventListener('change', updateCalculator);
    }
  });

  $('#copyCalcBtn')?.addEventListener('click', async () => {
    const item = findCompound($('#calcCompound')?.value);
    const text = [
      'Розрахунок партії Padana Chemical Compounds (PCC)',
      `Марка: ${item ? item.name : ''}`,
      `Потрібно сировини: ${$('#resKg')?.textContent || ''}`,
      `Фасування: ${$('#resPacks')?.textContent || ''}`,
      `Доставка: ${$('#resDelivery')?.textContent || ''}`,
      `Орієнтовна сума: ${$('#resTotal')?.textContent || ''}`
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      const span = $('#copyCalcBtn span');
      if (span) {
        span.textContent = '✓ Скопійовано';
        setTimeout(() => {
          span.textContent = 'Копіювати';
        }, 2000);
      }
    } catch {
      alert(text);
    }
  });

  const presetButtons = document.querySelectorAll('[data-preset-kg]');
  presetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetKg = Number(btn.dataset.presetKg);
      const weightInput = $('#calcWeight');
      const qtyInput = $('#calcQty');
      const packSelect = $('#calcPackaging');
      if (!weightInput || !qtyInput || !targetKg) return;

      const weightGrams = Math.max(1, Number(weightInput.value) || 250);
      qtyInput.value = String(Math.max(1, Math.round((targetKg * 1000) / weightGrams)));

      if (packSelect) {
        packSelect.value = targetKg >= 1000 ? 'bigbag-1000' : 'sack-25';
      }

      presetButtons.forEach((b) => {
        b.classList.toggle('btn-primary', b === btn);
        b.classList.toggle('btn-outline', b !== btn);
      });

      updateCalculator();
    });
  });

  ['calcWeight', 'calcQty'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => {
      presetButtons.forEach((b) => {
        b.classList.remove('btn-primary');
        b.classList.add('btn-outline');
      });
    });
  });

  $('#copyAddressBtn')?.addEventListener('click', async () => {
    const addressText =
      'ТОВ «Падана Кемікал Компаундс» (PCC) — Виробництво та склад: 77422, Україна, Івано-Франківська обл., Тисменицький р-н, с. Ямниця, вул. Галицька, 58А';
    try {
      await navigator.clipboard.writeText(addressText);
      const span = $('#copyAddressBtn span');
      if (span) {
        span.textContent = '✓ Адресу скопійовано';
        setTimeout(() => {
          span.textContent = 'Скопіювати адресу складу';
        }, 2000);
      }
    } catch {
      alert(addressText);
    }
  });

  /* Ініціалізація */
  async function init() {
    loadPersistedState();
    updateSamplesUI();
    updateCompareUI();

    try {
      const res = await fetch('assets/data/compounds.json');
      if (!res.ok) throw new Error('HTTP error');
      state.compounds = await res.json();
    } catch {
      state.compounds = FALLBACK_COMPOUNDS;
    }

    populateCalculatorSelect();
    applyFilters();
    updateCalculator();
    if (window.location.hash === '#calculator' && new URLSearchParams(window.location.search).has('compound')) {
      $('#calculator')?.scrollIntoView({ behavior: 'smooth' });
    }
    updateCompareUI();
    await initEurRate();
  }

  init();
})();