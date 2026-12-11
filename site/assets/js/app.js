(() => {
  'use strict';

  const EUR_RATE = 44.85;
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

  let compounds = [];
  let samples = {};
  let compareList = [];

  function findCompound(id) {
    return compounds.find((item) => item.id === id);
  }

  // Універсальне модальне вікно на базі <dialog>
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
    if (select && findCompound(id)) select.value = id;
    $('#calculator')?.scrollIntoView({ behavior: 'smooth' });
  }

  // 1. Бургер-меню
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

  // 2. Відображення значення повзунка твердості
  const cfgShore = $('#cfgShore');
  const shoreValue = $('#shoreValue');
  if (cfgShore && shoreValue) {
    cfgShore.addEventListener('input', () => {
      shoreValue.textContent = cfgShore.value;
    });
  }

  // 3. Модальне вікно «Деталі»
  function openTdsModal(id) {
    const item = findCompound(id);
    if (!item) return;

    const wrap = el('div');
    wrap.append(el('p', 'modal-desc', item.description));

    const list = el('ul', 'product-specs modal-specs');
    [
      ['Тип композиції', item.polymerLabel],
      ['Твердість за Шором', `${item.shoreA} Shore A`],
      ['Щільність', `${item.density.toFixed(2)} г/см³`],
      ['Метод переробки', item.process],
      ['Температура переробки', item.temp],
      ['Морозостійкість', item.frostResistant ? 'Так (до -40 °C)' : 'Стандартна'],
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

  // 4. Зразки 25 кг
  const cartCountEl = $('#cartCount');
  function updateSamplesCount() {
    if (!cartCountEl) return;
    const total = Object.values(samples).reduce((sum, n) => sum + n, 0);
    cartCountEl.textContent = String(total);
  }

  function addSample(id) {
    if (!findCompound(id)) return;
    samples[id] = (samples[id] || 0) + 1;
    updateSamplesCount();
  }

  function openSamplesModal() {
    const wrap = el('div');
    const listBox = el('div');
    const footer = el('div', 'modal-footer');
    let dialog;

    function render() {
      listBox.replaceChildren();
      const entries = Object.entries(samples).filter(([id]) => findCompound(id));

      if (!entries.length) {
        listBox.append(el('p', 'modal-desc', 'Список зразків порожній.'));
        return;
      }

      let totalBags = 0;
      entries.forEach(([id, qty]) => {
        const item = findCompound(id);
        totalBags += qty;

        const row = el('div', 'sample-row');
        const info = el('div');
        info.append(
          el('strong', '', item.name),
          el('div', 'muted mono', `${qty} міш. × 25 кг = ${qty * 25} кг`)
        );

        const controls = el('div', 'sample-qty');
        controls.append(
          button('−', 'qty-btn', () => {
            if (samples[id] <= 1) delete samples[id];
            else samples[id] -= 1;
            updateSamplesCount();
            render();
          }),
          el('strong', 'mono', String(qty)),
          button('+', 'qty-btn', () => {
            samples[id] += 1;
            updateSamplesCount();
            render();
          })
        );

        row.append(info, controls);
        listBox.append(row);
      });

      const totalBox = el('div', 'perk-box');
      totalBox.style.marginTop = '12px';
      totalBox.textContent = `Разом: ${totalBags} міш. (${totalBags * 25} кг)`;
      listBox.append(totalBox);
    }

    render();
    wrap.append(listBox, footer);
    dialog = openDialog('Обрані зразки (25 кг)', 'Тестові зразки', wrap);

    footer.append(
      button('Очистити', 'btn-outline', () => {
        samples = {};
        updateSamplesCount();
        render();
      }),
      button('До калькулятора', 'btn-primary', () => {
        const firstId = Object.keys(samples)[0];
        dialog.close();
        if (firstId) goToCalculator(firstId);
      })
    );
  }

  $('#openCartBtn')?.addEventListener('click', openSamplesModal);

  // 5. Порівняння марок (до 3 штук)
  const compareCountEl = $('#compareCount');
  function updateCompareUI() {
    if (compareCountEl) compareCountEl.textContent = String(compareList.length);

    document.querySelectorAll('[data-compare]').forEach((btn) => {
      const active = compareList.includes(btn.dataset.compare);
      btn.classList.toggle('btn-primary', active);
      btn.classList.toggle('btn-outline', !active);
      btn.innerHTML = `<svg class="icon"><use href="assets/images/icons/sprite.svg#icon-scale"></use></svg> ${active ? 'У порівнянні' : 'Порівняти'}`;
    });
  }

  function toggleCompare(id) {
    if (!findCompound(id)) return;
    if (compareList.includes(id)) {
      compareList = compareList.filter((x) => x !== id);
    } else if (compareList.length < 3) {
      compareList.push(id);
    }
    updateCompareUI();
  }

  function openCompareModal() {
    const wrap = el('div');
    const tableBox = el('div');
    const footer = el('div', 'modal-footer');
    let dialog;

    function render() {
      tableBox.replaceChildren();
      const items = compareList.map(findCompound).filter(Boolean);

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
            compareList = compareList.filter((x) => x !== item.id);
            updateCompareUI();
            render();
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
        ['Ціна за 1 кг', (i) => `${i.priceEur.toFixed(2)} €`]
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
        compareList = [];
        updateCompareUI();
        render();
      }),
      button('Закрити', 'btn-primary', () => dialog.close())
    );
  }

  $('#openCompareBtn')?.addEventListener('click', openCompareModal);

  // 6. Рендер каталогу та списку в калькуляторі з JSON
  function renderCatalog() {
    const grid = $('#productsGrid');
    const countEl = $('#resultsCount');
    if (!grid) return;

    if (countEl) countEl.textContent = `Показано: ${compounds.length} марок`;
    grid.replaceChildren();

    compounds.forEach((item) => {
      const card = el('div', 'product-card');
      const priceUah = (item.priceEur * EUR_RATE).toFixed(1);

      card.innerHTML = `
        <div class="product-img-wrap">
          <img src="${item.image}" alt="${item.name}" class="product-img" loading="lazy">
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
            <li><span>Ціна за 1 кг</span> <strong class="mono">${item.priceEur.toFixed(2)} € / ${priceUah} ₴</strong></li>
          </ul>
          <div class="card-actions">
            <button type="button" class="btn-outline btn-sm" data-compare="${item.id}">
              <svg class="icon"><use href="assets/images/icons/sprite.svg#icon-scale"></use></svg>
              Порівняти
            </button>
            <button type="button" class="btn-outline btn-sm" data-calc="${item.id}">
              <svg class="icon"><use href="assets/images/icons/sprite.svg#icon-calc"></use></svg>
              Рахувати
            </button>
          </div>
          <button type="button" class="btn-dark btn-full" data-sample="${item.id}">+ Зразок 25 кг</button>
        </div>
      `;

      grid.append(card);
    });
  }

  function populateCalculatorSelect() {
    const select = $('#calcCompound');
    if (!select) return;

    select.replaceChildren();
    compounds.forEach((item) => {
      const opt = el('option', '', `${item.name} (${item.priceEur.toFixed(2)} €/кг)`);
      opt.value = item.id;
      select.append(opt);
    });
  }

  $('#productsGrid')?.addEventListener('click', (e) => {
    const tdsBtn = e.target.closest('[data-tds]');
    if (tdsBtn) return openTdsModal(tdsBtn.dataset.tds);

    const compareBtn = e.target.closest('[data-compare]');
    if (compareBtn) return toggleCompare(compareBtn.dataset.compare);

    const calcBtn = e.target.closest('[data-calc]');
    if (calcBtn) return goToCalculator(calcBtn.dataset.calc);

    const sampleBtn = e.target.closest('[data-sample]');
    if (sampleBtn) return addSample(sampleBtn.dataset.sample);
  });

  // Ініціалізація завантаження JSON
  async function init() {
    try {
      const res = await fetch('assets/data/compounds.json');
      if (!res.ok) throw new Error('HTTP error');
      compounds = await res.json();
    } catch {
      compounds = FALLBACK_COMPOUNDS;
    }

    renderCatalog();
    populateCalculatorSelect();
  }

  init();
})();