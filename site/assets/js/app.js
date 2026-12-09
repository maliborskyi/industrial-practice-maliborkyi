(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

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

  const COMPOUNDS = {
    'pcc-01': {
      title: 'Padanaprene 65F',
      polymer: 'TPR',
      industry: 'Взуттєва',
      shore: '65 Shore A',
      density: '1.05 г/см³',
      priceEur: '2.40 €',
      process: 'Лиття під тиском',
      temp: '170–195 °C',
      desc: 'Термоеластопласт для лиття підошов та гнучких деталей із високою зносостійкістю й еластичністю.'
    },
    'pcc-02': {
      title: 'Padanaplast 75C',
      polymer: 'PVC',
      industry: 'Кабельна',
      shore: '75 Shore A',
      density: '1.32 г/см³',
      priceEur: '1.85 €',
      process: 'Екструзія',
      temp: '165–185 °C',
      desc: 'Пластифікований ПВХ-компаунд для ізоляції та оболонки силових і монтажних кабелів.'
    },
    'pcc-03': {
      title: 'Padanaplast 85P',
      polymer: 'PVC',
      industry: 'Будівельна',
      shore: '85 Shore A',
      density: '1.38 г/см³',
      priceEur: '1.70 €',
      process: 'Екструзія / Лиття',
      temp: '170–190 °C',
      desc: 'Універсальний компаунд для будівельних виробів, ущільнювачів та технічних профілів.'
    },
    'pcc-04': {
      title: 'Padanaplast 80C-Auto',
      polymer: 'PVC',
      industry: 'Автокабелі',
      shore: '80 Shore A',
      density: '1.35 г/см³',
      priceEur: '2.15 €',
      process: 'Екструзія',
      temp: '170–195 °C',
      desc: 'Кабельна рецептура для автомобільної проводки з підвищеною термостійкістю та стійкістю до мастил.'
    },
    'pcc-05': {
      title: 'Padanaplast 78C-FR',
      polymer: 'PVC',
      industry: 'Вогнестійкий',
      shore: '78 Shore A',
      density: '1.44 г/см³',
      priceEur: '2.35 €',
      process: 'Екструзія',
      temp: '165–185 °C',
      desc: 'Вогнестійкий ПВХ-компаунд зі зниженим димоутворенням (Low Smoke) для кабельних трас.'
    },
    'pcc-06': {
      title: 'Padanaprene 55F-Foam',
      polymer: 'TPR',
      industry: 'Спінений',
      shore: '55 Shore A',
      density: '0.92 г/см³',
      priceEur: '2.55 €',
      process: 'Лиття під тиском',
      temp: '165–185 °C',
      desc: 'Легкий спінений ТПР-компаунд низької щільності для підошов взуття та амортизуючих елементів.'
    },
    'pcc-07': {
      title: 'Padanaplast 90R-Rigid',
      polymer: 'Rigid PVC',
      industry: 'Профілі',
      shore: '90 Shore A',
      density: '1.42 г/см³',
      priceEur: '1.75 €',
      process: 'Екструзія',
      temp: '175–200 °C',
      desc: 'Жорсткий ПВХ для будівельних профілів, гофротруб та елементів монтажу.'
    },
    'pcc-08': {
      title: 'PadanaMed 65M',
      polymer: 'TPE',
      industry: 'Медична',
      shore: '65 Shore A',
      density: '1.12 г/см³',
      priceEur: '3.10 €',
      process: 'Екструзія / Лиття',
      temp: '170–190 °C',
      desc: 'Еластичний безфталатний компаунд медичного призначення для трубок, конекторів та крапельниць.'
    }
  };

  let samples = {};
  let compareList = [];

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
    if (select && COMPOUNDS[id]) select.value = id;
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

  // 3. Модальне вікно Детальніше
  function openTdsModal(id) {
    const item = COMPOUNDS[id];
    if (!item) return;

    const wrap = el('div');
    wrap.append(el('p', 'modal-desc', item.desc));

    const list = el('ul', 'product-specs modal-specs');
    [
      ['Твердість за Шором', item.shore],
      ['Щільність', item.density],
      ['Метод переробки', item.process],
      ['Температура переробки', item.temp],
      ['Сертифікація', 'RoHS & REACH (EU)']
    ].forEach(([label, val]) => {
      const li = el('li');
      li.append(el('span', '', label), el('strong', 'mono', val));
      list.append(li);
    });
    wrap.append(list);

    const footer = el('div', 'modal-footer');
    const dialog = openDialog(item.title, item.polymer, wrap);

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
    if (!COMPOUNDS[id]) return;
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
      const entries = Object.entries(samples);

      if (!entries.length) {
        listBox.append(el('p', 'modal-desc', 'Список зразків порожній.'));
        return;
      }

      let totalBags = 0;
      entries.forEach(([id, qty]) => {
        const item = COMPOUNDS[id];
        if (!item) return;
        totalBags += qty;

        const row = el('div', 'sample-row');
        const info = el('div');
        info.append(
          el('strong', '', item.title),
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

    $$('.product-card').forEach((card) => {
      const id = $('.tag-tds-btn', card)?.dataset.tds;
      const btn = $('.card-actions .btn-sm', card);
      if (!id || !btn) return;

      const active = compareList.includes(id);
      btn.classList.toggle('btn-primary', active);
      btn.classList.toggle('btn-outline', !active);
      btn.innerHTML = `<svg class="icon"><use href="assets/images/icons/sprite.svg#icon-scale"></use></svg> ${active ? 'У порівнянні' : 'Порівняти'}`;
    });
  }

  function toggleCompare(id) {
    if (!COMPOUNDS[id]) return;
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
      if (!compareList.length) {
        tableBox.append(el('p', 'modal-desc', 'Оберіть до 3 марок у каталозі кнопкою «Порівняти».'));
        return;
      }

      const items = compareList.map((id) => ({ id, ...COMPOUNDS[id] }));
      const table = el('table', 'compare-table');
      const thead = el('thead');
      const headRow = el('tr');
      headRow.append(el('th', '', 'Параметр'));

      items.forEach((item) => {
        const th = el('th');
        th.append(
          el('div', '', item.title),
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
        ['Полімер', 'polymer'],
        ['Галузь', 'industry'],
        ['Твердість', 'shore'],
        ['Щільність', 'density'],
        ['Переробка', 'process'],
        ['Температура', 'temp'],
        ['Ціна за 1 кг', 'priceEur']
      ].forEach(([label, key]) => {
        const tr = el('tr');
        tr.append(el('td', '', label));
        items.forEach((item) => tr.append(el('td', '', item[key])));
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

  // 6. Прив'язка кнопок на картках каталогу
  $$('.product-card').forEach((card) => {
    const id = $('.tag-tds-btn', card)?.dataset.tds;
    if (!id) return;

    $('.tag-tds-btn', card)?.addEventListener('click', () => openTdsModal(id));

    const [compareBtn, calcBtn] = $$('.card-actions .btn-sm', card);
    compareBtn?.addEventListener('click', () => toggleCompare(id));
    calcBtn?.addEventListener('click', () => goToCalculator(id));

    $('.btn-dark.btn-full', card)?.addEventListener('click', () => addSample(id));
  });
})();