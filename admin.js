(function () {
  var API = (window.SITE && window.SITE.apiBase) || '';
  var TOKEN_KEY = 'ig_admin_token';
  var ACTIVE_KEY = 'ig_admin_session_token';
  var META_KEY = 'ig_admin_meta';
  var IDLE_TIMEOUT_MS = 30 * 1000;
  var CHANNEL_NAME = 'ig_admin_presence';
  var EXIT_PAGE = 'index.html';
  var MODE_LABEL = { new: 'New', repair: 'Repairing', renovation: 'Renovation', full_interior: 'Full interior' };
  var TOTAL_QUOTE_CATEGORIES = 13;
  var ORDER_STATUSES = ['new', 'contacted', 'closed'];
  var SECTION_META = {
    orders: { title: 'Orders', sub: 'New incoming unassigned orders ready for assignment' },
    busy: { title: 'Busy Users', sub: 'Partners & Architects currently handling an active order' },
    architect: { title: 'Architects', sub: 'Registered architects filtered separately' },
    partner: { title: 'Partners', sub: 'Registered partners and private skill samples' },
    supplier: { title: 'Suppliers', sub: 'Registered material suppliers' },
    carts: { title: 'Live Carts', sub: 'Items currently in client carts before checkout' },
    complete: { title: 'Complete', sub: 'Completed orders and handovers' },
    cancelled: { title: 'Cancelled', sub: 'Cancelled orders record' },
    decline: { title: 'Decline', sub: 'Declined assignments ready for re-assignment' },
    si: { title: 'SI', sub: 'Site Inspection records' },
    'si-creation': { title: 'SI Creation', sub: 'Create and manage Site Inspections' },
    verification: { title: 'Verification', sub: 'Partner, Architect & Document verification' },
    enquiry: { title: 'Enquiry', sub: 'Incoming enquiries and contact requests' }
  };
  var $ = function (id) { return document.getElementById(id); };

  function readMeta() {
    try {
      var raw = localStorage.getItem(META_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeMeta(meta) {
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {}
  }

  function clearStoredAuth() {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
    try { localStorage.removeItem(ACTIVE_KEY); } catch (e) {}
    try { localStorage.removeItem(META_KEY); } catch (e) {}
  }

  function revokeTokenOnServer(tok) {
    if (!tok || !API) return;
    try {
      if (navigator.sendBeacon) {
        var blob = new Blob([JSON.stringify({ token: tok })], { type: 'application/json' });
        if (navigator.sendBeacon(API + '/admin/logout', blob)) return;
      }
    } catch (e) {}
    try {
      fetch(API + '/admin/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
        body: JSON.stringify({ token: tok }),
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  var loggingOut = false;
  function performLogout(redirect) {
    if (loggingOut) return;
    loggingOut = true;
    var tok = '';
    try { tok = token || sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(ACTIVE_KEY) || ''; } catch (e) {}
    clearStoredAuth();
    revokeTokenOnServer(tok);
    if (typeof BroadcastChannel === 'function') {
      try {
        var bcOut = new BroadcastChannel(CHANNEL_NAME);
        bcOut.postMessage({ type: 'force_logout' });
        bcOut.close();
      } catch (e) {}
    }
    if (redirect !== false) location.replace(EXIT_PAGE);
  }

  function isSessionExpired(meta) {
    if (!meta || !meta.lastActive) return true;
    var now = Date.now();
    if (now - Number(meta.lastActive) >= IDLE_TIMEOUT_MS) return true;
    if (meta.hiddenAt && (now - Number(meta.hiddenAt) >= IDLE_TIMEOUT_MS)) return true;
    if (meta.closedAt && (now - Number(meta.closedAt) >= IDLE_TIMEOUT_MS)) return true;
    return false;
  }

  var token = '';
  try { token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(ACTIVE_KEY) || ''; } catch (e) {}
  var bootMeta = readMeta();
  if (!token || isSessionExpired(bootMeta)) {
    performLogout(true);
    return;
  }
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(ACTIVE_KEY, token);
    bootMeta.lastActive = Date.now();
    bootMeta.hiddenAt = null;
    bootMeta.closedAt = null;
    writeMeta(bootMeta);
  } catch (e) {}

  var awayTimer = null;
  var presenceChannel = null;

  function checkExpiryNow() {
    if (loggingOut) return true;
    var curTok = '';
    try { curTok = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(ACTIVE_KEY) || ''; } catch (e) {}
    if (!curTok || isSessionExpired(readMeta())) {
      performLogout(true);
      return true;
    }
    return false;
  }

  function armAwayTimer(elapsedMs) {
    if (awayTimer) clearTimeout(awayTimer);
    var wait = Math.max(150, IDLE_TIMEOUT_MS - (elapsedMs || 0) + 150);
    awayTimer = setTimeout(checkExpiryNow, wait);
  }

  function markAway() {
    if (loggingOut) return;
    var m = readMeta() || { lastActive: Date.now() };
    var now = Date.now();
    if (!m.hiddenAt) m.hiddenAt = now;
    writeMeta(m);
    armAwayTimer(now - Number(m.hiddenAt));
  }

  function markActive() {
    if (loggingOut) return;
    if (checkExpiryNow()) return;
    if (document.visibilityState === 'hidden') return;
    if (awayTimer) { clearTimeout(awayTimer); awayTimer = null; }
    var m = readMeta() || {};
    m.lastActive = Date.now();
    m.hiddenAt = null;
    m.closedAt = null;
    writeMeta(m);
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') markAway();
    else markActive();
  });
  window.addEventListener('blur', markAway);
  window.addEventListener('focus', markActive);
  window.addEventListener('pageshow', function () {
    if (!checkExpiryNow() && document.visibilityState === 'visible') markActive();
  });
  window.addEventListener('pagehide', function () {
    if (loggingOut) return;
    var m = readMeta() || { lastActive: Date.now() };
    m.closedAt = Date.now();
    if (!m.hiddenAt) m.hiddenAt = Date.now();
    writeMeta(m);
  });
  window.addEventListener('beforeunload', function () {
    if (loggingOut) return;
    var m = readMeta() || { lastActive: Date.now() };
    m.closedAt = Date.now();
    writeMeta(m);
  });

  var lastActTouch = 0;
  function onUserInput() {
    if (document.visibilityState !== 'visible') return;
    var now = Date.now();
    if (now - lastActTouch < 1000) return;
    lastActTouch = now;
    markActive();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (evName) {
    document.addEventListener(evName, onUserInput, { passive: true });
  });

  setInterval(function () {
    if (checkExpiryNow()) return;
    if (document.visibilityState === 'visible' && (!document.hasFocus || document.hasFocus())) {
      var m = readMeta() || {};
      m.lastActive = Date.now();
      m.hiddenAt = null;
      m.closedAt = null;
      writeMeta(m);
    }
  }, 3000);

  if (typeof BroadcastChannel === 'function') {
    try {
      presenceChannel = new BroadcastChannel(CHANNEL_NAME);
      presenceChannel.onmessage = function (ev) {
        if (!ev || !ev.data) return;
        if (ev.data.type === 'ping') {
          if (!loggingOut && !checkExpiryNow()) {
            try { presenceChannel.postMessage({ type: 'pong', ts: Date.now() }); } catch (e) {}
          }
        } else if (ev.data.type === 'force_logout') {
          clearStoredAuth();
          loggingOut = true;
          location.replace(EXIT_PAGE);
        }
      };
    } catch (e) {}
  }

  window.addEventListener('storage', function (e) {
    if (e.key === ACTIVE_KEY && !e.newValue && !loggingOut) {
      clearStoredAuth();
      loggingOut = true;
      location.replace(EXIT_PAGE);
    }
  });

  var msg = $('ad-msg');
  var ordersEl = $('panel-orders');
  var usersEl = $('panel-users');
  var cartsEl = $('panel-carts');
  var stageEl = $('panel-stage');
  var filterUsersBox = $('ad-filters-users');
  var fltOnline = $('flt-online-only');
  var secTitle = $('ad-section-title');
  var secSub = $('ad-section-sub');
  var drawerBtn = $('ad-drawer-btn');
  var drawerClose = $('ad-drawer-close');
  var backdrop = $('ad-backdrop');
  var navItems = Array.prototype.slice.call(document.querySelectorAll('.ad-nav-item'));

  var currentSection = 'orders';
  var cachedOrders = [];
  var assignablePros = [];
  var openUnitAssign = {};
  var mergedByOrder = {};

  function say(text, bad) {
    msg.textContent = text || '';
    msg.style.color = bad ? '#c0392b' : '';
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function line(label, value) {
    var box = el('div');
    box.appendChild(el('p', 'ad-label', label));
    var v = el('p', 'ad-value');
    if (value instanceof Node) v.appendChild(value); else v.textContent = value;
    box.appendChild(v);
    return box;
  }

  function quoteCategoriesLabel(catsOrCount) {
    var count = Array.isArray(catsOrCount) ? catsOrCount.length : Number(catsOrCount || 0);
    if (!count) return 'No categories selected';
    if (count >= TOTAL_QUOTE_CATEGORIES) return 'All categories selected';
    return count + ' categor' + (count === 1 ? 'y' : 'ies') + ' selected';
  }

  function renderCollapsibleCategories(categories) {
    var cats = Array.isArray(categories) ? categories.filter(Boolean) : [];
    if (!cats.length) return el('span', '', '-');
    var wrap = el('span', 'ig-cat-collapse');
    var row = el('span', 'ig-cat-summary-row');
    row.appendChild(el('span', '', quoteCategoriesLabel(cats)));
    var btn = el('button', 'ig-cat-toggle', 'Extend');
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'false');
    var list = el('span', 'ig-cat-expanded');
    list.hidden = true;
    cats.forEach(function (cat) {
      list.appendChild(el('span', 'ig-cat-chip', cat));
    });
    btn.addEventListener('click', function () {
      var expand = !!list.hidden;
      list.hidden = !expand;
      btn.setAttribute('aria-expanded', expand ? 'true' : 'false');
      btn.textContent = expand ? 'Less' : 'Extend';
    });
    row.appendChild(btn);
    wrap.appendChild(row);
    wrap.appendChild(list);
    return wrap;
  }

  function when(value) {
    var d = new Date(value);
    return isNaN(d) ? '' : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function phoneLink(phone) {
    if (!phone) return el('span', '', '-');
    var clean = String(phone).replace(/[^0-9+]/g, '');
    var a = el('a', '', '+91 ' + phone);
    a.href = 'tel:+91' + clean;
    return a;
  }

  function locationNode(addrText, lat, lng) {
    var wrap = el('span');
    wrap.appendChild(document.createTextNode(addrText || '-'));
    var la = Number(lat), ln = Number(lng);
    if (lat != null && lng != null && !isNaN(la) && !isNaN(ln) && (la !== 0 || ln !== 0)) {
      wrap.appendChild(document.createTextNode(' '));
      var a = el('a', '', '(Map)');
      a.href = 'https://www.google.com/maps?q=' + encodeURIComponent(la + ',' + ln);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      wrap.appendChild(a);
    }
    return wrap;
  }

  function isMobile() {
    return window.innerWidth <= 900;
  }

  function openMobileDrawer() {
    document.body.classList.add('drawer-open');
    backdrop.hidden = false;
    drawerBtn.setAttribute('aria-expanded', 'true');
  }

  function closeMobileDrawer() {
    document.body.classList.remove('drawer-open');
    backdrop.hidden = true;
    drawerBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDrawer() {
    if (isMobile()) {
      if (document.body.classList.contains('drawer-open')) closeMobileDrawer();
      else openMobileDrawer();
    } else {
      var collapsed = document.body.classList.toggle('drawer-collapsed');
      drawerBtn.setAttribute('aria-expanded', String(!collapsed));
    }
  }

  drawerBtn.addEventListener('click', toggleDrawer);
  if (drawerClose) drawerClose.addEventListener('click', closeMobileDrawer);
  if (backdrop) backdrop.addEventListener('click', closeMobileDrawer);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) closeMobileDrawer();
  });

  function api(path, options) {
    options = options || {};
    options.headers = Object.assign({ Authorization: 'Bearer ' + token }, options.headers || {});
    return fetch(API + path, options).then(function (r) {
      if (r.status === 401) {
        performLogout(true);
        throw new Error('Session expired');
      }
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.message || d.error || 'Request failed');
        return d;
      });
    });
  }

  function itemRow(item) {
    var row = el('li', 'ad-row');
    row.appendChild(el('b', '', item.category || item.work_type || '-'));
    row.appendChild(el('span', 'ad-chip', item.module || item.work_unit || '-'));
    var mode = item.mode || item.requirement_type;
    row.appendChild(el('span', 'ad-chip', MODE_LABEL[mode] || mode || '-'));
    return row;
  }

  function collapseQuoteDisplayItems(items) {
    var list = Array.isArray(items) ? items : [];
    var quoteRows = list.filter(function (i) {
      return i && ((i.category || i.work_type) === 'Custom Quote' || (i.module || i.work_unit) === 'Quote request');
    });
    if (quoteRows.length <= 1) return list;
    var first = quoteRows[0];
    var nonQuote = list.filter(function (i) {
      return !i || ((i.category || i.work_type) !== 'Custom Quote' && (i.module || i.work_unit) !== 'Quote request');
    });
    return [{
      category: 'Custom Quote (' + quoteRows.length + ' categories)',
      module: 'Quote request',
      mode: first.mode || first.requirement_type || 'new'
    }].concat(nonQuote);
  }

  function itemList(items) {
    var list = el('ul', 'ad-rows');
    var normalized = collapseQuoteDisplayItems(items);
    if (!normalized.length) {
      list.appendChild(el('li', 'ad-row', 'No items'));
      return list;
    }
    normalized.forEach(function (i) { list.appendChild(itemRow(i)); });
    return list;
  }

  function statusPicker(order) {
    var wrap = el('span', 'ad-right');
    if (order.status === 'cancelled' || order.cancelled_by_client) {
      wrap.appendChild(el('span', 'ad-tag st-cancelled', 'Cancelled by Client'));
      return wrap;
    }
    wrap.appendChild(el('span', 'ad-tag st-' + order.status, order.status));
    var select = el('select', 'ad-select');
    select.setAttribute('aria-label', 'Order status');
    ORDER_STATUSES.forEach(function (s) {
      var o = el('option', '', s.charAt(0).toUpperCase() + s.slice(1));
      o.value = s;
      if (s === order.status) o.selected = true;
      select.appendChild(o);
    });
    select.addEventListener('change', function () {
      var next = select.value;
      select.disabled = true;
      say('');
      api('/admin/orders/' + order.id + '/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next })
      })
        .then(function () {
          order.status = next;
          var tag = wrap.querySelector('.ad-tag');
          tag.className = 'ad-tag st-' + next;
          tag.textContent = next;
          say('Order #' + order.order_no + ' marked as ' + next + '.');
          refreshDrawerCounts();
        })
        .catch(function (e) { say(e.message, true); select.value = order.status; })
        .then(function () { select.disabled = false; });
    });
    wrap.appendChild(select);
    return wrap;
  }

  function buildAssignPair(placeholder) {
    var wrap = el('span', 'ad-right');
    wrap.style.display = 'inline-flex';
    wrap.style.gap = '8px';
    wrap.style.alignItems = 'center';

    var roleSel = el('select', 'ad-select');
    roleSel.setAttribute('aria-label', 'Select user role');
    [
      { val: '', label: 'Select type...' },
      { val: 'architect', label: 'Architect' },
      { val: 'partner', label: 'Partner' },
      { val: 'site_inspector', label: 'SI' }
    ].forEach(function (oData) {
      var opt = el('option', '', oData.label);
      opt.value = oData.val;
      if (!oData.val) opt.disabled = true;
      roleSel.appendChild(opt);
    });
    roleSel.value = '';

    var proSel = el('select', 'ad-select');
    proSel.setAttribute('aria-label', 'Select assignee');
    proSel.disabled = true;
    var defOpt = el('option', '', placeholder || 'Select member...');
    defOpt.value = '';
    proSel.appendChild(defOpt);

    roleSel.addEventListener('change', function () {
      var chosenRole = roleSel.value;
      proSel.innerHTML = '';
      var dOpt = el('option', '', placeholder || 'Select member...');
      dOpt.value = '';
      proSel.appendChild(dOpt);

      if (!chosenRole) {
        proSel.disabled = true;
        return;
      }

      var list = assignablePros.filter(function (u) {
        return u.role === chosenRole && u.is_online && !u.is_busy;
      });

      if (!list.length) {
        var noneOpt = el('option', '', 'No free online ' + (chosenRole === 'architect' ? 'Architect' : chosenRole === 'partner' ? 'Partner' : 'SI') + ' available');
        noneOpt.value = '';
        proSel.appendChild(noneOpt);
        proSel.disabled = true;
        return;
      }

      proSel.disabled = false;
      list.forEach(function (u) {
        var roleTag = u.role === 'architect' ? 'Architect' : u.role === 'site_inspector' ? 'SI' : 'Partner';
        var namePart = (u.business_name || u.full_name || u.username || 'Member') + ' (@' + (u.username || '-') + ')';
        var catPart = u.category_name ? ' · ' + u.category_name : '';
        var opt = el('option', '', '[' + roleTag + '] ' + namePart + catPart);
        opt.value = u.id;
        opt.setAttribute('data-username', u.username || '');
        proSel.appendChild(opt);
      });
    });

    wrap.appendChild(roleSel);
    wrap.appendChild(proSel);

    return {
      container: wrap,
      getSelectedId: function () { return proSel.value; },
      getSelectedUsername: function () {
        var opt = proSel.options[proSel.selectedIndex];
        return opt ? (opt.getAttribute('data-username') || '') : '';
      },
      setDisabled: function (b) {
        roleSel.disabled = b;
        proSel.disabled = b || !roleSel.value;
      }
    };
  }

  function assignPillInfo(assignment) {
    var eff = String(assignment.effective_status || assignment.status || '').toLowerCase();
    var cls = 'pending';
    var stateText = 'Waiting Accept';
    if (eff === 'completed') {
      cls = 'completed';
      stateText = 'Completed';
    } else if (assignment.accepted || eff === 'accepted' || eff === 'in_progress') {
      cls = 'accepted';
      stateText = 'Accepted';
    }
    var pro = assignment.assignee || {};
    var roleText = pro.role === 'architect' ? 'Architect' : 'Partner';
    var proLabel = pro.business_name || pro.full_name || (pro.username ? '@' + pro.username : '') || 'Assigned Pro';
    var userHandle = pro.username ? ' (@' + pro.username + ')' : '';
    return {
      cls: cls,
      text: roleText + ': ' + proLabel + userHandle + ' · ' + stateText
    };
  }

  function replaceOrderCard(card, order) {
    if (!card || !card.parentNode) return;
    card.parentNode.replaceChild(orderCard(order), card);
  }

  function submitAssignment(order, payload, busyMsg) {
    say(busyMsg || 'Assigning order...');
    return api('/admin/orders/' + order.id + '/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (d) {
      delete mergedByOrder[order.id];
      say(d.message || ('Assigned to ' + (d.assigned_to || 'Partner/Architect') + '.'));
      return Promise.all([load(currentSection), refreshDrawerCounts()]);
    });
  }

  function orderCard(order) {
    var card = el('article', 'ad-card ad-order-card');
    var client = order.clients || {};
    var where = order.location_name || [order.latitude, order.longitude].filter(Boolean).join(', ') || '-';
    var rawItems = Array.isArray(order.order_items) && order.order_items.length
      ? order.order_items
      : (Array.isArray(order.items) ? order.items.map(function (it, idx) {
          return {
            id: 'legacy_' + order.id + '_' + idx,
            _synthetic: true,
            work_type: it.category || it.work_type || 'General Work',
            work_unit: it.module || it.work_unit || 'Service',
            requirement_type: it.mode || it.requirement_type || 'new',
            assignment_id: null
          };
        }) : []);

    var hero = el('div', 'ad-client-hero');
    var top = el('div', 'ad-top');
    var head = el('div');
    head.appendChild(el('span', 'ad-no', 'Order #' + (order.order_no != null ? order.order_no : '-')));
    head.appendChild(el('span', 'ad-when', ' · ' + when(order.created_at)));
    top.appendChild(head);
    top.appendChild(statusPicker(order));
    hero.appendChild(top);

    var grid = el('div', 'ad-grid');
    grid.appendChild(line('Client Name', client.name || order.client_name || '-'));
    grid.appendChild(line('Mobile Number', phoneLink(client.phone || order.client_phone)));
    grid.appendChild(line('Site Address', locationNode(where, order.latitude, order.longitude)));
    var quoteCategoryCount = order.quote_details && Array.isArray(order.quote_details.categories)
      ? order.quote_details.categories.length
      : 0;
    grid.appendChild(line(
      order.quote_details ? 'Quote Request' : 'Units & Free Pros',
      order.quote_details
        ? quoteCategoriesLabel(quoteCategoryCount || rawItems.length) +
          ' · ' + assignablePros.length + ' free member(s)'
        : rawItems.length + ' unit(s) · ' + assignablePros.length + ' free member(s)'
    ));
    hero.appendChild(grid);
    if (order.quote_details) {
      var quote = order.quote_details;
      var quoteArea = quote.area || {};
      var areaText = [
        quoteArea.bhk ? quoteArea.bhk + ' BHK' : '',
        quoteArea.square_feet ? Number(quoteArea.square_feet).toLocaleString('en-IN') + ' sq. ft.' : '',
        quoteArea.length_feet && quoteArea.width_feet ? quoteArea.length_feet + ' × ' + quoteArea.width_feet + ' ft' :
          quoteArea.length_feet ? 'Length ' + quoteArea.length_feet + ' ft' : quoteArea.width_feet ? 'Width ' + quoteArea.width_feet + ' ft' : ''
      ].filter(Boolean).join(' · ') || '-';
      var quoteGrid = el('div', 'ad-grid');
      quoteGrid.appendChild(line('Property Type', quote.property_type || '-'));
      var catLine = line('Categories', renderCollapsibleCategories(quote.categories));
      catLine.className = 'ad-cat-line';
      quoteGrid.appendChild(catLine);
      quoteGrid.appendChild(line('Work Type', MODE_LABEL[quote.work_type] || quote.work_type || '-'));
      quoteGrid.appendChild(line('Approx. Area', areaText));
      quoteGrid.appendChild(line('Completion Timeline', quote.completion_days ? quote.completion_days + ' days' : '-'));
      quoteGrid.appendChild(line('Site Visit', quote.visit_schedule === 'scheduled' ? 'Selected date · ' + (quote.visit_date || '-') : 'As soon as possible'));
      quoteGrid.appendChild(line('Alternate Contact', quote.alternate_contact || '-'));
      hero.appendChild(quoteGrid);
    }
    card.appendChild(hero);

    var unitsWrap = el('div', 'ad-units-wrap');
    var unitsHead = el('div', 'ad-units-head');
    unitsHead.appendChild(el('p', 'ad-sub', order.quote_details ? 'Custom Quote Request' : 'Category-wise assignments (' + rawItems.length + ')'));
    unitsHead.appendChild(el('span', 'ad-when', order.quote_details
      ? 'One assignment covers the selected categories'
      : 'Assign / Merge uses only free online Partners & Architects'));
    unitsWrap.appendChild(unitsHead);

    var assignments = Array.isArray(order.order_assignments) ? order.order_assignments : [];
    var assignById = {};
    assignments.forEach(function (a) { if (a && a.id) assignById[a.id] = a; });

    if (!mergedByOrder[order.id]) mergedByOrder[order.id] = {};
    var mergedMap = mergedByOrder[order.id];

    var unitsList = el('div', 'ad-units-list');
    var isOrderCancelled = order.status === 'cancelled' || !!order.cancelled_by_client;

    var isQuoteItemFn = function (item) {
      return !!(item && (item.work_type === 'Custom Quote' || item.work_unit === 'Quote request' || item.work_unit === 'quote-request'));
    };
    var quoteItems = rawItems.filter(isQuoteItemFn);
    var regularItems = rawItems.filter(function (item) { return !isQuoteItemFn(item); });

    if (order.quote_details || quoteItems.length > 0) {
      var quoteSourceItems = quoteItems.length ? quoteItems : rawItems;
      var selectedQuoteItems = quoteSourceItems.filter(function (item) { return !item._synthetic && item.id; });
      var assignedQuoteItems = selectedQuoteItems.filter(function (item) {
        var assignment = item.assignment_id && assignById[item.assignment_id];
        return !!(assignment && assignment.partner_id && assignment.status !== 'cancelled' && assignment.status !== 'unassigned');
      });
      var pendingQuoteItems = selectedQuoteItems.filter(function (item) {
        var assignment = item.assignment_id && assignById[item.assignment_id];
        return !assignment || !assignment.partner_id || assignment.status === 'cancelled' || assignment.status === 'unassigned';
      });
      var seenAssignIds = {};
      var activeQuoteAssigns = [];
      var declinedQuoteList = [];
      var seenDeclineKeys = {};
      quoteSourceItems.forEach(function (item) {
        var a = item.assignment_id && assignById[item.assignment_id];
        if (!a) {
          a = assignments.find(function (cand) {
            return cand && cand.partner_id && cand.status !== 'cancelled' && cand.work_type === item.work_type;
          }) || null;
        }
        if (!a) return;
        if (a.partner_id && a.status !== 'cancelled' && a.status !== 'unassigned') {
          if (!seenAssignIds[a.id]) {
            seenAssignIds[a.id] = 1;
            activeQuoteAssigns.push(a);
          }
        } else if (a.last_declined) {
          var dk = (a.last_declined.username || '') + ':' + (a.last_declined.declined_at || '');
          if (!seenDeclineKeys[dk]) {
            seenDeclineKeys[dk] = 1;
            declinedQuoteList.push(a.last_declined);
          }
        }
      });

      var quoteCard = el('div', 'ad-unit-card' + (!pendingQuoteItems.length && activeQuoteAssigns.length && !isOrderCancelled ? ' is-assigned' : ''));
      var quoteMain = el('div', 'ad-unit-main');
      var quoteInfo = el('div', 'ad-unit-info');
      quoteInfo.appendChild(el('span', 'ad-unit-title', 'Custom Quote'));
      var qCatCount = quoteCategoryCount || selectedQuoteItems.length || rawItems.length;
      quoteInfo.appendChild(el('span', 'ad-chip', quoteCategoriesLabel(qCatCount)));
      var qWorkMode = (order.quote_details && order.quote_details.work_type) || (quoteSourceItems[0] && quoteSourceItems[0].requirement_type) || 'new';
      quoteInfo.appendChild(el('span', 'ad-chip', MODE_LABEL[qWorkMode] || qWorkMode));
      quoteMain.appendChild(quoteInfo);

      var quoteActions = el('div', 'ad-unit-actions');
      if (isOrderCancelled) {
        quoteActions.appendChild(el('span', 'ad-declined-pill', 'Order Cancelled & Reversed'));
      } else if (!selectedQuoteItems.length) {
        quoteActions.appendChild(el('span', 'ad-declined-pill', 'Category assignment details unavailable'));
      } else if (pendingQuoteItems.length && pendingQuoteItems.length === selectedQuoteItems.length) {
        declinedQuoteList.forEach(function (ld) {
          quoteActions.appendChild(el('span', 'ad-declined-pill',
            'Declined by @' + (ld.username || '-') + (ld.business_name ? ' (' + ld.business_name + ')' : '') + ' — Ready to Re-assign'));
        });
        var quotePair = buildAssignPair('Pick free member for quote...');
        var quoteAssign = el('button', 'ad-u-btn primary', 'Assign Quote');
        quoteAssign.type = 'button';
        quoteAssign.disabled = !selectedQuoteItems.length;
        quoteAssign.addEventListener('click', function () {
          var pid = quotePair.getSelectedId();
          var puname = quotePair.getSelectedUsername();
          if (!pid) { say('Select role type and member first.', true); return; }
          quoteAssign.disabled = true;
          quotePair.setDisabled(true);
          submitAssignment(order, {
            item_ids: selectedQuoteItems.map(function (item) { return item.id; }),
            partner_id: pid,
            partner_username: puname || undefined
          }, 'Assigning the complete quote request...')
            .catch(function (err) {
              say(err.message, true);
              quoteAssign.disabled = false;
              quotePair.setDisabled(false);
            });
        });
        quoteActions.appendChild(quotePair.container);
        quoteActions.appendChild(quoteAssign);
      } else if (pendingQuoteItems.length) {
        activeQuoteAssigns.forEach(function (a) {
          var pill = assignPillInfo(a);
          quoteActions.appendChild(el('span', 'ad-pro-pill ' + pill.cls, pill.text));
        });
        quoteActions.appendChild(el('span', 'ad-declined-pill', assignedQuoteItems.length + ' assigned · ' + pendingQuoteItems.length + ' remaining'));
        var remainingPair = buildAssignPair('Pick free member for remaining...');
        var remainingAssign = el('button', 'ad-u-btn primary', 'Assign Remaining');
        remainingAssign.type = 'button';
        remainingAssign.addEventListener('click', function () {
          var pid = remainingPair.getSelectedId();
          var puname = remainingPair.getSelectedUsername();
          if (!pid) { say('Select role type and member first.', true); return; }
          remainingAssign.disabled = true;
          remainingPair.setDisabled(true);
          submitAssignment(order, {
            item_ids: pendingQuoteItems.map(function (item) { return item.id; }),
            partner_id: pid,
            partner_username: puname || undefined
          }, 'Assigning remaining quote categories...')
            .catch(function (err) {
              say(err.message, true);
              remainingAssign.disabled = false;
              remainingPair.setDisabled(false);
            });
        });
        quoteActions.appendChild(remainingPair.container);
        quoteActions.appendChild(remainingAssign);
      } else if (activeQuoteAssigns.length) {
        activeQuoteAssigns.forEach(function (a) {
          var pill = assignPillInfo(a);
          quoteActions.appendChild(el('span', 'ad-pro-pill ' + pill.cls, pill.text));
        });
      } else {
        quoteActions.appendChild(el('span', 'ad-pro-pill', 'Assigned'));
      }
      quoteMain.appendChild(quoteActions);
      quoteCard.appendChild(quoteMain);
      unitsList.appendChild(quoteCard);
    }

    if (!(order.quote_details || quoteItems.length > 0) && !rawItems.length) {
      unitsList.appendChild(el('div', 'ad-empty', 'No units found on this order.'));
    } else if (regularItems.length) {
      regularItems.forEach(function (item, idx) {
        var itemKey = String(item.id || (order.id + '_' + idx));
        var a = item.assignment_id ? assignById[item.assignment_id] : null;
        if (!a) {
          a = assignments.find(function (cand) {
            return cand && cand.partner_id && cand.status !== 'cancelled' && cand.work_type === item.work_type;
          }) || null;
        }
        var isAssigned = !isOrderCancelled && !!(a && a.partner_id && a.status !== 'cancelled' && a.status !== 'unassigned');
        if ((isAssigned || isOrderCancelled) && mergedMap[itemKey]) delete mergedMap[itemKey];
        var isMerged = !isOrderCancelled && !isAssigned && !!mergedMap[itemKey];

        var uCard = el('div', 'ad-unit-card' + (isMerged ? ' is-merged' : '') + (isAssigned ? ' is-assigned' : ''));
        var uMain = el('div', 'ad-unit-main');

        var uInfo = el('div', 'ad-unit-info');
        uInfo.appendChild(el('span', 'ad-unit-title', item.work_unit || item.work_type || 'Unit'));
        uInfo.appendChild(el('span', 'ad-chip', item.work_type || '-'));
        uInfo.appendChild(el('span', 'ad-chip', MODE_LABEL[item.requirement_type] || item.requirement_type || 'New'));
        if (a && a.is_combo) uInfo.appendChild(el('span', 'ad-chip', 'COMBO'));
        uMain.appendChild(uInfo);

        var uActions = el('div', 'ad-unit-actions');
        if (isOrderCancelled) {
          uActions.appendChild(el('span', 'ad-declined-pill', 'Order Cancelled & Reversed'));
        } else if (isAssigned) {
          var pill = assignPillInfo(a);
          uActions.appendChild(el('span', 'ad-pro-pill ' + pill.cls, pill.text));
        } else if (a && a.last_declined) {
          var ld = a.last_declined;
          uActions.appendChild(el('span', 'ad-declined-pill',
            'Declined by @' + (ld.username || '-') + (ld.business_name ? ' (' + ld.business_name + ')' : '') + ' — Ready to Re-assign'));
        }

        var btnAssign = el('button', 'ad-u-btn primary', openUnitAssign[itemKey] ? 'Close' : 'Assign');
        btnAssign.type = 'button';
        btnAssign.disabled = isOrderCancelled || isAssigned || !!item._synthetic;
        if (isAssigned) btnAssign.title = 'Unit is already assigned';
        btnAssign.addEventListener('click', function () {
          openUnitAssign[itemKey] = !openUnitAssign[itemKey];
          replaceOrderCard(card, order);
        });

        var btnMerge = el('button', 'ad-u-btn merge' + (isMerged ? ' active' : ''), isMerged ? 'Merged ✓' : 'Merge');
        btnMerge.type = 'button';
        btnMerge.disabled = isOrderCancelled || isAssigned || !!item._synthetic;
        if (isAssigned) btnMerge.title = 'Already assigned unit cannot be merged';
        btnMerge.addEventListener('click', function () {
          if (mergedMap[itemKey]) delete mergedMap[itemKey];
          else mergedMap[itemKey] = item;
          openUnitAssign[itemKey] = false;
          replaceOrderCard(card, order);
        });

        uActions.appendChild(btnAssign);
        uActions.appendChild(btnMerge);
        uMain.appendChild(uActions);
        uCard.appendChild(uMain);

        if (!isOrderCancelled && !isAssigned && !item._synthetic && openUnitAssign[itemKey]) {
          var pop = el('div', 'ad-assign-pop');
          var unitPair = buildAssignPair('Pick free member for ' + (item.work_unit || item.work_type) + '...');
          var confirmBtn = el('button', 'ad-u-btn primary', 'Confirm Assign');
          confirmBtn.type = 'button';
          var cancelBtn = el('button', 'ad-u-btn', 'Cancel');
          cancelBtn.type = 'button';

          confirmBtn.addEventListener('click', function () {
            var pid = unitPair.getSelectedId();
            var puname = unitPair.getSelectedUsername();
            if (!pid) { say('Select role type and member first.', true); return; }
            confirmBtn.disabled = true;
            cancelBtn.disabled = true;
            unitPair.setDisabled(true);
            submitAssignment(order, {
              item_id: item.id,
              partner_id: pid,
              partner_username: puname || undefined,
              work_type: item.work_type
            }, 'Verifying username & assigning contract...')
              .then(function () {
                openUnitAssign[itemKey] = false;
              })
              .catch(function (e) {
                say(e.message, true);
                confirmBtn.disabled = false;
                cancelBtn.disabled = false;
                unitPair.setDisabled(false);
              });
          });

          cancelBtn.addEventListener('click', function () {
            openUnitAssign[itemKey] = false;
            replaceOrderCard(card, order);
          });

          pop.appendChild(unitPair.container);
          pop.appendChild(confirmBtn);
          pop.appendChild(cancelBtn);
          uCard.appendChild(pop);
        }

        unitsList.appendChild(uCard);
      });
    }
    unitsWrap.appendChild(unitsList);

    var mergedKeys = isOrderCancelled ? [] : Object.keys(mergedMap);
    if (mergedKeys.length > 0) {
      var comboBar = el('div', 'ad-combo-bar');
      var comboTop = el('div', 'ad-combo-top');
      comboTop.appendChild(el('span', 'ad-combo-title',
        'Combo Bundle: ' + mergedKeys.length + ' unit(s) merged' +
        (mergedKeys.length < 2 ? ' (pick at least 2 units to Combo Assign)' : '')
      ));
      var clearBtn = el('button', 'ad-u-btn', 'Clear Merge');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', function () {
        mergedByOrder[order.id] = {};
        replaceOrderCard(card, order);
      });
      comboTop.appendChild(clearBtn);
      comboBar.appendChild(comboTop);

      var chips = el('div', 'ad-combo-chips');
      var selectedIds = [];
      mergedKeys.forEach(function (k) {
        var it = mergedMap[k];
        if (!it) return;
        selectedIds.push(it.id);
        chips.appendChild(el('span', 'ad-chip', (it.work_unit || it.work_type) + ' · ' + (it.work_type || '')));
      });
      comboBar.appendChild(chips);

      var controls = el('div', 'ad-combo-controls');
      var comboPair = buildAssignPair('Pick free member for Combo (' + selectedIds.length + ' units)...');
      var comboBtn = el('button', 'ad-u-btn combo',
        selectedIds.length >= 2 ? ('Combo Assign (' + selectedIds.length + ' units)') : 'Select 2+ units to Combo Assign');
      comboBtn.type = 'button';
      comboBtn.disabled = selectedIds.length < 2;

      comboBtn.addEventListener('click', function () {
        var pid = comboPair.getSelectedId();
        var puname = comboPair.getSelectedUsername();
        if (!pid) { say('Select role type and member first.', true); return; }
        comboBtn.disabled = true;
        comboPair.setDisabled(true);
        clearBtn.disabled = true;
        submitAssignment(order, {
          item_ids: selectedIds,
          partner_id: pid,
          partner_username: puname || undefined
        }, 'Verifying username & creating combo contract...')
          .catch(function (e) {
            say(e.message, true);
            comboBtn.disabled = false;
            comboPair.setDisabled(false);
            clearBtn.disabled = false;
          });
      });

      controls.appendChild(comboPair.container);
      controls.appendChild(comboBtn);
      comboBar.appendChild(controls);
      unitsWrap.appendChild(comboBar);
    }

    card.appendChild(unitsWrap);
    return card;
  }

  function userCard(u) {
    var card = el('article', 'ad-card');
    var top = el('div', 'ad-top');
    var head = el('div');
    head.appendChild(el('span', 'ad-no', (u.business_name || u.full_name || u.username || 'User') + ' '));
    head.appendChild(el('span', 'ad-chip', (u.role || '').toUpperCase()));
    if (u.ig_id) head.appendChild(el('span', 'ad-chip', u.ig_id));
    top.appendChild(head);

    var right = el('div', 'ad-right');
    if (u.is_busy) right.appendChild(el('span', 'ad-tag st-busy', 'Busy'));
    right.appendChild(el('span', 'ad-tag ' + (u.is_online ? 'st-online' : 'st-offline'), u.is_online ? 'Online' : 'Offline'));
    top.appendChild(right);
    card.appendChild(top);

    var grid = el('div', 'ad-grid');
    grid.appendChild(line('Aadhaar Full Name', u.full_name || '-'));
    grid.appendChild(line('Username & Mobile', '@' + (u.username || '-') + ' · +91 ' + (u.phone || '-')));
    grid.appendChild(line('Category / Skill', (u.category_name || '-') + ' · ' + (u.skill_level || 'intermediate')));
    grid.appendChild(line('City / Address', [u.city, u.state].filter(Boolean).join(', ') || u.address || '-'));
    card.appendChild(grid);

    if (u.role === 'partner') {
      var privSamples = u.private_samples || [];
      card.appendChild(el('p', 'ad-sub', 'Partner Private Skill Evaluation Samples (' + privSamples.length + ')'));
      if (!privSamples.length) {
        card.appendChild(el('p', 'ad-when', 'No private samples uploaded yet by this partner.'));
      } else {
        var sgrid = el('div', 'ad-samples-grid');
        privSamples.forEach(function (s) {
          var box = el('div', 'ad-sample-item');
          var im = el('img');
          im.src = s.image_url || 'assets/logo-square.png';
          im.alt = s.title || 'Private sample';
          im.onerror = function () { im.onerror = null; im.src = 'assets/logo-square.png'; };
          box.appendChild(im);
          box.appendChild(el('div', '', s.title || 'Work Sample'));
          sgrid.appendChild(box);
        });
        card.appendChild(sgrid);
      }
    }
    return card;
  }

  function busyUserCard(u) {
    var card = el('article', 'ad-card');
    var top = el('div', 'ad-top');
    var head = el('div');
    head.appendChild(el('span', 'ad-no', (u.business_name || u.full_name || u.username || 'User') + ' '));
    head.appendChild(el('span', 'ad-chip', (u.role || '').toUpperCase()));
    if (u.ig_id) head.appendChild(el('span', 'ad-chip', u.ig_id));
    top.appendChild(head);

    var right = el('div', 'ad-right');
    right.appendChild(el('span', 'ad-tag st-busy', 'BUSY'));
    right.appendChild(el('span', 'ad-tag ' + (u.is_online ? 'st-online' : 'st-offline'), u.is_online ? 'Online' : 'Offline'));
    top.appendChild(right);
    card.appendChild(top);

    var grid = el('div', 'ad-grid');
    grid.appendChild(line('Business & Username', (u.business_name || '-') + ' (@' + (u.username || '-') + ')'));
    grid.appendChild(line('Full Name & Mobile', (u.full_name || '-') + ' · +91 ' + (u.phone || '-')));
    grid.appendChild(line('Category', u.category_name || (u.role === 'architect' ? 'Architect' : 'Partner')));
    grid.appendChild(line('City / Address', [u.city, u.state].filter(Boolean).join(', ') || u.address || '-'));
    card.appendChild(grid);

    var active = Array.isArray(u.active_orders) ? u.active_orders : [];
    card.appendChild(el('p', 'ad-sub', 'Active Assigned Order(s) (' + active.length + ')'));
    if (!active.length) {
      card.appendChild(el('p', 'ad-when', 'No active order details available.'));
    } else {
      var list = el('div', 'ad-units-list');
      active.forEach(function (ao) {
        var box = el('div', 'ad-busy-order');
        var headLine = el('div', 'ad-top');
        headLine.style.marginBottom = '4px';
        var left = el('div');
        left.appendChild(el('strong', '', 'Order #' + (ao.order_no != null ? ao.order_no : '-')));
        if (ao.is_combo) {
          left.appendChild(document.createTextNode(' '));
          left.appendChild(el('span', 'ad-chip', 'COMBO'));
        }
        headLine.appendChild(left);
        var stText = ao.accepted || ao.effective_status === 'in_progress' || ao.effective_status === 'accepted'
          ? 'Accepted · In Progress'
          : 'Waiting Accept';
        headLine.appendChild(el('span', 'ad-pro-pill ' + (ao.accepted ? 'accepted' : 'pending'), stText));
        box.appendChild(headLine);
        box.appendChild(el('div', '', 'Work: ' + (ao.work_type || '-')));
        box.appendChild(el('div', '', 'Client: ' + (ao.client_name || '-') + ' · Address: ' + (ao.location_name || '-')));
        list.appendChild(box);
      });
      card.appendChild(list);
    }
    return card;
  }

  function cartCard(cart) {
    var card = el('article', 'ad-card');
    var top = el('div', 'ad-top');
    var head = el('div');
    head.appendChild(el('span', 'ad-no', 'Cart'));
    head.appendChild(el('span', 'ad-when', ' updated ' + when(cart.updated_at)));
    top.appendChild(head);
    top.appendChild(el('span', 'ad-chip', (cart.items || []).length + ' item(s)'));
    card.appendChild(top);

    var client = cart.clients || {};
    var grid = el('div', 'ad-grid');
    grid.appendChild(line('Client', client.name || '-'));
    grid.appendChild(line('Mobile', phoneLink(client.phone)));
    grid.appendChild(line('Location', client.location_name || '-'));
    card.appendChild(grid);

    card.appendChild(el('p', 'ad-sub', 'In cart now'));
    card.appendChild(itemList(cart.items));
    return card;
  }

  function render(target, rows, build, emptyText) {
    target.textContent = '';
    if (!rows.length) {
      target.appendChild(el('p', 'ad-empty', emptyText));
      return;
    }
    rows.forEach(function (r) { target.appendChild(build(r)); });
  }

  function hasActiveAssignment(a) {
    return !!(a && a.partner_id && a.status !== 'cancelled' && a.status !== 'unassigned' && a.status !== 'declined');
  }

  function isAssignmentDeclined(a) {
    if (!a) return false;
    if (a.status === 'declined') return true;
    if (a.last_declined && (!a.partner_id || a.status === 'unassigned' || a.status === 'cancelled')) return true;
    return false;
  }

  function categorizeOrders(orders) {
    var incoming = [];
    var complete = [];
    var cancelled = [];
    var decline = [];

    (orders || []).forEach(function (o) {
      if (!o) return;
      if (o.status === 'cancelled' || o.cancelled_by_client) {
        cancelled.push(o);
        return;
      }
      if (o.status === 'closed' || o.status === 'completed') {
        complete.push(o);
        return;
      }

      var assigns = Array.isArray(o.order_assignments) ? o.order_assignments : [];
      if (o.status === 'declined' || assigns.some(isAssignmentDeclined)) {
        decline.push(o);
        return;
      }

      var items = Array.isArray(o.order_items) ? o.order_items : [];
      var assignById = {};
      assigns.forEach(function (a) { if (a && a.id) assignById[a.id] = a; });

      var hasActiveAny = assigns.some(hasActiveAssignment);
      var hasUnassignedUnit = false;
      if (items.length) {
        hasUnassignedUnit = items.some(function (item) {
          var a = item.assignment_id && assignById[item.assignment_id];
          if (!a) {
            a = assigns.find(function (cand) {
              return hasActiveAssignment(cand) && cand.work_type === item.work_type;
            }) || null;
          }
          return !hasActiveAssignment(a);
        });
      } else {
        hasUnassignedUnit = !hasActiveAny;
      }

      if ((o.status === 'new' || !o.status) && hasUnassignedUnit) {
        incoming.push(o);
      }
    });

    return {
      orders: incoming,
      complete: complete,
      cancelled: cancelled,
      decline: decline
    };
  }

  function applyOrderCounts(grouped) {
    setCount('cnt-orders', grouped.orders.length);
    setCount('cnt-complete', grouped.complete.length);
    setCount('cnt-cancelled', grouped.cancelled.length);
    setCount('cnt-decline', grouped.decline.length);
  }

  function setCount(id, val) {
    var node = $(id);
    if (node) node.textContent = String(val);
  }

  function refreshDrawerCounts() {
    var kycCountP = window.IGKycStore
      ? window.IGKycStore.listAll(token).then(function (rows) {
          var pendingCount = (rows || []).filter(function (r) { return (r.status || 'pending') === 'pending'; }).length;
          setCount('cnt-verification', pendingCount);
        }).catch(function () { return null; })
      : Promise.resolve(null);

    return Promise.all([
      api('/admin/orders').then(function (d) {
        cachedOrders = d.data || [];
        applyOrderCounts(categorizeOrders(cachedOrders));
      }).catch(function () { return null; }),
      api('/admin/users?online=false').then(function (d) {
        var list = d.data || [];
        setCount('cnt-architect', list.filter(function (u) { return u.role === 'architect'; }).length);
        setCount('cnt-partner', list.filter(function (u) { return u.role === 'partner'; }).length);
        setCount('cnt-supplier', list.filter(function (u) { return u.role === 'supplier'; }).length);
        setCount('cnt-busy', list.filter(function (u) { return !!u.is_busy; }).length);
      }).catch(function () { return null; }),
      api('/admin/carts').then(function (d) {
        setCount('cnt-carts', (d.data || []).length);
      }).catch(function () { return null; }),
      kycCountP
    ]);
  }

  function fetchAssignablePool() {
    return api('/admin/users?assignable=true').then(function (d) {
      assignablePros = (d.data || []).filter(function (u) {
        return (u.role === 'partner' || u.role === 'architect' || u.role === 'site_inspector') && u.is_online && !u.is_busy;
      });
    }).catch(function () { assignablePros = []; });
  }

  // ---- Admin Verification & Google Meet Video Call KYC ----
  var kycFilter = 'pending';
  var imgModal = $('ad-img-modal');
  var imgFull = $('ad-img-full');
  var imgTitle = $('ad-img-title');
  var imgClose = $('ad-img-close');

  function openImgModal(title, src) {
    if (!imgModal || !imgFull || !src) return;
    if (imgTitle) imgTitle.textContent = title || 'Document Preview';
    imgFull.src = src;
    imgModal.hidden = false;
  }
  if (imgClose) {
    imgClose.addEventListener('click', function () {
      if (imgModal) imgModal.hidden = true;
      if (imgFull) imgFull.removeAttribute('src');
    });
  }
  if (imgModal) {
    imgModal.addEventListener('click', function (e) {
      if (e.target === imgModal) {
        imgModal.hidden = true;
        if (imgFull) imgFull.removeAttribute('src');
      }
    });
  }

  function buildGoogleSignInBtn() {
    var btn = el('button', 'gsi-material-button');
    btn.type = 'button';
    btn.innerHTML =
      '<div class="gsi-material-button-icon">' +
      '<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display:block;">' +
      '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>' +
      '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>' +
      '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>' +
      '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>' +
      '</svg></div>' +
      '<span>Sign in with Google</span>';
    btn.addEventListener('click', function () {
      if (!window.IGMeet) { say('Google Meet module is loading. Please try again.', true); return; }
      btn.disabled = true;
      window.IGMeet.signIn()
        .then(function () {
          say('Google Meet connected! You can now auto-generate KYC video call rooms.');
          if (currentSection === 'verification') load('verification');
        })
        .catch(function (err) {
          btn.disabled = false;
          var errMsg = (err && err.message) || 'Google sign-in popup could not complete.';
          say(errMsg + ' You can still use "Instant Meet Link" on any card below.', true);
        });
    });
    return btn;
  }

  function buildMeetStatusBar() {
    var bar = el('div', 'ad-meet-bar');
    var info = el('div', 'ad-meet-bar-info');
    var st = window.IGMeet ? window.IGMeet.getState() : { connected: false, email: '' };
    if (st.connected) {
      info.appendChild(el('strong', '', 'Google Meet Video Call System Ready'));
      info.appendChild(el('span', '', (st.email || 'Google Account Connected') + ' · Click "Video Call (Google Meet)" on any request to auto-create & send a Meet room.'));
      bar.appendChild(info);
      var outBtn = el('button', 'ad-u-btn', 'Disconnect Google');
      outBtn.type = 'button';
      outBtn.addEventListener('click', function () {
        if (!window.IGMeet) return;
        window.IGMeet.signOut().then(function () {
          if (currentSection === 'verification') load('verification');
        });
      });
      bar.appendChild(outBtn);
    } else {
      info.appendChild(el('strong', '', 'Google Meet KYC Video Call System'));
      info.appendChild(el('span', '', 'Connect Google for 1-click auto Meet rooms, or use "Instant Meet Link" on any card below.'));
      bar.appendChild(info);
      bar.appendChild(buildGoogleSignInBtn());
    }
    return bar;
  }

  function verificationCard(rec, queueIndex) {
    var card = el('article', 'ad-card');
    var st = rec.status || 'pending';

    // 1. Header in proper queue order
    var top = el('div', 'ad-top');
    var head = el('div');
    var qLabel = st === 'pending' ? ('Queue #' + (queueIndex + 1) + ' · ') : '';
    head.appendChild(el('span', 'ad-no', qLabel + (rec.full_name || rec.business_name || rec.username || 'Applicant') + ' '));
    head.appendChild(el('span', 'ad-chip', (rec.role || 'partner').toUpperCase()));
    if (rec.ig_id) head.appendChild(el('span', 'ad-chip', rec.ig_id));
    head.appendChild(el('span', 'ad-when', ' requested ' + when(rec.requested_at || rec.updated_at)));
    top.appendChild(head);

    var tagCls = st === 'approved' ? 'st-online' : st === 'rejected' ? 'st-cancelled' : (rec.meet_url ? 'st-contacted' : 'st-new');
    var tagTxt = st === 'approved' ? 'Approved' : st === 'rejected' ? 'Rejected' : (rec.meet_url ? 'Call Ready' : 'Pending Callback');
    top.appendChild(el('span', 'ad-tag ' + tagCls, tagTxt));
    card.appendChild(top);

    // 2. Proper Ordered Overview Grid of User Details
    card.appendChild(el('p', 'ad-sub', '1. Applicant Details Overview'));
    var grid = el('div', 'ad-grid');
    grid.appendChild(line('Full Name (Aadhaar)', rec.full_name || '-'));
    grid.appendChild(line('DOB & Age', (rec.date_of_birth || '-') + (rec.age != null ? ' (' + rec.age + ' yrs)' : '')));
    grid.appendChild(line('Mobile Number', phoneLink(rec.phone)));
    grid.appendChild(line('Username', rec.username ? '@' + rec.username : '-'));
    grid.appendChild(line('Business / Shop', rec.business_name || '-'));
    if (rec.role === 'partner' || rec.role === 'supplier') {
      grid.appendChild(line('Category', rec.category_name || '-'));
    }
    if (rec.role === 'partner' || rec.role === 'architect') {
      grid.appendChild(line('Skill / Level', rec.skill_level || 'intermediate'));
    }
    if (rec.role === 'partner') {
      grid.appendChild(line('Solo / Team', rec.has_team ? ('Team' + (rec.team_members_count ? ' (' + rec.team_members_count + ')' : '')) : 'Solo'));
    }
    if (rec.role === 'architect') {
      grid.appendChild(line('Experience & Courses', (rec.experience_years != null ? rec.experience_years + ' yr(s)' : '-') + ' · ' + (rec.courses_completed || '-')));
      grid.appendChild(line('Design Software', rec.design_software || '-'));
    }
    if (rec.role === 'supplier') {
      grid.appendChild(line('Shop History', rec.shop_years != null ? rec.shop_years + ' yr(s)' : '-'));
    }
    grid.appendChild(line('Full Address', [rec.address, rec.city, rec.state, rec.pincode].filter(Boolean).join(', ') || '-'));
    card.appendChild(grid);

    // 3. KYC Documents (Aadhaar Front, Aadhaar Back, Current Selfie)
    card.appendChild(el('p', 'ad-sub', '2. Aadhaar Card & Current Selfie'));
    var docsGrid = el('div', 'ad-kyc-docs');
    [
      ['Aadhaar Front', rec.aadhaar_front_url],
      ['Aadhaar Back', rec.aadhaar_back_url],
      ['Current Selfie', rec.selfie_url]
    ].forEach(function (pair) {
      var box = el('div', 'ad-kyc-doc');
      var btn = document.createElement('button');
      btn.type = 'button';
      var im = document.createElement('img');
      im.src = pair[1] || 'assets/logo-square.png';
      im.alt = pair[0];
      im.onerror = function () { im.onerror = null; im.src = 'assets/logo-square.png'; };
      btn.appendChild(im);
      btn.addEventListener('click', function () {
        if (pair[1]) openImgModal((rec.full_name || 'Applicant') + ' · ' + pair[0], pair[1]);
      });
      box.appendChild(btn);
      var cap = el('div', 'ad-kyc-doc-cap');
      cap.appendChild(el('span', '', pair[0]));
      cap.appendChild(el('span', '', pair[1] ? 'Zoom' : 'Missing'));
      box.appendChild(cap);
      docsGrid.appendChild(box);
    });
    card.appendChild(docsGrid);

    if (st === 'rejected' && rec.rejection_reason) {
      var rejNote = el('p', 'ad-when', 'Rejection Reason: ' + rec.rejection_reason);
      rejNote.style.color = '#b91c1c';
      rejNote.style.marginTop = '10px';
      card.appendChild(rejNote);
    }

    // 4. Google Meet Video Call + Approve / Reject Actions
    var actions = el('div', 'ad-kyc-actions');
    var meetRow = el('div', 'ad-kyc-meet-row');
    var meetInfo = el('div');
    meetInfo.appendChild(el('strong', '', rec.meet_url ? 'Google Meet KYC Call Link Ready' : '3. KYC Video Call (Google Meet)'));
    var subText = rec.meet_url
      ? ('Code: ' + (rec.meet_code || 'Meet Room') + ' · Sent to applicant KYC screen')
      : 'Start a live Google Meet call to verify Aadhaar & live face with the applicant.';
    var subEl = el('div', 'ad-when', subText);
    meetInfo.appendChild(subEl);
    meetRow.appendChild(meetInfo);

    var meetBtns = el('div', 'ad-right');
    if (rec.meet_url) {
      var joinA = el('a', 'ad-btn-meet', 'Open Meet Call');
      joinA.href = rec.meet_url;
      joinA.target = '_blank';
      joinA.rel = 'noopener noreferrer';
      meetBtns.appendChild(joinA);

      var copyBtn = el('button', 'ad-u-btn', 'Copy Link');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(rec.meet_url).then(function () {
            copyBtn.textContent = 'Copied';
            setTimeout(function () { copyBtn.textContent = 'Copy Link'; }, 1600);
          });
        }
      });
      meetBtns.appendChild(copyBtn);
    }

    var startMeetBtn = el('button', 'ad-btn-meet', rec.meet_url ? 'Auto New Meet' : 'Video Call (Google Meet)');
    startMeetBtn.type = 'button';

    var manualToggleBtn = el('button', 'ad-u-btn', 'Instant Meet Link');
    manualToggleBtn.type = 'button';

    var manualBox = el('div', 'ad-reject-box');
    manualBox.style.background = '#eff6ff';
    manualBox.style.borderColor = '#93c5fd';
    manualBox.hidden = true;

    var openNewMeet = el('a', 'ad-btn-meet', '1. Open meet.google.com/new');
    openNewMeet.href = 'https://meet.google.com/new';
    openNewMeet.target = '_blank';
    openNewMeet.rel = 'noopener noreferrer';

    var meetUrlInput = document.createElement('input');
    meetUrlInput.type = 'url';
    meetUrlInput.style.borderColor = '#93c5fd';
    meetUrlInput.placeholder = '2. Paste Google Meet link (https://meet.google.com/...)';
    if (rec.meet_url) meetUrlInput.value = rec.meet_url;

    var saveMeetUrlBtn = el('button', 'ad-u-btn primary', 'Send to User');
    saveMeetUrlBtn.type = 'button';
    saveMeetUrlBtn.addEventListener('click', function () {
      var rawUrl = (meetUrlInput.value || '').trim();
      if (!/^https:\/\/meet\.google\.com\/[a-z0-9-]+/i.test(rawUrl)) {
        say('Valid Google Meet URL enter karein (e.g. https://meet.google.com/abc-defg-hij).', true);
        meetUrlInput.focus();
        return;
      }
      saveMeetUrlBtn.disabled = true;
      var codeMatch = rawUrl.match(/meet\.google\.com\/([a-z0-9-]+)/i);
      window.IGKycStore.attachMeetLink(rec.id, {
        meet_url: rawUrl,
        meet_code: codeMatch ? codeMatch[1] : '',
        created_by: 'Admin Meet Link'
      }, token).then(function () {
        say('Google Meet link saved and sent to applicant!');
        load('verification');
      }).catch(function (err) {
        saveMeetUrlBtn.disabled = false;
        say((err && err.message) || 'Could not save Meet link.', true);
      });
    });

    manualBox.appendChild(openNewMeet);
    manualBox.appendChild(meetUrlInput);
    manualBox.appendChild(saveMeetUrlBtn);

    manualToggleBtn.addEventListener('click', function () {
      manualBox.hidden = !manualBox.hidden;
      if (!manualBox.hidden) meetUrlInput.focus();
    });

    startMeetBtn.addEventListener('click', function () {
      if (!window.IGMeet) { manualBox.hidden = false; return; }
      startMeetBtn.disabled = true;
      startMeetBtn.textContent = 'Creating Meet Room...';
      window.IGMeet.createMeetSpace()
        .then(function (meetInfoRes) {
          return window.IGKycStore.attachMeetLink(rec.id, meetInfoRes, token);
        })
        .then(function (updated) {
          say('Google Meet room created (' + updated.meet_url + ') and sent to applicant.');
          load('verification');
        })
        .catch(function (err) {
          startMeetBtn.disabled = false;
          startMeetBtn.textContent = rec.meet_url ? 'Auto New Meet' : 'Video Call (Google Meet)';
          manualBox.hidden = false;
          say(((err && err.message) || 'Could not auto-create Google Meet room.') + ' Use "1. Open meet.google.com/new" and paste the link.', true);
        });
    });
    meetBtns.appendChild(startMeetBtn);
    meetBtns.appendChild(manualToggleBtn);
    meetRow.appendChild(meetBtns);
    actions.appendChild(meetRow);
    actions.appendChild(manualBox);

    // Approve & Reject buttons below Video Call
    var decRow = el('div', 'ad-kyc-decision-row');
    var appBtn = el('button', 'ad-btn-approve', st === 'approved' ? 'Approved' : 'Approve');
    appBtn.type = 'button';
    appBtn.disabled = st === 'approved';

    var rejBtn = el('button', 'ad-btn-reject', st === 'rejected' ? 'Rejected' : 'Reject');
    rejBtn.type = 'button';

    var rejBox = el('div', 'ad-reject-box');
    rejBox.hidden = true;
    var rejInput = document.createElement('input');
    rejInput.type = 'text';
    rejInput.maxLength = 240;
    rejInput.placeholder = 'Rejection reason (e.g., Aadhaar blurry or selfie mismatch)...';
    var rejConfirm = el('button', 'ad-btn-reject', 'Confirm Reject');
    rejConfirm.type = 'button';
    rejConfirm.style.flex = '0 0 auto';
    rejConfirm.style.minHeight = '36px';
    var rejCancel = el('button', 'ad-u-btn', 'Cancel');
    rejCancel.type = 'button';
    rejBox.appendChild(rejInput);
    rejBox.appendChild(rejConfirm);
    rejBox.appendChild(rejCancel);

    appBtn.addEventListener('click', function () {
      appBtn.disabled = true;
      rejBtn.disabled = true;
      appBtn.textContent = 'Approving...';
      window.IGKycStore.decide(rec.id, 'approved', '', token)
        .then(function () {
          say('Applicant KYC Approved! User can now proceed to Onboarding & Payment.');
          load('verification');
          refreshDrawerCounts();
        })
        .catch(function (err) {
          appBtn.disabled = false;
          rejBtn.disabled = false;
          appBtn.textContent = 'Approve';
          say((err && err.message) || 'Could not approve KYC.', true);
        });
    });

    rejBtn.addEventListener('click', function () {
      rejBox.hidden = !rejBox.hidden;
      if (!rejBox.hidden) rejInput.focus();
    });
    rejCancel.addEventListener('click', function () {
      rejBox.hidden = true;
    });
    rejConfirm.addEventListener('click', function () {
      var reason = (rejInput.value || '').trim() || 'Documents or video verification incomplete.';
      rejConfirm.disabled = true;
      appBtn.disabled = true;
      window.IGKycStore.decide(rec.id, 'rejected', reason, token)
        .then(function () {
          say('Applicant KYC Rejected.');
          load('verification');
          refreshDrawerCounts();
        })
        .catch(function (err) {
          rejConfirm.disabled = false;
          appBtn.disabled = false;
          say((err && err.message) || 'Could not reject KYC.', true);
        });
    });

    decRow.appendChild(appBtn);
    decRow.appendChild(rejBtn);
    actions.appendChild(decRow);
    actions.appendChild(rejBox);
    card.appendChild(actions);

    return card;
  }

  function renderVerificationSection(rows) {
    if (!stageEl) return;
    stageEl.textContent = '';

    var allRows = rows || [];
    var pendingCount = allRows.filter(function (r) { return (r.status || 'pending') === 'pending'; }).length;
    var approvedCount = allRows.filter(function (r) { return r.status === 'approved'; }).length;
    var rejectedCount = allRows.filter(function (r) { return r.status === 'rejected'; }).length;
    setCount('cnt-verification', pendingCount);

    stageEl.appendChild(buildMeetStatusBar());

    var tabs = el('div', 'ad-kyc-tabs');
    [
      ['pending', 'Pending Queue (' + pendingCount + ')'],
      ['approved', 'Approved (' + approvedCount + ')'],
      ['rejected', 'Rejected (' + rejectedCount + ')'],
      ['all', 'All (' + allRows.length + ')']
    ].forEach(function (pair) {
      var tBtn = el('button', 'ad-kyc-tab' + (kycFilter === pair[0] ? ' active' : ''), pair[1]);
      tBtn.type = 'button';
      tBtn.addEventListener('click', function () {
        kycFilter = pair[0];
        renderVerificationSection(allRows);
      });
      tabs.appendChild(tBtn);
    });
    stageEl.appendChild(tabs);

    var filtered = kycFilter === 'all'
      ? allRows
      : allRows.filter(function (r) { return (r.status || 'pending') === kycFilter; });

    if (!filtered.length) {
      var emptyMsg = kycFilter === 'pending'
        ? 'No pending KYC callback requests right now.'
        : 'No ' + kycFilter + ' KYC records.';
      stageEl.appendChild(el('p', 'ad-empty', emptyMsg));
      say(emptyMsg);
      return;
    }

    filtered.forEach(function (rec, idx) {
      stageEl.appendChild(verificationCard(rec, idx));
    });
    say(filtered.length + ' KYC request(s) shown in ' + kycFilter + ' order.');
  }

  function load(section) {
    say('Loading...');
    if (section === 'busy') {
      return api('/admin/users?busy=true')
        .then(function (d) {
          var rows = d.data || [];
          setCount('cnt-busy', rows.length);
          render(usersEl, rows, busyUserCard, 'No busy Partners or Architects right now.');
          say(rows.length + ' busy user(s) handling orders.');
        }).catch(function (e) { say(e.message, true); });
    }

    if (section === 'architect' || section === 'partner' || section === 'supplier') {
      var onlineParam = fltOnline && fltOnline.checked ? 'true' : 'false';
      return api('/admin/users?online=' + onlineParam + '&role=' + encodeURIComponent(section))
        .then(function (d) {
          var rows = d.data || [];
          var label = SECTION_META[section].title;
          render(usersEl, rows, userCard, 'No ' + label.toLowerCase() + ' found for this filter.');
          if (!fltOnline || !fltOnline.checked) setCount('cnt-' + section, rows.length);
          say(rows.length + ' ' + label.toLowerCase() + ' shown.');
        }).catch(function (e) { say(e.message, true); });
    }

    if (section === 'orders' || section === 'complete' || section === 'cancelled' || section === 'decline') {
      return fetchAssignablePool().then(function () {
        return api('/admin/orders');
      }).then(function (d) {
        cachedOrders = d.data || [];
        var grouped = categorizeOrders(cachedOrders);
        applyOrderCounts(grouped);

        var list = grouped.orders;
        var emptyMsg = 'No new unassigned orders right now.';
        if (section === 'complete') { list = grouped.complete; emptyMsg = 'No completed orders.'; }
        else if (section === 'cancelled') { list = grouped.cancelled; emptyMsg = 'No cancelled orders.'; }
        else if (section === 'decline') { list = grouped.decline; emptyMsg = 'No declined orders or assignments.'; }

        render(ordersEl, list, orderCard, emptyMsg);
        say(list.length + ' order(s) shown in ' + (SECTION_META[section] ? SECTION_META[section].title : section) +
          (section === 'orders' || section === 'decline' ? ' · ' + assignablePros.length + ' free member(s) available.' : '.'));
      }).catch(function (e) { say(e.message, true); });
    }

    if (section === 'carts') {
      return api('/admin/carts')
        .then(function (d) {
          var rows = d.data || [];
          setCount('cnt-carts', rows.length);
          render(cartsEl, rows, cartCard, 'No client has items in the cart right now.');
          say(rows.length + ' live cart(s).');
        })
        .catch(function (e) { say(e.message, true); });
    }

    if (section === 'verification') {
      if (!window.IGKycStore) {
        if (stageEl) {
          stageEl.textContent = '';
          stageEl.appendChild(el('p', 'ad-empty', 'KYC verification store unavailable.'));
        }
        return Promise.resolve();
      }
      return window.IGKycStore.listAll(token)
        .then(function (rows) {
          renderVerificationSection(rows);
        })
        .catch(function (e) { say((e && e.message) || 'Could not load verifications.', true); });
    }

    if (stageEl) {
      var meta = SECTION_META[section] || { title: section };
      stageEl.textContent = '';
      stageEl.appendChild(el('p', 'ad-empty', meta.title + ' section is ready. We will configure its actions next.'));
    }
    say('');
    return Promise.resolve();
  }

  function setSection(section) {
    currentSection = section;
    navItems.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-section') === section);
    });
    var meta = SECTION_META[section] || SECTION_META.orders;
    secTitle.textContent = meta.title;
    secSub.textContent = meta.sub;

    var isUsers = section === 'busy' || section === 'architect' || section === 'partner' || section === 'supplier';
    var isOrdersSection = section === 'orders' || section === 'complete' || section === 'cancelled' || section === 'decline';
    var isKnown = isOrdersSection || isUsers || section === 'carts';
    ordersEl.hidden = !isOrdersSection;
    usersEl.hidden = !isUsers;
    cartsEl.hidden = section !== 'carts';
    if (stageEl) stageEl.hidden = isKnown;
    if (filterUsersBox) filterUsersBox.hidden = !(section === 'architect' || section === 'partner' || section === 'supplier');

    if (isMobile()) closeMobileDrawer();
    load(section);
  }

  navItems.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setSection(btn.getAttribute('data-section'));
    });
  });

  $('ad-refresh').addEventListener('click', function () {
    load(currentSection);
    refreshDrawerCounts();
  });

  if (fltOnline) fltOnline.addEventListener('change', function () { load(currentSection); });

  $('ad-logout').addEventListener('click', function () {
    performLogout(true);
  });

  if (window.IGKycStore) {
    window.IGKycStore.subscribe(function () {
      refreshDrawerCounts();
      if (currentSection === 'verification') {
        load('verification');
      }
    });
  }

  if (window.IGMeet) {
    window.IGMeet.subscribe(function () {
      if (currentSection === 'verification') {
        load('verification');
      }
    });
  }

  api('/admin/me')
    .then(function (d) { $('ad-name').textContent = (d.admin && d.admin.username) || 'Admin'; })
    .catch(function () { return null; })
    .then(function () {
      setSection('orders');
      refreshDrawerCounts();
    });
})();
