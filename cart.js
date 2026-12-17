(function () {
  var SITE = window.SITE || {};
  var API = SITE.apiBase;
  var KEY = 'ig_cart', CLIENT = 'ig_client', LOC = 'ig_loc', QUOTE = 'ig_quote_details';
  var MODE_LABEL = { new: 'New', repair: 'Repairing', renovation: 'Renovation', full_interior: 'Full interior' };
  var homeCartToast = null;

  function read(key) {
    try {
      var raw = (key === CLIENT) ? sessionStorage.getItem(key) : localStorage.getItem(key);
      return JSON.parse(raw);
    } catch (e) { return null; }
  }
  function items() {
    var list = read(KEY) || [];
    var quoteItems = list.filter(function (item) { return item.quote_request; });
    if (!quoteItems.length) return list;

    var firstQuote = quoteItems[0];
    var quoteItem = Object.assign({}, firstQuote, {
      cat: 'custom-quote',
      catName: 'Custom Quote',
      module: 'quote-request',
      label: 'Quote request',
      quote_request: true,
      expected_budget: firstQuote.expected_budget || 'none'
    });
    var normalized = list.filter(function (item) { return !item.quote_request; });
    var quotePosition = list.slice(0, list.indexOf(firstQuote)).filter(function (item) {
      return !item.quote_request;
    }).length;
    normalized.splice(quotePosition, 0, quoteItem);
    if (quoteItems.length !== 1 || firstQuote.cat !== quoteItem.cat ||
      firstQuote.catName !== quoteItem.catName || firstQuote.module !== quoteItem.module ||
      firstQuote.label !== quoteItem.label || !firstQuote.expected_budget) {
      localStorage.setItem(KEY, JSON.stringify(normalized));
    }
    return normalized;
  }
  var syncTimer = null;
  // signed-in clients: mirror the cart on the server (debounced) so it is always current there
  function syncCart() {
    var c = read(CLIENT);
    if (!c || !c.token) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      var cur = read(CLIENT);
      if (!cur || !cur.token) return;
      fetch(API + '/client/cart', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cur.token },
        body: JSON.stringify({ items: items().map(function (i) { return { category: i.catName, module: i.label || i.module, mode: i.mode, expected_budget: i.expected_budget || '' }; }) })
      }).catch(function () {});
    }, 500);
  }
  function save(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
    render();
    updateBadges();
    syncCart();
    document.dispatchEvent(new CustomEvent('ig:cart-changed'));
    if (homeCartToast) {
      if (list.length) updateHomeCartToast(list[list.length - 1], list);
      else hideHomeCartToast();
    }
  }

  function add(item) {
    var list = items().filter(function (i) {
      if (item.quote_request) return !i.quote_request;
      return !(i.cat === item.cat && i.module === item.module && i.mode === item.mode);
    });
    list.push(item);
    save(list);
    showHomeCartToast(item);
  }

  function ensureHomeCartToast() {
    if (!document.getElementById('home-floating-quote')) return null;
    if (homeCartToast) return homeCartToast;
    homeCartToast = document.createElement('aside');
    homeCartToast.className = 'home-cart-toast';
    homeCartToast.setAttribute('role', 'region');
    homeCartToast.setAttribute('aria-label', 'Cart update');
    homeCartToast.setAttribute('aria-live', 'polite');
    homeCartToast.setAttribute('aria-hidden', 'true');
    homeCartToast.innerHTML =
      '<div class="home-cart-toast-copy"><strong>Added to your cart</strong><span class="home-cart-toast-message"></span></div>' +
      '<div class="home-cart-toast-actions"><button type="button" class="home-cart-toast-view">View Cart</button></div>';
    homeCartToast.querySelector('.home-cart-toast-view').addEventListener('click', function () {
      open();
    });
    document.body.appendChild(homeCartToast);
    return homeCartToast;
  }

  function hideHomeCartToast() {
    if (!homeCartToast) return;
    homeCartToast.classList.remove('is-visible');
    homeCartToast.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('home-cart-toast-visible');
  }

  function updateHomeCartToast(item, list) {
    var label = item.label || item.module || 'Service';
    if (item.quote_request) {
      var quote = quoteDetails();
      homeCartToast.querySelector('.home-cart-toast-message').textContent =
        label + ' · ' + quoteCategoryCount(quote);
      return;
    }
    homeCartToast.querySelector('.home-cart-toast-message').textContent =
      label + ' · ' + list.length + (list.length === 1 ? ' item in cart' : ' items in cart');
  }

  function showHomeCartToast(item) {
    var toast = ensureHomeCartToast();
    if (!toast) return;
    var list = items();
    updateHomeCartToast(item, list);
    toast.setAttribute('aria-hidden', 'false');
    toast.classList.add('is-visible');
    document.body.classList.add('home-cart-toast-visible');
  }

  function updateBadges() {
    var n = items().length;
    Array.prototype.forEach.call(document.querySelectorAll('[data-cart-count]'), function (b) { b.textContent = n; b.hidden = !n; });
  }

  var wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.hidden = true;
  wrap.innerHTML =
    '<div class="sheet" role="dialog" aria-modal="true" aria-label="Your cart">' +
    '<button type="button" class="sheet-close" aria-label="Close">&times;</button>' +
    '<div class="sheet-head"><h3>Your cart</h3></div><div class="sheet-body" id="cart-body"></div></div>';
  document.body.appendChild(wrap);
  var body = wrap.querySelector('#cart-body');

  function close() { wrap.hidden = true; document.body.style.overflow = ''; if (step === 'done') { step = ''; sentItems = null; sentQuote = null; render(); } }
  wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
  wrap.querySelector('.sheet-close').addEventListener('click', close);

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  // step: 'signup' (slide 1) -> 'order' (slide 2) -> 'done'
  var step = '';
  var sentItems = null, sentQuote = null, orderNo = null;
  var timer = null, locHandler = null;

  function isControlPanel() { return /client-dashboard\.html/i.test(location.pathname); }
  function signedIn() { var c = read(CLIENT); return !!(c && c.token); }
  function initialStep() { return signedIn() ? 'order' : 'signup'; }

  function post(path, data, token) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(API + path, { method: 'POST', headers: headers, body: JSON.stringify(data) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var e = new Error(d.message || d.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; }
        return d;
      });
    });
  }

  // Items grouped under a heading per work type (category); every requirement is its own card.
  function groupByType(list, typeOf) {
    var order = [], map = {};
    list.forEach(function (it, idx) {
      var t = typeOf(it);
      if (!map[t]) { map[t] = []; order.push(t); }
      map[t].push({ it: it, idx: idx });
    });
    return order.map(function (t) { return { type: t, rows: map[t] }; });
  }

  function modeChip(mode) { return el('span', 'req-chip st-' + mode, MODE_LABEL[mode] || mode); }

  function totalQuoteCategoriesCount() {
    return (window.CATALOG && Array.isArray(window.CATALOG.partner) && window.CATALOG.partner.length) || 13;
  }

  function quoteCategoryCount(quote) {
    var count = quote && Array.isArray(quote.categories) ? quote.categories.length : 0;
    if (!count) return 'No categories selected';
    if (count >= totalQuoteCategoriesCount()) return 'All categories selected';
    return count + ' categor' + (count === 1 ? 'y' : 'ies') + ' selected';
  }

  function budgetOptions(selected) {
    var options = '<option value="">Select budget range</option>';
    var firstLow = 500, firstHigh = 900;
    options += '<option value="500-900"' + (String(selected) === '500-900' ? ' selected' : '') + '>₹500 to ₹900</option>';
    var low = 900, high = 1400;
    while (high <= 30000) {
      options += '<option value="' + low + '-' + high + '"' + (String(selected) === (low + '-' + high) ? ' selected' : '') + '>₹' + low.toLocaleString('en-IN') + ' to ₹' + high.toLocaleString('en-IN') + '</option>';
      low = high;
      high += 500;
    }
    options += '<option value="none"' + (String(selected) === 'none' ? ' selected' : '') + '>None — Need expert estimate</option>';
    return options;
  }

  function expectedBudgetTotal(list) {
    var lowTotal = 0, highTotal = 0, hasNone = false, missing = false;
    (list || []).forEach(function (item) {
      var value = String(item.expected_budget || '');
      if (!value) { missing = true; return; }
      if (value === 'none') { hasNone = true; return; }
      var range = /^(\d+)-(\d+)$/.exec(value);
      if (!range) { missing = true; return; }
      lowTotal += parseInt(range[1], 10);
      highTotal += parseInt(range[2], 10);
    });
    if (hasNone) return { text: 'Not defined', type: 'undefined' };
    if (missing) return { text: 'Select all budget ranges', type: 'incomplete' };
    return {
      text: '₹' + lowTotal.toLocaleString('en-IN') + ' – ₹' + highTotal.toLocaleString('en-IN'),
      type: 'range'
    };
  }

  // one item card: Work type / Work unit / Requirement type (+ cross to remove when editable)
  function itemCard(type, unit, mode, img, actions) {
    actions = actions || {};
    var card = el('div', 'item-card' + (actions.quoteRequest ? ' is-quote' : ''));
    if (img !== undefined && !actions.quoteRequest) {
      if (img) { var im = el('img'); im.alt = ''; im.src = img; im.onerror = function () { im.style.visibility = 'hidden'; }; card.appendChild(im); } else card.appendChild(el('span', 'ph'));
    }
    var spec = el('div', 'spec');
    var firstLabel = actions.categoryLabelTitle || 'Category';
    [[firstLabel, type], ['Work Unit', unit], ['Work Type', MODE_LABEL[mode] || mode]].forEach(function (r) {
      var p = el('p', 'cart-detail-line');
      p.appendChild(el('span', 'cart-detail-label', r[0] + ':'));
      var modeClass = r[0] === 'Work Type' ? (' work-type-value work-type-' + mode) : '';
      var value = el('b', 'cart-detail-value' + modeClass, r[1]);
      p.appendChild(value);
      spec.appendChild(p);
    });
    if (actions.editable && actions.showBudget !== false) {
      var budgetWrap = el('div', 'cart-budget-field');
      var budgetLabel = el('label', '', 'Expected Amount Range');
      var budgetSelect = el('select', 'cart-budget-select');
      budgetSelect.innerHTML = budgetOptions(actions.expectedBudget);
      budgetSelect.addEventListener('change', function () {
        if (actions.onBudget) actions.onBudget(budgetSelect.value);
      });
      budgetWrap.appendChild(budgetLabel);
      budgetWrap.appendChild(budgetSelect);
      var budgetHint = el('small', 'cart-budget-hint', 'Amount range is an initial budget, not the final quote.');
      budgetWrap.appendChild(budgetHint);
      spec.appendChild(budgetWrap);
    }
    card.appendChild(spec);
    if (actions.editable) {
      var controls = el('div', 'item-actions');
      if (actions.showMode !== false) {
        var modeWrap = el('details', 'cart-change-type');
        modeWrap.appendChild(el('summary', '', 'Change Type'));
        var modeMenu = el('div', 'cart-change-menu');
        var modeOptions = actions.quoteRequest
          ? [['new', 'New'], ['renovation', 'Renovation']]
          : [['repair', 'Repairing'], ['new', 'New']];
        modeOptions.forEach(function (x) {
          var mb = el('button', 'cart-mode-btn' + (mode === x[0] ? ' on' : ''), x[1]);
          mb.type = 'button';
          mb.addEventListener('click', function () {
            modeWrap.removeAttribute('open');
            if (actions.onMode) actions.onMode(x[0]);
          });
          modeMenu.appendChild(mb);
        });
        modeWrap.appendChild(modeMenu);
        controls.appendChild(modeWrap);
      }
      var rm = el('button', 'rm rm-text', 'Remove'); rm.type = 'button'; rm.title = 'Remove'; rm.setAttribute('aria-label', 'Remove ' + unit);
      rm.addEventListener('click', actions.onRemove);
      controls.appendChild(rm);
      card.appendChild(controls);
    }
    return card;
  }

  function groupedList(groups, cardFn, tagFn) {
    var box = el('div', 'cart-summary');
    groups.forEach(function (g) {
      var sec = el('section', 'type-group');
      var h = el('h5', 'type-heading', g.type);
      var tag = tagFn && tagFn(g.type);
      h.appendChild(el('small', '', tag || g.rows.length + (g.rows.length === 1 ? ' item' : ' items')));
      sec.appendChild(h);
      g.rows.forEach(function (r) { sec.appendChild(cardFn(r.it, r.idx)); });
      box.appendChild(sec);
    });
    return box;
  }

  function buildQuoteSpecialCard(quoteItem, quote, options) {
    options = options || {};
    var q = quote || null;
    var card = el('div', 'ig-quote-card');
    var bodyWrap = el('div', 'ig-quote-card-body');
    var rowsWrap = el('div', 'ig-quote-rows');

    function addRow(labelText, renderVal) {
      var row = el('div', 'ig-quote-row');
      row.appendChild(el('span', 'ig-quote-label', labelText));
      var val = el('div', 'ig-quote-val');
      renderVal(val);
      row.appendChild(val);
      rowsWrap.appendChild(row);
    }

    var workUnit = (quoteItem && (quoteItem.label || quoteItem.module)) || 'Quote request';
    addRow('Work Unit', function (v) { v.textContent = workUnit; });

    var cats = (q && Array.isArray(q.categories)) ? q.categories.filter(Boolean) : [];
    addRow('Categories', function (v) {
      if (cats.length) {
        var col = el('div', 'ig-cat-collapse');
        var sumRow = el('div', 'ig-cat-summary-row');
        sumRow.appendChild(el('span', '', quoteCategoryCount(q)));
        var toggleBtn = el('button', 'ig-cat-toggle', 'Extend');
        toggleBtn.type = 'button';
        toggleBtn.setAttribute('aria-expanded', 'false');
        var expBox = el('div', 'ig-cat-expanded');
        expBox.hidden = true;
        cats.forEach(function (catName) {
          expBox.appendChild(el('span', 'ig-cat-chip', catName));
        });
        toggleBtn.addEventListener('click', function () {
          var isHidden = expBox.hidden;
          expBox.hidden = !isHidden;
          toggleBtn.textContent = isHidden ? 'Less' : 'Extend';
          toggleBtn.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
        });
        sumRow.appendChild(toggleBtn);
        col.appendChild(sumRow);
        col.appendChild(expBox);
        v.appendChild(col);
      } else {
        v.textContent = (quoteItem && quoteItem.catName && quoteItem.catName !== 'Custom Quote') ? quoteItem.catName : 'Custom Quote';
      }
    });

    var mode = (q && q.work_type) || (quoteItem && quoteItem.mode) || 'new';
    addRow('Work Type', function (v) {
      var modeRow = el('div', 'ig-work-type-row');
      modeRow.appendChild(el('span', 'work-type-value work-type-' + mode, MODE_LABEL[mode] || mode));
      if (options.editable && typeof options.onMode === 'function') {
        var modeWrap = el('details', 'cart-change-type');
        modeWrap.appendChild(el('summary', '', 'Change Type'));
        var modeMenu = el('div', 'cart-change-menu');
        [['new', 'New'], ['renovation', 'Renovation']].forEach(function (x) {
          var mb = el('button', 'cart-mode-btn' + (mode === x[0] ? ' on' : ''), x[1]);
          mb.type = 'button';
          mb.addEventListener('click', function () {
            modeWrap.removeAttribute('open');
            options.onMode(x[0]);
          });
          modeMenu.appendChild(mb);
        });
        modeWrap.appendChild(modeMenu);
        modeRow.appendChild(modeWrap);
      }
      v.appendChild(modeRow);
    });

    if (q) {
      var area = q.area || {};
      var areaText = [
        area.bhk ? area.bhk + ' BHK' : '',
        area.square_feet ? Number(area.square_feet).toLocaleString('en-IN') + ' sq. ft.' : '',
        area.length_feet && area.width_feet ? area.length_feet + ' × ' + area.width_feet + ' ft' :
          area.length_feet ? 'Length ' + area.length_feet + ' ft' : area.width_feet ? 'Width ' + area.width_feet + ' ft' : ''
      ].filter(Boolean).join(' · ');
      var loc = q.site_location || {};
      var address = [loc.address, loc.locality, loc.city, loc.state, loc.pincode].filter(Boolean).join(', ');
      var visitText = q.visit_schedule === 'scheduled' ? 'Selected date · ' + (q.visit_date || '') : 'As soon as possible';

      [
        ['Property', q.property_type],
        ['Completion timeline', q.completion_days ? q.completion_days + ' days' : ''],
        ['Approx. area', areaText],
        ['Site location', address],
        ['Site visit', visitText],
        ['Alternate contact', q.alternate_contact || '']
      ].forEach(function (pair) {
        if (!pair[1]) return;
        addRow(pair[0], function (v) { v.textContent = pair[1]; });
      });
    }

    if (options.statusText) {
      addRow('Partner Status', function (v) { v.textContent = options.statusText; });
    }

    bodyWrap.appendChild(rowsWrap);
    card.appendChild(bodyWrap);

    if (options.editable && typeof options.onRemove === 'function') {
      var aside = el('div', 'ig-quote-card-aside');
      var rm = el('button', 'ig-quote-rm', 'Remove');
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Remove ' + workUnit);
      rm.addEventListener('click', options.onRemove);
      aside.appendChild(rm);
      card.appendChild(aside);
    }

    return card;
  }

  function findNonQuoteIndex(list, item) {
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (!x.quote_request && x.cat === item.cat && x.module === item.module && x.mode === item.mode) return i;
    }
    return -1;
  }

  function summary(list, editable, quoteOverride) {
    var box = el('div', 'cart-summary');
    var quote = quoteOverride || quoteDetails();
    var quoteItems = (list || []).filter(function (it) { return !!it.quote_request; });
    var nonQuoteItems = (list || []).filter(function (it) { return !it.quote_request; });

    if (quoteItems.length) {
      box.appendChild(buildQuoteSpecialCard(quoteItems[0], quote, {
        editable: !!editable,
        onMode: function (mode) {
          var l = items();
          l.forEach(function (item) { if (item.quote_request) item.mode = mode; });
          var q = quoteDetails();
          if (q) {
            q.work_type = mode;
            localStorage.setItem(QUOTE, JSON.stringify(q));
          }
          save(l);
        },
        onRemove: function () {
          var l = items().filter(function (item) { return !item.quote_request; });
          localStorage.removeItem(QUOTE);
          save(l);
        }
      }));
    }

    if (nonQuoteItems.length) {
      var nonQuoteGrouped = groupedList(groupByType(nonQuoteItems, function (it) { return it.catName; }), function (it) {
        if (!editable) {
          return itemCard(it.catName, it.label || it.module, it.mode, it.img || '', {});
        }
        return itemCard(it.catName, it.label || it.module, it.mode, it.img || '', {
          editable: true,
          showBudget: true,
          expectedBudget: it.expected_budget,
          onRemove: function () {
            var l = items();
            var idx = findNonQuoteIndex(l, it);
            if (idx !== -1) l.splice(idx, 1);
            save(l);
          },
          onMode: function (mode) {
            var l = items();
            var idx = findNonQuoteIndex(l, it);
            if (idx !== -1) l[idx].mode = mode;
            save(l);
          },
          onBudget: function (amount) {
            var l = items();
            var idx = findNonQuoteIndex(l, it);
            if (idx !== -1) l[idx].expected_budget = amount;
            save(l);
          }
        });
      });
      while (nonQuoteGrouped.firstChild) box.appendChild(nonQuoteGrouped.firstChild);
    }

    return box;
  }

  // placed order: {category, module, mode} items grouped by work type
  var ASSIGN = { unassigned: 'Finding partner', assigned: 'Partner assigned', completed: 'Completed', cancelled: 'Cancelled' };
  function orderItems(list, assignments) {
    var st = {};
    (assignments || []).forEach(function (a) { st[a.work_type] = a.status; });
    return groupedList(groupByType(list || [], function (i) { return i.category; }), function (i) {
      return itemCard(i.category, i.module, i.mode);
    }, function (type) { return st[type] ? ASSIGN[st[type]] : ''; });
  }

  function render() {
    clearInterval(timer);
    if (locHandler) { document.removeEventListener('ig:location', locHandler); document.removeEventListener('ig:location-error', locHandler); locHandler = null; }
    body.textContent = '';
    body._slides = null;
    if (!step) step = initialStep();
    if (step === 'done') return renderDone();
    var list = items();
    if (!list.length) {
      body.appendChild(el('p', 'sheet-hint', 'Your cart is empty. Add services from the home page.'));
      return;
    }
    if (!isControlPanel()) {
      var outBox = el('div', 'slide');
      if (signedIn()) {
        buildControlPanelBridge(outBox, list);
      } else {
        buildSignup(outBox, list, function () {
          window.location.href = 'client-dashboard.html?tab=cart';
        });
      }
      body.appendChild(outBox);
      return;
    }
    var slides = el('div', 'slides'), track = el('div', 'slide-track');
    var s1 = el('div', 'slide'), s2 = el('div', 'slide');
    track.appendChild(s1); track.appendChild(s2); slides.appendChild(track); body.appendChild(slides);
    buildSignup(s1, list, function () {
      goTo('order');
    });
    buildOrder(s2, list);
    var on2 = step === 'order';
    track.classList.toggle('on-2', on2);
    (on2 ? s1 : s2).classList.add('off');
    slides._parts = { track: track, s1: s1, s2: s2 };
    body._slides = slides;
  }

  function buildControlPanelBridge(box, list) {
    var c = read(CLIENT) || {};
    box.appendChild(el('h4', 'slide-title', 'Your cart'));
    box.appendChild(el('p', 'cart-who', c.name ? c.name + ' · +91 ' + c.phone : ''));
    box.appendChild(summary(list, true));
    var nonQuoteList = (list || []).filter(function (i) { return !i.quote_request; });
    if (nonQuoteList.length) {
      var total = expectedBudgetTotal(nonQuoteList);
      var totalBox = el('div', 'budget-total-box ' + total.type);
      totalBox.appendChild(el('span', '', 'Total Expected Amount'));
      totalBox.appendChild(el('strong', '', total.text));
      box.appendChild(totalBox);
    }
    box.appendChild(el('p', 'sheet-hint', 'Order placement is completed inside your Client Control Panel.'));
    var goPanel = el('button', 'btn', 'Open Control Panel to Place Order');
    goPanel.type = 'button';
    goPanel.addEventListener('click', function () {
      goPanel.disabled = true;
      goPanel.textContent = 'Opening Control Panel...';
      var cur = read(CLIENT);
      var syncReq = (cur && cur.token)
        ? fetch(API + '/client/cart', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cur.token },
            body: JSON.stringify({ items: items().map(function (i) { return { category: i.catName, module: i.label || i.module, mode: i.mode, expected_budget: i.expected_budget || '' }; }) })
          }).catch(function () {})
        : Promise.resolve();
      syncReq.then(function () {
        window.location.href = 'client-dashboard.html?tab=cart';
      });
    });
    box.appendChild(goPanel);
  }

  // slides sideways to the order popup (or back to signup if the session expired)
  function goTo(next) {
    var sl = body._slides;
    if (!sl) { step = next; render(); return; }
    var p = sl._parts, to = next === 'order' ? p.s2 : p.s1, from = next === 'order' ? p.s1 : p.s2;
    step = next;
    to.classList.remove('off');
    p.track.classList.toggle('on-2', next === 'order');
    setTimeout(function () { from.classList.add('off'); }, 380);
    wrap.querySelector('.sheet').scrollTop = 0;
  }

  function locationPayload(fullAddress) {
    var loc = read(LOC) || {}, c = read(CLIENT) || {};
    var p = { location_name: fullAddress || loc.address || c.location_name || 'Not shared' };
    if (typeof loc.lat === 'number' && typeof loc.lng === 'number') { p.latitude = loc.lat; p.longitude = loc.lng; }
    return p;
  }

  function quoteDetails() { return read(QUOTE); }

  function buildSignup(box, list, onSignedUp) {
    box.appendChild(el('h4', 'slide-title', 'Sign up to continue'));
    var quote = quoteDetails();
    var cartDescription = quote
      ? 'You have 1 quote request (' + quoteCategoryCount(quote) + ').'
      : 'You have ' + list.length + (list.length === 1 ? ' service' : ' services') + ' in your cart.';
    box.appendChild(el('p', 'sheet-hint', cartDescription + ' Your cart is ready — sign up to open your Client Control Panel & place the order.'));
    box.appendChild(summary(list, true));
    var f = el('form', 'cart-form');
    f.noValidate = true;
    f.innerHTML =
      '<label for="cf-name">Your name</label><input id="cf-name" autocomplete="name" maxlength="80" placeholder="Enter your full name">' +
      '<label for="cf-phone">Mobile number</label>' +
      '<input id="cf-phone" inputmode="numeric" autocomplete="tel-national" maxlength="10" placeholder="10 digit mobile number">' +
      '<label for="cf-loc">Complete Site Address</label><textarea id="cf-loc" autocomplete="street-address" maxlength="500" placeholder="House / Flat / Shop No., Street, Area, Landmark, City, State, Pincode"></textarea>' +
      '<button type="button" class="link-btn use-loc">&#8982; Use my current location</button>' +
      '<p class="cart-msg err" role="alert"></p>' +
      '<button type="submit" class="btn" disabled>Sign up &amp; continue</button>' +
      '<p class="sheet-hint need-hint">Fill all the fields to continue.</p>';
    box.appendChild(f);
    var name = f.querySelector('#cf-name'), phone = f.querySelector('#cf-phone'), place = f.querySelector('#cf-loc');
    var msg = f.querySelector('.cart-msg'), submitBtn = f.querySelector('button[type=submit]');
    var useBtn = f.querySelector('.use-loc'), needHint = f.querySelector('.need-hint');
    var busy = false;

    function validate() {
      var ok = name.value.trim().length >= 2 && /^[6-9]\d{9}$/.test(phone.value) && place.value.trim().length >= 2;
      submitBtn.disabled = !ok || busy;
      needHint.hidden = ok;
    }
    [name, phone, place].forEach(function (i) { i.addEventListener('input', validate); });
    phone.addEventListener('input', function () { phone.value = phone.value.replace(/\D/g, '').slice(0, 10); validate(); });

    var loc0 = read(LOC);
    var quoteLocation = quoteDetails() && quoteDetails().site_location;
    if (quoteLocation) {
      place.value = [quoteLocation.address, quoteLocation.locality, quoteLocation.city, quoteLocation.state, quoteLocation.pincode].filter(Boolean).join(', ');
    } else if (loc0 && loc0.address) place.value = loc0.address;
    function resetUse() { useBtn.disabled = false; useBtn.innerHTML = '&#8982; Use my current location'; }
    locHandler = function (e) {
      if (e.type === 'ig:location' && e.detail && e.detail.address && document.activeElement !== place) { place.value = e.detail.address; msg.textContent = ''; }
      if (e.type === 'ig:location-error') { msg.className = 'cart-msg err'; msg.textContent = 'Could not get your location. Allow location access or type your address.'; }
      resetUse(); validate();
    };
    document.addEventListener('ig:location', locHandler);
    document.addEventListener('ig:location-error', locHandler);
    useBtn.addEventListener('click', function () {
      useBtn.disabled = true; useBtn.textContent = 'Detecting your exact location...'; msg.textContent = '';
      document.dispatchEvent(new CustomEvent('ig:location-request'));
    });
    place.addEventListener('change', function () { if (window.IGGeo) IGGeo.geocode(place.value); });

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.className = 'cart-msg err';
      validate();
      if (submitBtn.disabled) return;
      var addr = place.value.trim(), saved = read(LOC) || {};
      busy = true; submitBtn.disabled = true; msg.textContent = '';
      var p = { name: name.value.trim(), phone: phone.value, otpToken: 'test_token_' + phone.value, location_name: addr };
      if (saved.address === addr && typeof saved.lat === 'number' && typeof saved.lng === 'number') { p.latitude = saved.lat; p.longitude = saved.lng; }
      post('/client/signup', p)
        .then(function (d) {
          clearInterval(timer);
          if (saved.address !== addr) localStorage.setItem(LOC, JSON.stringify({ address: addr, source: 'manual', ts: Date.now() }));
          try { localStorage.removeItem(CLIENT); } catch (e) {}
          sessionStorage.setItem(CLIENT, JSON.stringify({ id: d.client.id, token: d.token, name: d.client.name, phone: d.client.phone, location_name: addr }));
          document.dispatchEvent(new CustomEvent('ig:client-changed'));
          var who = body.querySelector('.cart-who');
          if (who) who.textContent = d.client.name + ' · +91 ' + d.client.phone;
          syncCart();
          onSignedUp();
        })
        .catch(function (err) { busy = false; validate(); msg.textContent = err.message; });
    });
    validate();
  }

  function buildOrder(box, list) {
    var c = read(CLIENT) || {};
    box.appendChild(el('h4', 'slide-title', 'Your order'));
    box.appendChild(el('p', 'cart-who', c.name ? c.name + ' · +91 ' + c.phone : ''));
    box.appendChild(summary(list, true));
    var addressBox = el('div', 'cart-address-box');
    addressBox.innerHTML =
      '<label for="cart-site-address">Complete Site Address</label>' +
      '<textarea id="cart-site-address" maxlength="220" placeholder="House / Flat / Shop No., Street, Landmark"></textarea>' +
      '<div class="cart-address-grid">' +
      '<input id="cart-site-locality" maxlength="100" placeholder="Area / Locality">' +
      '<input id="cart-site-city" maxlength="80" placeholder="City">' +
      '<input id="cart-site-state" maxlength="80" placeholder="State">' +
      '<input id="cart-site-pincode" inputmode="numeric" maxlength="6" placeholder="Pincode">' +
      '</div>' +
      '<button type="button" class="link-btn use-loc" id="cart-site-gps">&#8982; Use my accurate current location</button>' +
      '<p class="sheet-hint">House / flat number, area, city, state aur 6-digit pincode zaroor bharein.</p>';
    box.appendChild(addressBox);
    var address = document.getElementById('cart-site-address'), locality = document.getElementById('cart-site-locality'), city = document.getElementById('cart-site-city'), state = document.getElementById('cart-site-state'), pincode = document.getElementById('cart-site-pincode'), gps = document.getElementById('cart-site-gps');
    var quoteSite = quoteDetails() && quoteDetails().site_location;
    var addressSource = quoteSite
      ? [quoteSite.address, quoteSite.locality, quoteSite.city, quoteSite.state, quoteSite.pincode].filter(Boolean).join(', ')
      : c.location_name || '';
    address.value = quoteSite ? (quoteSite.address || '') : addressSource;
    if (quoteSite) {
      locality.value = quoteSite.locality || '';
      city.value = quoteSite.city || '';
      state.value = quoteSite.state || '';
      pincode.value = quoteSite.pincode || '';
    } else if (addressSource) {
      var existingParts = addressSource.split(',').map(function (part) { return part.trim(); }).filter(Boolean);
      var existingPin = addressSource.match(/\b(\d{6})\b/);
      if (existingParts[1]) locality.value = existingParts[1];
      if (existingParts.length >= 4) city.value = existingParts[existingParts.length - 3].replace(/^\d+\s*/, '');
      if (existingParts.length >= 2) state.value = existingParts[existingParts.length - 2].replace(/\b\d{6}\b/g, '').trim();
      if (existingPin) pincode.value = existingPin[1];
    }
    pincode.addEventListener('input', function () { pincode.value = pincode.value.replace(/\D/g, '').slice(0, 6); validateAddress(); });
    [address, locality, city, state].forEach(function (input) { input.addEventListener('input', validateAddress); });
    gps.addEventListener('click', function () {
      gps.disabled = true; gps.textContent = 'Detecting accurate location...';
      document.dispatchEvent(new CustomEvent('ig:location-request'));
    });
    var addressLocHandler = function (e) {
      gps.disabled = false; gps.textContent = 'Use my accurate current location';
      if (e.type === 'ig:location' && e.detail) {
        if (e.detail.address) address.value = e.detail.address;
        var savedLoc = read(LOC) || e.detail;
        var parts = (e.detail.address || savedLoc.address || '').split(',').map(function (part) { return part.trim(); }).filter(Boolean);
        var pinMatch = (e.detail.address || '').match(/\b(\d{6})\b/);
        if (!locality.value && parts[1]) locality.value = parts[1];
        if (!city.value && parts.length >= 4) city.value = parts[parts.length - 3].replace(/^\d+\s*/, '');
        if (!state.value && parts.length >= 2) state.value = parts[parts.length - 2].replace(/\b\d{6}\b/g, '').trim();
        if (!pincode.value && pinMatch) pincode.value = pinMatch[1];
        validateAddress();
      }
    };
    document.addEventListener('ig:location', addressLocHandler);
    document.addEventListener('ig:location-error', addressLocHandler);
    var quote = quoteDetails();
    var nonQuoteItems = items().filter(function (i) { return !i.quote_request; });
    if (nonQuoteItems.length) {
      var total = expectedBudgetTotal(nonQuoteItems);
      var totalBox = el('div', 'budget-total-box ' + total.type);
      totalBox.appendChild(el('span', '', 'Total Expected Amount'));
      totalBox.appendChild(el('strong', '', total.text));
      box.appendChild(totalBox);
    }
    var msg = el('p', 'cart-msg err'); msg.setAttribute('role', 'alert');
    var go = el('button', 'btn', 'Confirm & Place Order'); go.type = 'button';
    function validateAddress() {
      var budgetOk = items().every(function (i) { return i.quote_request || !!i.expected_budget; });
      var ok = budgetOk &&
        address.value.trim().length >= 5 &&
        locality.value.trim().length >= 2 &&
        city.value.trim().length >= 2 &&
        state.value.trim().length >= 2 &&
        /^\d{6}$/.test(pincode.value);
      go.disabled = !ok;
      if (!ok) msg.textContent = !budgetOk
        ? 'Please select an Expected Amount for every cart item.'
        : 'Please enter the complete site address, including 6-digit pincode.';
      else msg.textContent = '';
      return ok;
    }
    validateAddress();
    go.addEventListener('click', function () {
      if (!validateAddress()) return;
      var cur = read(CLIENT);
      var fullAddress = [address.value.trim(), locality.value.trim(), city.value.trim(), state.value.trim(), pincode.value].filter(Boolean).join(', ');
      var payload = locationPayload(fullAddress);
      payload.items = items().reduce(function (result, item) {
        if (item.quote_request) {
          result.push({
            category: 'Custom Quote',
            module: 'Quote request',
            mode: (quote && quote.work_type) || item.mode || 'new',
            expected_budget: 'none'
          });
        } else {
          result.push({
            category: item.catName,
            module: item.label || item.module,
            mode: item.mode,
            expected_budget: item.expected_budget || ''
          });
        }
        return result;
      }, []);
      if (quote) {
        payload.quote_details = Object.assign({}, quote, {
          site_location: {
            address: address.value.trim(),
            locality: locality.value.trim(),
            city: city.value.trim(),
            state: state.value.trim(),
            pincode: pincode.value
          }
        });
      }
      go.disabled = true; msg.textContent = '';
      post('/cart-requests', payload, cur && cur.token).then(function (res) {
        sentItems = items();
        sentQuote = payload.quote_details || quote || null;
        orderNo = res && res.order_no;
        rememberOrder(sentItems, orderNo, sentQuote);
        localStorage.removeItem(QUOTE);
        localStorage.removeItem(KEY); updateBadges(); hideHomeCartToast();
        document.dispatchEvent(new CustomEvent('ig:cart-changed'));
        document.dispatchEvent(new CustomEvent('ig:order-placed', { detail: { order_no: orderNo } }));
        step = 'done'; render();
      }).catch(function (err) {
        go.disabled = false;
        if (err.status === 401) {
          try { sessionStorage.removeItem(CLIENT); } catch (e) {}
          try { localStorage.removeItem(CLIENT); } catch (e) {}
          goTo('signup');
          return;
        }
        msg.textContent = err.message;
      });
    });
    box.appendChild(msg);
    box.appendChild(go);
  }

  function renderDone() {
    var ok = el('div', 'order-ok');
    ok.appendChild(el('span', 'tick', '✓'));
    ok.appendChild(el('h4', '', 'Order placed'));
    if (orderNo) ok.appendChild(el('small', '', 'Order #' + orderNo));
    ok.appendChild(el('p', '', 'Our partner will contact you shortly.'));
    body.appendChild(ok);
    if (sentItems && sentItems.length) body.appendChild(summary(sentItems, false, sentQuote));
    if (!/client-dashboard\.html/i.test(location.pathname)) {
      var dashLink = el('a', 'btn', 'Open Client Dashboard');
      dashLink.href = 'client-dashboard.html';
      body.appendChild(dashLink);
    } else {
      var viewOrdersBtn = el('button', 'btn', 'View Order Status');
      viewOrdersBtn.type = 'button';
      viewOrdersBtn.addEventListener('click', function () {
        close();
        document.dispatchEvent(new CustomEvent('ig:switch-tab', { detail: { tab: 'orders' } }));
      });
      body.appendChild(viewOrdersBtn);
    }
    var done = el('button', 'btn-alt', 'Close'); done.type = 'button';
    done.style.width = '100%';
    done.addEventListener('click', close);
    body.appendChild(done);
  }

  // ---- Orders sheet ----
  var ORDERS = 'ig_orders';
  var STATUS = { new: 'Order under process', contacted: 'Partner will contact you', closed: 'Completed' };
  function rememberOrder(list, no, quote) {
    var all = read(ORDERS) || [];
    all.unshift({
      order_no: no,
      status: 'new',
      created_at: new Date().toISOString(),
      quote_details: quote || undefined,
      items: list.map(function (i) { return { category: i.catName, module: i.label || i.module, mode: i.mode, expected_budget: i.expected_budget || '' }; })
    });
    localStorage.setItem(ORDERS, JSON.stringify(all.slice(0, 20)));
  }

  var owrap = document.createElement('div');
  owrap.className = 'sheet-wrap';
  owrap.hidden = true;
  owrap.innerHTML =
    '<div class="sheet" role="dialog" aria-modal="true" aria-label="Your orders">' +
    '<button type="button" class="sheet-close" aria-label="Close">&times;</button>' +
    '<div class="sheet-head"><h3>Your orders</h3></div><div class="sheet-body" id="orders-body"></div></div>';
  document.body.appendChild(owrap);
  var obody = owrap.querySelector('#orders-body');
  function closeOrders() { owrap.hidden = true; document.body.style.overflow = ''; }
  owrap.addEventListener('click', function (e) { if (e.target === owrap) closeOrders(); });
  owrap.querySelector('.sheet-close').addEventListener('click', closeOrders);

  function fmtDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  }
  function renderOrders(list) {
    obody.textContent = '';
    if (!list.length) { obody.appendChild(el('p', 'sheet-hint', 'No orders yet. Add services to your cart and place an order.')); return; }
    list.forEach(function (o) {
      var card = el('div', 'order-card');
      var top = el('div', 'order-top');
      top.appendChild(el('span', 'order-status st-' + o.status, STATUS[o.status] || 'Order under process'));
      if (o.order_no) card.appendChild(el('strong', 'order-no', 'Order #' + o.order_no));
      top.appendChild(el('small', '', fmtDate(o.created_at)));
      card.appendChild(top);
      var rawItems = o.items || [];
      var quoteRows = rawItems.filter(function (i) { return i.category === 'Custom Quote' || i.module === 'Quote request'; });
      var nonQuoteRows = rawItems.filter(function (i) { return i.category !== 'Custom Quote' && i.module !== 'Quote request'; });
      if (o.quote_details || quoteRows.length) {
        var st = {};
        (o.order_assignments || []).forEach(function (a) { st[a.work_type] = a.status; });
        var qStatus = st['Custom Quote'] ? ASSIGN[st['Custom Quote']] : (o.order_assignments && o.order_assignments[0] && ASSIGN[o.order_assignments[0].status]) || '';
        card.appendChild(buildQuoteSpecialCard(quoteRows[0] || { label: 'Quote request', mode: (o.quote_details && o.quote_details.work_type) || 'new' }, o.quote_details, { statusText: qStatus }));
      }
      if (nonQuoteRows.length) {
        card.appendChild(orderItems(nonQuoteRows, o.order_assignments));
      }
      obody.appendChild(card);
    });
  }
  function openOrders() {
    owrap.hidden = false; document.body.style.overflow = 'hidden';
    var c = read(CLIENT), local = read(ORDERS) || [];
    obody.textContent = '';
    if (!c || !c.token) { renderOrders(local); return; }
    obody.appendChild(el('p', 'sheet-hint', 'Loading your orders...'));
    fetch(API + '/client/orders', { headers: { Authorization: 'Bearer ' + c.token } })
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (d) { renderOrders(d.data || []); })
      .catch(function () { renderOrders(local); });
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-orders-open]'), function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); openOrders(); });
  });

  function open() {
    if (isControlPanel()) {
      document.dispatchEvent(new CustomEvent('ig:switch-tab', { detail: { tab: 'cart' } }));
      return;
    }
    if (step !== 'done') step = initialStep();
    render();
    wrap.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-cart-open]'), function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); open(); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (!wrap.hidden) close(); if (!owrap.hidden) closeOrders(); } });

  window.IGCart = { add: add, open: open, items: items };
  updateBadges();
  var initialCart = items();
  if (document.getElementById('home-floating-quote') && initialCart.length) showHomeCartToast(initialCart[initialCart.length - 1]);
})();
