(function () {
  'use strict';
  var API = (window.SITE && window.SITE.apiBase) || '';
  var $ = function (id) { return document.getElementById(id); };
  var ICONS = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5"/>',
    shop: '<path d="M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    list: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    num: '<path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16"/>',
    cap: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };

  var MANDATORY_PARTNER_CHECKS = [
    ['has_tools', 'Aapke paas apna tool/toolbox hai?'],
    ['knows_work_completely', 'Aapko apne kaam, pricing, calculation aur client dealing ki poori knowledge hai?']
  ];

  var PLAN_FEES = { partner: 109, supplier: 219, architect: 310 };
  var session = null, role = null, built = false, toggles = {}, files = {}, urls = {}, skill = 'intermediate';
  var teamMode = 'solo', memberCount = 0, pendingCategoryId = '', partnerType = '';
  var kycCurrentStatus = '';
  var FS = window.IGFlowState || null;
  var el = { fields: $('biz-fields'), form: $('biz-form'), save: $('biz-save'), error: $('biz-error') };

  function svg(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>'; }
  function field(id, label, icon, control, hint) {
    return '<div class="field" data-field="' + id + '"><label for="' + id + '">' + label + '</label><div class="input' + (control.indexOf('<textarea') === 0 ? ' area' : '') + '">' + svg(icon) + control + '</div><p class="hint">' + (hint || '') + '</p></div>';
  }
  function text(id, label, icon, ph, extra) {
    return field(id, label, icon, '<input id="' + id + '" type="text" placeholder="' + ph + '" ' + (extra || '') + '>');
  }
  function select(id, label, icon, options, ph) {
    var o = '<option value="">' + ph + '</option>' + options.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('');
    return field(id, label, icon, '<select id="' + id + '">' + o + '</select>');
  }
  function range(from, to, fmt) {
    var out = [];
    for (var i = from; i <= to; i++) out.push([String(i), fmt ? fmt(i) : String(i)]);
    return out;
  }

  function uploadDoc(kind, file) {
    if (!session || !session.accessToken || String(session.uuid || '').indexOf('test_') === 0) {
      return Promise.resolve({ url: URL.createObjectURL(file), path: '' });
    }
    return fetch(API + '/users/' + session.uuid + '/upload?kind=' + encodeURIComponent(kind), {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        Authorization: 'Bearer ' + session.accessToken
      },
      body: file
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.message || 'Upload failed.');
        return { url: d.url, path: d.path || '' };
      });
    });
  }

  function upload(kind, file) {
    return uploadDoc(kind, file).then(function (res) { return res.url; });
  }

  function buildSkillLevel(labelText) {
    var levels = [
      ['new', 'New'],
      ['intermediate', 'Intermediate'],
      ['experienced', 'Experienced']
    ];
    return '<div class="field" data-field="skill_level">' +
      '<label>' + labelText + '</label>' +
      '<div class="skill-grid" role="radiogroup" aria-label="' + labelText + '">' +
      levels.map(function (lv) {
        var active = lv[0] === skill;
        return '<button type="button" class="skill-btn" role="radio" aria-checked="' + (active ? 'true' : 'false') + '" data-skill="' + lv[0] + '">' + lv[1] + '</button>';
      }).join('') +
      '</div>' +
      '<p class="hint">Select the level that matches your practical site capability.</p>' +
      '</div>';
  }

  function buildExperience() {
    return '<p class="biz-section">Experience</p><div class="field-row">' +
      select('experience_years', 'Experience (in Years)', 'clock', [['0', 'Less than 1 year (New)']].concat(range(1, 40, function (n) { return n + (n === 1 ? ' year' : ' years'); })), 'Select experience') +
      '</div>';
  }

  function buildAddressFields() {
    return '<p class="biz-section">Current Address &amp; Geolocation</p>' +
      '<div class="field addr-search-field"><label for="addr-search">Search address or auto-detect</label><div class="input">' + svg('pin') + '<input id="addr-search" type="text" placeholder="Search area, street, city..." autocomplete="off"></div><ul class="suggest" id="addr-suggest" hidden></ul><p class="hint" id="loc-hint">Tap below to auto-detect your accurate coordinates and address string.</p></div>' +
      '<button type="button" class="btn-sm loc-btn" id="use-location">' + svg('pin').replace('<svg', '<svg class="btn-ic"') + 'Auto-detect Current Location</button>' +
      field('address', 'Current Address', 'pin', '<textarea id="address" maxlength="300" placeholder="House / Shop / Street / Locality"></textarea>') +
      '<div class="field-row">' + text('city', 'City', 'pin', 'City', 'maxlength="80"') + text('state', 'State', 'pin', 'State', 'maxlength="80"') + '</div>' +
      text('pincode', 'Pincode', 'pin', '6 digit pincode', 'inputmode="numeric" maxlength="6"');
  }

  function buildPartnerType() {
    return '<p class="biz-section">Aap kaun hain?</p><div class="field" data-field="partner_type">' +
      '<label>Carigar ya Helper select karein</label><div class="skill-grid" role="radiogroup" aria-label="Carigar ya Helper">' +
      [['carigar', 'Carigar'], ['helper', 'Helper']].map(function (type) {
        return '<button type="button" class="skill-btn" role="radio" aria-checked="' + (partnerType === type[0] ? 'true' : 'false') + '" data-partner-type="' + type[0] + '">' + type[1] + '</button>';
      }).join('') + '</div><p class="hint">Ek option select karne ke baad form khulega.</p></div>';
  }

  function buildPartnerForm() {
    if (!partnerType) return '';
    var isCarigar = partnerType === 'carigar', h = '';
    h += select('category_id', 'Partner Category', 'list', [], 'Loading categories...');
    if (isCarigar) {
      h += '<p class="biz-section">Solo / Team</p><div class="field" data-field="team_mode"><label>Kya aap akele hain ya team hai?</label><div class="skill-grid" role="radiogroup" aria-label="Akele ya Team">' +
        [['solo', 'Akele (Solo)'], ['team', 'Team']].map(function (t) { return '<button type="button" class="skill-btn" role="radio" aria-checked="' + (t[0] === teamMode ? 'true' : 'false') + '" data-team="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
        '</div><p class="hint">Agar aap akele kaam karte hain toh Solo chunein, warna Team.</p></div>' +
        '<div id="team-members-wrap"' + (teamMode === 'team' ? '' : ' hidden') + '>' + select('team_members_count', 'Aapki team me kitne members hai?', 'user', range(2, 20, function (n) { return n + (n === 20 ? '+ members' : ' members'); }), 'Select team size') + '</div>';
    }
    h += '<p class="biz-section">Readiness Checklist</p>';
    (isCarigar ? MANDATORY_PARTNER_CHECKS : [MANDATORY_PARTNER_CHECKS[0]]).forEach(function (item) {
      if (typeof toggles[item[0]] !== 'boolean') toggles[item[0]] = null;
      h += '<div class="mandatory-check" id="wrap-' + item[0] + '" data-field="' + item[0] + '"><span class="mc-text">' + item[1] + '</span><div class="mc-yn" role="radiogroup" aria-label="' + item[1] + '">' +
        ['yes', 'no'].map(function (answer) { var active = toggles[item[0]] === (answer === 'yes'); return '<button type="button" class="mc-btn" role="radio" aria-checked="' + (active ? 'true' : 'false') + '" data-req-key="' + item[0] + '" data-yn="' + answer + '">' + (answer === 'yes' ? 'Yes' : 'No') + '</button>'; }).join('') + '</div></div>';
    });
    if (isCarigar) h += buildSkillLevel('Skill Level');
    h += buildExperience() + '<p class="biz-section">Basic details (Required)</p>' + text('full_name', 'Full Name (as per Aadhaar)', 'user', 'Enter your exact name as on Aadhaar', 'maxlength="120"');
    h += '<p class="biz-section">Date of Birth &amp; Age</p><div class="field-row">' + field('date_of_birth', 'Date of Birth (as per Aadhaar)', 'clock', '<input id="date_of_birth" type="date" max="' + new Date().toISOString().slice(0, 10) + '" min="1900-01-01"><button type="button" class="dob-set" id="dob-set" disabled>Set</button>', 'Select your exact date of birth.') + field('calculated_age', 'Calculated Age', 'num', '<input id="calculated_age" type="text" value="" readonly placeholder="Calculated automatically">') + '</div>';
    if (isCarigar) h += text('business_name', 'Business Name', 'shop', 'Your business or display name', 'maxlength="150"');
    return h + buildAddressFields();
  }

  function renderPartnerForm() {
    var box = $('partner-type-fields');
    if (!box) return;
    box.innerHTML = buildPartnerForm();
    if (partnerType) loadCategories();
    wire();
  }

  function build() {
    toggles = {};
    skill = 'intermediate';
    teamMode = 'solo';
    memberCount = 0;
    partnerType = '';
    var h = '';

    // Cover Banner & Profile Picture (prominent for Architect & Supplier, available across roles)
    h += '<div class="cover"><label class="cover-banner" for="banner"><img id="banner-img" alt="" hidden><span class="cover-ph">' +
      svg('pin').replace(ICONS.pin, '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>') +
      (role === 'architect' ? 'Upload Architect Banner' : role === 'supplier' ? 'Always use your shop banner' : 'Add banner photo') +
      '</span></label>' +
      '<input class="sr" id="banner" type="file" accept="image/jpeg,image/png,image/webp">' +
      '<label class="avatar" for="profile_photo"><img id="profile_photo-img" alt="" hidden><span class="avatar-ph">' + svg('user') + '</span><span class="avatar-plus">+</span></label>' +
      '<input class="sr" id="profile_photo" type="file" accept="image/jpeg,image/png,image/webp"></div>' +
      '<p class="hint cover-hint" id="banner-hint">' +
      (role === 'partner' ? 'Profile and banner photo (optional). JPG, PNG or WebP, up to 5 MB.' : role === 'supplier' ? 'Always use your shop banner. JPG, PNG or WebP, up to 5 MB.' : 'Upload your profile picture & banner (JPG, PNG or WebP, up to 5 MB).') +
      '</p><p class="hint cover-hint" id="profile_photo-hint"></p>';

    // Partner fields open only after a Carigar or Helper is selected.
    if (role === 'partner') {
      h += buildPartnerType() + '<div id="partner-type-fields"></div>';
    }

    // Common Basic Details (Required for All Roles)
    if (role !== 'partner') {
    h += '<p class="biz-section">Basic details (Required)</p>';
    h += text('full_name', 'Full Name (as per Aadhaar)', 'user', 'Enter your exact name as on Aadhaar', 'maxlength="120"');
    h += '<p class="biz-section">Date of Birth &amp; Age</p><div class="field-row">';
    h += field('date_of_birth', 'Date of Birth (as per Aadhaar)', 'clock',
      '<input id="date_of_birth" type="date" max="' + new Date().toISOString().slice(0, 10) + '" min="1900-01-01"><button type="button" class="dob-set" id="dob-set" disabled>Set</button>',
      'Select your exact date of birth.');
    h += field('calculated_age', 'Calculated Age', 'num',
      '<input id="calculated_age" type="text" value="" readonly placeholder="Calculated automatically">');
    h += '</div>';
    h += text('business_name', role === 'supplier' ? 'Shop / Business Name' : 'Business Name', 'shop', 'Your business or display name', 'maxlength="150"');

    if (role === 'partner' || role === 'supplier') {
      h += select('category_id', role === 'partner' ? 'Partner Category' : 'Supply Category', 'list', [], 'Loading categories...');
    }

    if (role === 'partner' || role === 'architect') {
      h += buildSkillLevel(role === 'partner' ? 'Skill Level' : 'Architect Level');
    }

    // Architect experience
    if (role === 'architect') {
      h += '<p class="biz-section">Experience</p><div class="field-row">';
      h += select('experience_years', 'Experience (in Years)', 'clock', [['0', 'Less than 1 year (New)']].concat(range(1, 40, function (n) { return n + (n === 1 ? ' year' : ' years'); })), 'Select experience');
      h += '</div>';
    }

    // Architect-specific specialized fields
    if (role === 'architect') {
      h += '<p class="biz-section">Qualifications &amp; Software</p>';
      h += select('courses_completed', 'Courses Completed', 'cap', [
        ['B.Arch', 'B.Arch'],
        ['Diploma in Interior', 'Diploma in Interior'],
        ['Master', 'Master'],
        ['High School', 'High School'],
        ['Entry Level', 'Entry Level'],
        ['Basic Knowledge', 'Basic Knowledge'],
        ['Just long-time experience', 'Just long-time experience']
      ], 'Select course completed');
      h += select('design_software', 'Design Software Used', 'pc', [
        ['AutoCAD', 'AutoCAD'],
        ['SketchUp', 'SketchUp'],
        ['Revit', 'Revit'],
        ['3ds Max', '3ds Max'],
        ['V-Ray', 'V-Ray'],
        ['Lumion', 'Lumion'],
        ['Other', 'Other']
      ], 'Select design software');
    }

    // Supplier-specific shop operational history
    if (role === 'supplier') {
      h += '<p class="biz-section">Shop History</p>';
      h += select('shop_years', 'Shop Operational History (Years Active)', 'shop', [['0', 'Newly opened (< 1 year)']].concat(range(1, 60, function (n) { return n + (n === 1 ? ' year active' : ' years active'); })), 'Select years shop is active');
    }

    // Current Address + Geolocation Auto-Detect (All Roles)
    h += '<p class="biz-section">Current Address &amp; Geolocation</p>';
    h += '<div class="field addr-search-field"><label for="addr-search">Search address or auto-detect</label><div class="input">' + svg('pin') + '<input id="addr-search" type="text" placeholder="Search area, street, city..." autocomplete="off"></div><ul class="suggest" id="addr-suggest" hidden></ul><p class="hint" id="loc-hint">Tap below to auto-detect your accurate coordinates and address string.</p></div>';
    h += '<button type="button" class="btn-sm loc-btn" id="use-location">' + svg('pin').replace('<svg', '<svg class="btn-ic"') + 'Auto-detect Current Location</button>';
    h += field('address', 'Current Address', 'pin', '<textarea id="address" maxlength="300" placeholder="House / Shop / Street / Locality"></textarea>');
    h += '<div class="field-row">' + text('city', 'City', 'pin', 'City', 'maxlength="80"') + text('state', 'State', 'pin', 'State', 'maxlength="80"') + '</div>';
    h += text('pincode', 'Pincode', 'pin', '6 digit pincode', 'inputmode="numeric" maxlength="6"');
    }

    el.fields.innerHTML = h;
    wire();
    if (role === 'supplier') loadCategories();
  }

  function loadCategories() {
    var sel = $('category_id');
    if (!sel) return;
    var endpoint = role === 'partner' ? '/categories/partner' : '/categories/supplier';
    fetch(API + endpoint).then(function (r) { return r.json(); }).then(function (d) {
      var rows = (d && d.data) || [];
      if (!rows.length && window.CATALOG && window.CATALOG[role]) {
        rows = window.CATALOG[role].map(function (c, i) { return { id: i + 1, name: c.name }; });
      }
      sel.innerHTML = '<option value="">Select category</option>' + rows.map(function (c) {
        return '<option value="' + c.id + '">' + String(c.name).replace(/</g, '&lt;') + '</option>';
      }).join('');
      if (pendingCategoryId && $(sel.id)) {
        sel.value = String(pendingCategoryId);
        refresh();
      }
    }).catch(function () {
      var fallback = (window.CATALOG && window.CATALOG[role]) || [];
      sel.innerHTML = '<option value="">Select category</option>' + fallback.map(function (c, i) {
        return '<option value="' + (i + 1) + '">' + String(c.name).replace(/</g, '&lt;') + '</option>';
      }).join('');
      if (pendingCategoryId && $(sel.id)) {
        sel.value = String(pendingCategoryId);
        refresh();
      }
    });
  }

  function wire() {
    Array.prototype.forEach.call(el.fields.querySelectorAll('[data-partner-type]'), function (b) {
      if (b.getAttribute('data-wired')) return;
      b.setAttribute('data-wired', '1');
      b.addEventListener('click', function () {
        partnerType = b.getAttribute('data-partner-type');
        teamMode = 'solo'; memberCount = 0; toggles = {};
        Array.prototype.forEach.call(el.fields.querySelectorAll('[data-partner-type]'), function (o) { o.setAttribute('aria-checked', o === b ? 'true' : 'false'); });
        renderPartnerForm();
        refresh(); scheduleDraftSave();
      });
    });
    var dob = $('date_of_birth');
    if (dob) {
      var dobSet = $('dob-set');
      dob.addEventListener('change', function () {
        var age = calculateAge(dob.value);
        var ageInput = $('calculated_age');
        dobSet.disabled = !dob.value;
        if (!dob.value) {
          ageInput.value = '';
          markFieldHint(dob, '');
        } else if (age === null) {
          ageInput.value = '';
          markFieldHint(dob, 'Enter a valid date of birth.');
        } else {
          ageInput.value = age + ' years';
          markFieldHint(dob, age >= 18 ? 'Age calculated correctly.' : 'You must be at least 18 years old.');
        }
        refresh();
      });
      dobSet.addEventListener('click', function () {
        var age = calculateAge(dob.value);
        if (age === null || age < 18) {
          markFieldHint(dob, 'Enter a valid Aadhaar date of birth. Minimum age is 18.');
          dob.closest('.field').classList.remove('ok');
          dob.closest('.field').classList.add('bad');
          dob.focus();
          return;
        }
        dob.closest('.field').classList.remove('bad');
        dob.closest('.field').classList.add('ok');
        markFieldHint(dob, 'Date of birth set. Age: ' + age + ' years.');
        dob.blur();
        refresh();
      });
    }

    // Skill radio buttons (scoped to [data-skill] so they never clash with the solo/team buttons)
    Array.prototype.forEach.call(el.fields.querySelectorAll('.skill-btn[data-skill]'), function (b) {
      b.addEventListener('click', function () {
        skill = b.getAttribute('data-skill');
        Array.prototype.forEach.call(el.fields.querySelectorAll('.skill-btn[data-skill]'), function (o) {
          o.setAttribute('aria-checked', o === b ? 'true' : 'false');
        });
        refresh();
        scheduleDraftSave();
      });
    });

    // Partner Yes / No readiness buttons (inside .mandatory-check box, no warning on selection)
    Array.prototype.forEach.call(el.fields.querySelectorAll('[data-req-key]'), function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-req-key');
        var isYes = btn.getAttribute('data-yn') === 'yes';
        toggles[key] = isYes;
        Array.prototype.forEach.call(el.fields.querySelectorAll('[data-req-key="' + key + '"]'), function (b) {
          b.setAttribute('aria-checked', b === btn ? 'true' : 'false');
        });
        var wrap = $('wrap-' + key);
        if (wrap) wrap.classList.toggle('checked', isYes);
        refresh();
        scheduleDraftSave();
      });
    });

    // Solo / Team selector + members dropdown
    Array.prototype.forEach.call(el.fields.querySelectorAll('[data-team]'), function (b) {
      b.addEventListener('click', function () {
        teamMode = b.getAttribute('data-team');
        Array.prototype.forEach.call(el.fields.querySelectorAll('[data-team]'), function (o) {
          o.setAttribute('aria-checked', o === b ? 'true' : 'false');
        });
        var wrap = $('team-members-wrap');
        if (wrap) wrap.hidden = teamMode !== 'team';
        refresh();
        scheduleDraftSave();
      });
    });
    var memberSel = $('team_members_count');
    if (memberSel) memberSel.addEventListener('change', function () {
      memberCount = parseInt(memberSel.value, 10) || 0;
      refresh();
      scheduleDraftSave();
    });

    // Cover banner & avatar uploads
    ['profile_photo', 'banner'].forEach(function (id) {
      var input = $(id);
      if (!input || input.getAttribute('data-wired')) return;
      input.setAttribute('data-wired', '1');
      input.addEventListener('change', function () {
        var f = this.files[0], hint = $(id + '-hint'), img = $(id + '-img');
        files[id] = null; img.hidden = true;
        if (!f) return;
        if (['image/jpeg', 'image/png', 'image/webp'].indexOf(f.type) < 0) { hint.textContent = 'Only JPG, PNG or WebP allowed.'; this.value = ''; return; }
        if (f.size > 5 * 1024 * 1024) { hint.textContent = 'File is larger than 5 MB.'; this.value = ''; return; }
        var kind = id === 'banner' ? 'banner' : 'profile';
        var av = input.previousElementSibling;
        files[id] = true; hint.textContent = 'Uploading...';
        if (av) av.classList.add('uploading');
        upload(kind, f).then(function (url) {
          urls[id] = url;
          img.src = url;
          img.hidden = false;
          hint.textContent = id === 'banner' ? 'Banner saved.' : 'Profile photo saved.';
          scheduleDraftSave();
        }).catch(function (err) {
          files[id] = null; urls[id] = null; input.value = '';
          hint.textContent = err.message;
        }).then(function () { files[id] = null; if (av) av.classList.remove('uploading'); refresh(); });
      });
    });

    wireLocation();
    var pin = $('pincode');
    if (pin) pin.addEventListener('input', function () { pin.value = pin.value.replace(/\D/g, '').slice(0, 6); refresh(); scheduleDraftSave(); });
    el.fields.addEventListener('input', scheduleDraftSave);
    el.fields.addEventListener('change', scheduleDraftSave);
  }

  // ---- location: browser geolocation + OpenStreetMap Nominatim ----
  var NOM = 'https://nominatim.openstreetmap.org';
  function geocodeAddress(q) {
    if (!q || q.length < 3) return Promise.resolve(null);
    return fetch(NOM + '/search?format=jsonv2&limit=1&q=' + encodeURIComponent(q), { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (rows) {
        if (rows && rows.length) {
          var lat = parseFloat(rows[0].lat), lng = parseFloat(rows[0].lon);
          if (!isNaN(lat) && !isNaN(lng)) return { lat: lat, lng: lng };
        }
        return null;
      }).catch(function () { return null; });
  }
  var coords = null;
  function setVal(id, v) { if (v && $(id)) { $(id).value = v; $(id).closest('.field').classList.remove('bad'); } }
  function fillAddress(a, display) {
    a = a || {};
    var line = [a.house_number, a.road, a.neighbourhood || a.suburb || a.hamlet].filter(Boolean).join(', ');
    setVal('address', line || (display || '').split(',').slice(0, 3).join(',').trim());
    setVal('city', a.city || a.town || a.village || a.state_district || a.county);
    setVal('state', a.state);
    setVal('pincode', (a.postcode || '').replace(/\D/g, '').slice(0, 6));
  }
  function wireLocation() {
    var hint = $('loc-hint'), box = $('addr-search'), list = $('addr-suggest'), timer = null;
    if (!hint || !box || !list || !$('use-location')) return;
    $('use-location').addEventListener('click', function () {
      if (!navigator.geolocation) { hint.textContent = 'Location is not supported on this device.'; return; }
      hint.textContent = 'Detecting coordinates...';
      navigator.geolocation.getCurrentPosition(function (pos) {
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        hint.textContent = 'Coordinates detected (' + coords.lat.toFixed(4) + ', ' + coords.lng.toFixed(4) + '). Fetching address...';
        fetch(NOM + '/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=' + coords.lat + '&lon=' + coords.lng, { headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            fillAddress(d.address, d.display_name);
            box.value = d.display_name || '';
            hint.textContent = 'Accurate location & coordinates detected (' + coords.lat.toFixed(4) + ', ' + coords.lng.toFixed(4) + ').';
            refresh();
          })
          .catch(function () {
            hint.textContent = 'Coordinates detected (' + coords.lat.toFixed(4) + ', ' + coords.lng.toFixed(4) + '). Please complete street address below.';
            refresh();
          });
      }, function (err) {
        hint.textContent = err.code === 1 ? 'Permission denied. Search or type your address instead.' : 'Could not get location. Search or type your address below.';
      }, { enableHighAccuracy: true, timeout: 15000 });
    });
    box.addEventListener('input', function () {
      clearTimeout(timer);
      var q = box.value.trim();
      if (q.length < 3) { list.hidden = true; return; }
      timer = setTimeout(function () {
        fetch(NOM + '/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=in&q=' + encodeURIComponent(q), { headers: { Accept: 'application/json' } })
          .then(function (r) { return r.json(); })
          .then(function (rows) {
            list.textContent = '';
            if (!rows.length) { list.hidden = true; return; }
            rows.forEach(function (r) {
              var li = document.createElement('li');
              li.textContent = r.display_name;
              li.addEventListener('click', function () {
                list.hidden = true; box.value = r.display_name;
                coords = { lat: parseFloat(r.lat), lng: parseFloat(r.lon) };
                fillAddress(r.address, r.display_name);
                hint.textContent = 'Address & coordinates filled.';
                refresh();
              });
              list.appendChild(li);
            });
            list.hidden = false;
          }).catch(function () { list.hidden = true; });
      }, 450);
    });
    document.addEventListener('click', function (e) { if (!list.contains(e.target) && e.target !== box) list.hidden = true; });
  }

  function val(id) { var n = $(id); return n ? n.value.trim() : ''; }
  function calculateAge(dobValue) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dobValue || '')) return null;
    var parts = dobValue.split('-').map(function (n) { return parseInt(n, 10); });
    var dob = new Date(parts[0], parts[1] - 1, parts[2]);
    if (dob.getFullYear() !== parts[0] || dob.getMonth() !== parts[1] - 1 || dob.getDate() !== parts[2]) return null;
    var today = new Date();
    if (dob > today) return null;
    var age = today.getFullYear() - dob.getFullYear();
    var birthdayPassed = today.getMonth() > dob.getMonth() ||
      (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());
    if (!birthdayPassed) age--;
    return age >= 0 && age <= 120 ? age : null;
  }
  function markFieldHint(input, text) {
    var fieldEl = input.closest('.field');
    if (!fieldEl) return;
    var hint = fieldEl.querySelector('.hint');
    if (hint) hint.textContent = text;
  }
  function setBad(id, msg) {
    var n = $(id) || (el.fields && el.fields.querySelector('[data-field="' + id + '"]')); if (!n) return;
    var f = n.classList && n.classList.contains('field') ? n : n.closest('.field');
    if (f) { f.classList.add('bad'); var h = f.querySelector('.hint'); if (h) h.textContent = msg; }
  }
  function validate(show) {
    if (show) Array.prototype.forEach.call(el.fields.querySelectorAll('.field.bad'), function (f) { f.classList.remove('bad'); });
    var bad = null;
    function need(id, ok, msg) { if (!ok) { if (show) setBad(id, msg); bad = bad || id; } }
    if (role === 'partner' && !partnerType) {
      if (show) setBad('partner_type', 'Select Carigar or Helper to continue.');
      return false;
    }
    need('full_name', val('full_name').length >= 2, 'Enter full name as per Aadhaar.');
    var dobAge = calculateAge(val('date_of_birth'));
    need('date_of_birth', dobAge !== null && dobAge >= 18, 'Enter a valid Aadhaar date of birth. Minimum age is 18.');
    if ($('business_name')) need('business_name', val('business_name').length >= 2, 'Enter your business name.');
    if ($('category_id')) need('category_id', !!val('category_id'), 'Select a category.');
    if (role === 'partner') {
      need('experience_years', val('experience_years') !== '', 'Select your experience in years.');
      need('has_tools', toggles.has_tools === true || toggles.has_tools === false, 'Select Yes or No.');
      if (partnerType === 'carigar') need('knows_work_completely', toggles.knows_work_completely === true || toggles.knows_work_completely === false, 'Select Yes or No.');
      need('address', val('address').length >= 3, 'Enter your current address.');
      var badNode = bad && ($(bad) || (el.fields && el.fields.querySelector('[data-field="' + bad + '"]')));
      if (show && badNode) badNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return !bad;
    }
    if (role === 'architect') {
      need('experience_years', val('experience_years') !== '', 'Select your experience in years.');
    }
    if (role === 'architect') {
      need('courses_completed', val('courses_completed').length >= 2, 'Select your course completed.');
      need('design_software', val('design_software').length >= 2, 'Select design software used.');
    }
    if (role === 'supplier') {
      need('shop_years', val('shop_years') !== '', 'Select years your shop has been active.');
    }
    need('address', val('address').length >= 3, 'Enter your current address.');
    need('city', val('city').length >= 2, 'Enter your city.');
    need('state', val('state').length >= 2, 'Enter your state.');
    need('pincode', /^\d{6}$/.test(val('pincode')), 'Pincode must be 6 digits.');
    if (show && bad && $(bad)) $(bad).scrollIntoView({ behavior: 'smooth', block: 'center' });
    return !bad;
  }

  function isUploading() { return !!(files.profile_photo || files.banner); }
  var submitting = false;
  function refresh() { if (built && !submitting) el.save.disabled = isUploading() || !validate(false); }
  setInterval(refresh, 300);

  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (el.save.disabled || !session) return;
    if (isUploading() || !validate(true)) return;
    submitting = true; el.save.disabled = true; el.save.textContent = 'Saving details...'; el.error.hidden = true;

    function doSubmit() {
      var body = {
        full_name: val('full_name'),
        business_name: $('business_name') ? val('business_name') : val('full_name'),
        date_of_birth: val('date_of_birth')
      };
      body.address = val('address');
      body.city = val('city');
      body.state = val('state');
      body.pincode = val('pincode');
      if (role === 'architect') {
        body.experience_years = val('experience_years');
      }
      if (role === 'partner') { body.partner_type = partnerType; body.experience_years = val('experience_years'); }
      if ($('category_id')) body.category_id = val('category_id');
      if (role === 'partner' || role === 'architect') body.skill_level = skill;
      if (role === 'partner') {
        body.has_team = teamMode === 'team';
        body.has_tools = !!toggles.has_tools;
        body.knows_work_completely = partnerType === 'carigar' ? !!toggles.knows_work_completely : false;
        if (teamMode === 'team') body.team_members_count = parseInt(val('team_members_count'), 10) || 0;
      }
      if (role === 'architect') {
        body.courses_completed = val('courses_completed');
        body.education = val('courses_completed');
        body.design_software = val('design_software');
      }
      if (role === 'supplier') {
        body.shop_years = parseInt(val('shop_years') || '0', 10);
        if (!coords) coords = { lat: 26.8467, lng: 80.9462 };
      }
      if (coords) { body.latitude = coords.lat; body.longitude = coords.lng; }
      if (urls.profile_photo) body.profile_photo_url = urls.profile_photo;
      if (urls.banner) body.banner_url = urls.banner;

      var ageCheck = calculateAge(body.date_of_birth);
      if (ageCheck === null || ageCheck < 18) {
        submitting = false;
        el.error.textContent = 'Enter a valid Aadhaar date of birth. Minimum age is 18.';
        el.error.hidden = false;
        el.save.textContent = 'Submit & Continue to Verification';
        refresh();
        return;
      }

      var cardData = buildCardDataFromForm(ageCheck);
      saveDraftNow(true, 'processing', 3, cardData);
      submitting = false;
      el.save.textContent = 'Submit & Continue to Verification';
      refresh();
      document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: cardData } }));
    }

    // Partner: coordinates are required; geocode the typed address if none was detected.
    if (role === 'partner' && !coords && val('address')) {
      el.save.textContent = 'Detecting location...';
      geocodeAddress(val('address')).then(function (c) {
        if (c) coords = c;
        doSubmit();
      });
    } else {
      doSubmit();
    }
  });

  function collectDraftBody() {
    var body = {
      full_name: val('full_name'),
      business_name: $('business_name') ? val('business_name') : val('full_name'),
      date_of_birth: val('date_of_birth'),
      address: val('address'),
      city: val('city'),
      state: val('state'),
      pincode: val('pincode')
    };
    if (role === 'architect') body.experience_years = val('experience_years');
    if ($('category_id')) body.category_id = val('category_id') || pendingCategoryId || '';
    if (role === 'partner' || role === 'architect') body.skill_level = skill;
    if (role === 'partner') {
      body.partner_type = partnerType;
      body.experience_years = val('experience_years');
      body.has_team = teamMode === 'team';
      if (typeof toggles.has_tools === 'boolean') body.has_tools = toggles.has_tools;
      if (typeof toggles.knows_work_completely === 'boolean') body.knows_work_completely = toggles.knows_work_completely;
      if (teamMode === 'team') body.team_members_count = parseInt(val('team_members_count'), 10) || memberCount || 0;
    }
    if (role === 'architect') {
      body.courses_completed = val('courses_completed');
      body.education = val('courses_completed');
      body.design_software = val('design_software');
    }
    if (role === 'supplier') {
      body.shop_years = val('shop_years') !== '' ? parseInt(val('shop_years'), 10) : '';
    }
    if (coords) { body.latitude = coords.lat; body.longitude = coords.lng; }
    if (urls.profile_photo) body.profile_photo_url = urls.profile_photo;
    if (urls.banner) body.banner_url = urls.banner;
    return body;
  }

  function buildCardDataFromForm(ageCheck) {
    var body = collectDraftBody();
    if (role === 'supplier' && !coords) { body.latitude = 26.8467; body.longitude = 80.9462; }
    var catEl = $('category_id');
    var catName = (catEl && catEl.selectedIndex > 0 && catEl.options[catEl.selectedIndex])
      ? catEl.options[catEl.selectedIndex].text
      : ((session && session.profile && session.profile.category_name) || '');
    return Object.assign({}, (session && session.profile) || {}, body, {
      user_uuid: session.uuid,
      uuid: session.uuid,
      username: session.username || 'member',
      phone: session.phone || (session.profile && session.profile.phone) || '',
      role: role,
      age: ageCheck != null ? ageCheck : calculateAge(body.date_of_birth),
      category_id: body.category_id ? Number(body.category_id) : null,
      category_name: catName,
      ig_id: session.ig_id || (session.profile && session.profile.ig_id) || ('IG-' + String(session.uuid).slice(-6).toUpperCase()),
      payment_status: session.payment_status || 'unpaid',
      address: body.address || ''
    });
  }

  var draftTimer = null;
  function saveDraftNow(submittedFlag, nextStep, minMaxStep, explicitCard) {
    if (!session || !session.uuid) return;
    var data = explicitCard || Object.assign({}, (session && session.profile) || {}, collectDraftBody(), {
      role: role || session.role || 'partner',
      user_uuid: session.uuid,
      phone: session.phone || ''
    });
    if ($('category_id') && $('category_id').selectedIndex > 0) {
      data.category_name = $('category_id').options[$('category_id').selectedIndex].text;
    }
    try {
      session.profile = Object.assign({}, session.profile || {}, data);
      sessionStorage.setItem('ig_session', JSON.stringify(session));
    } catch (e) {}
    if (FS) {
      var patch = {
        role: role || session.role,
        phone: session.phone || data.phone || '',
        profile: data
      };
      if (submittedFlag === true) patch.profileSubmitted = true;
      if (nextStep) patch.currentStep = nextStep;
      if (typeof minMaxStep === 'number') patch.maxStep = minMaxStep;
      FS.save(session.uuid, patch, session.phone || data.phone);
    }
  }
  function scheduleDraftSave() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () { saveDraftNow(); }, 250);
  }

  function hideAllOnboardingSteps() {
    ['step-role', 'step-login', 'step-si-login', 'step-signup', 'step-done', 'step-business', 'step-processing', 'step-kyc', 'step-notready', 'step-restricted', 'step-card', 'step-download'].forEach(function (id) {
      var n = $(id);
      if (n) n.hidden = true;
    });
    document.body.classList.remove('logging-in', 'si-logging-in');
  }

  function showOnboardingCard(card, fromPop) {
      try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
      if (!session || !session.uuid) return;
      stopKycCamera();
      hideAllOnboardingSteps();
      var stepCard = $('step-card');
      if (!stepCard) { window.location.href = 'dashboard.html'; return; }
      kycCurrentStatus = 'approved';
      if (FS) {
        FS.save(session.uuid, {
          role: card.role || role || session.role,
          phone: session.phone || card.phone || '',
          profileSubmitted: true,
          maxStep: 4,
          currentStep: 'card',
          profile: card
        }, session.phone || card.phone);
        if (!fromPop) FS.pushRoute('card');
      }

      var r = card.role || role || (session && session.role) || 'partner';
      var bName = card.business_name || card.full_name || 'Your Business';
      var uName = card.username || (session && session.username) || 'user';
      var addr = [card.address, card.city, card.state, card.pincode].filter(Boolean).join(', ') || '-';
      var fee = PLAN_FEES[r] || 109;

      if ($('bc-name')) $('bc-name').textContent = bName;
      if ($('bc-user')) $('bc-user').textContent = '@' + uName;
      if ($('bc-initial')) $('bc-initial').textContent = bName.charAt(0).toUpperCase();
      var igText = card.ig_id || ('IG-' + String((session && session.uuid) || '000').slice(-6).toUpperCase());
      if ($('bc-igid')) $('bc-igid').textContent = card.reference_number ? (igText + ' · Ref: ' + card.reference_number) : igText;
      if ($('bc-role')) $('bc-role').textContent = r.charAt(0).toUpperCase() + r.slice(1);
      var isPartner = r === 'partner', isArch = r === 'architect', isSupplier = r === 'supplier';
      function row(id, on) { var n = $(id); if (n) n.style.display = on ? '' : 'none'; }
      row('bc-row-level', isPartner || isArch);
      row('bc-row-team', isPartner);
      row('bc-row-category', isPartner || isSupplier);
      row('bc-row-experience', isArch);
      row('bc-row-courses', isArch);
      row('bc-row-design', isArch);

      var skillMap = { new: 'New', intermediate: 'Intermediate', experienced: 'Experienced' };
      if ($('bc-skill')) $('bc-skill').textContent = skillMap[String(card.skill_level || '').toLowerCase()] || 'Intermediate';
      if ($('bc-team')) {
        $('bc-team').textContent = card.has_team
          ? ('Team' + (card.team_members_count ? ' · ' + card.team_members_count + ' members' : ''))
          : 'Solo';
      }
      if ($('bc-category')) $('bc-category').textContent = card.category_name || (r.charAt(0).toUpperCase() + r.slice(1));
      if ($('bc-experience')) {
        var ey = card.experience_years;
        $('bc-experience').textContent = (ey === 0 || ey) ? (ey + (Number(ey) === 1 ? ' year' : ' years')) : '-';
      }
      if ($('bc-courses')) $('bc-courses').textContent = card.education || card.courses_completed || '-';
      if ($('bc-design')) $('bc-design').textContent = card.design_software || '-';
      if ($('bc-address')) $('bc-address').textContent = addr;

      if ($('bc-banner') && card.banner_url) { $('bc-banner').src = card.banner_url; $('bc-banner').hidden = false; }
      if ($('bc-avatar') && card.profile_photo_url) {
        $('bc-avatar').src = card.profile_photo_url;
        $('bc-avatar').hidden = false;
        if ($('bc-initial')) $('bc-initial').hidden = true;
      }

      var dueAt = (session && session.next_due_at) || card.next_due_at || card.payment_due_date || null;
      var notExpired = !dueAt || isNaN(new Date(dueAt).getTime()) || new Date(dueAt).getTime() > Date.now();
      var isPaid = ((session && session.payment_status) ? session.payment_status === 'paid' : card.payment_status === 'paid') && notExpired;
      if ($('bc-state')) {
        $('bc-state').textContent = isPaid ? 'Active · Paid' : 'Payment Pending';
        $('bc-state').classList.toggle('on', isPaid);
      }
      if ($('bc-online')) $('bc-online').setAttribute('aria-checked', isPaid ? 'true' : 'false');
      if ($('bc-online-label')) $('bc-online-label').textContent = isPaid ? 'Online' : 'Offline';

      var isTestMode = !!(window.SITE && window.SITE.payuTestMode);
      var payNote = $('onboard-pay-note');
      if (payNote) {
        payNote.textContent = isTestMode
          ? 'Test Mode Active: Real PayU payment is temporarily paused so you can test and design the Dashboard freely.'
          : 'Complete one-time monthly payment via PayU to activate your profile & open your App Dashboard.';
      }
      var payBtn = $('pay-btn');
      if (payBtn) {
        payBtn.textContent = isPaid
          ? 'Go to App Dashboard'
          : (isTestMode ? 'Activate Dashboard (Test Mode · ₹' + fee + ')' : 'Pay ₹' + fee + ' & Activate Dashboard');
        payBtn.disabled = false;
      }
      stepCard.hidden = false;
      stepCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    var payBtnEl = $('pay-btn');
    if (payBtnEl && !payBtnEl.getAttribute('data-wired')) {
      payBtnEl.setAttribute('data-wired', '1');
      payBtnEl.addEventListener('click', function () {
        try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
        if (!session) return;
        var r = session.role || role || 'partner';
        var fee = PLAN_FEES[r] || 109;
        var p = session.profile || {};
        var errEl = $('pay-error');
        if (errEl) errEl.hidden = true;
        var isTestMode = !!(window.SITE && window.SITE.payuTestMode);

        var curDue = session.next_due_at || p.next_due_at || p.payment_due_date || null;
        var curNotExpired = !curDue || isNaN(new Date(curDue).getTime()) || new Date(curDue).getTime() > Date.now();
        if (session.payment_status === 'paid' && curNotExpired) {
          window.location.href = 'dashboard.html';
          return;
        }
        if (!window.InteragoodPayU) {
          if (errEl) { errEl.textContent = 'Payment engine unavailable. Please reload.'; errEl.hidden = false; }
          return;
        }
        payBtnEl.disabled = true;
        payBtnEl.textContent = isTestMode ? 'Activating Test Dashboard...' : 'Redirecting to PayU...';
        window.InteragoodPayU.initiatePayment({
          purpose: 'subscription',
          accessToken: session.accessToken,
          amount: fee,
          productInfo: 'Interagood ' + r.charAt(0).toUpperCase() + r.slice(1) + ' Onboarding',
          firstName: p.full_name || session.username || 'Member',
          email: p.email || 'onboarding@interagood.in',
          phone: session.phone || p.phone || '',
          onSuccess: function () {
            window.location.href = 'dashboard.html';
          },
          onFailure: function (failRes) {
            payBtnEl.disabled = false;
            payBtnEl.textContent = isTestMode ? 'Activate Dashboard (Test Mode · ₹' + fee + ')' : 'Pay ₹' + fee + ' & Activate Dashboard';
            if (errEl) {
              errEl.textContent = (failRes && failRes.message) || 'Payment could not be started. Complete payment to unlock your Dashboard.';
              errEl.hidden = false;
            }
          }
        });
      });
    }

    document.addEventListener('ig:show-onboarding-card', function (ev) {
      try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
      if (!session) return;
      role = session.role || role;
      var cardObj = (ev && ev.detail && ev.detail.card) || session.profile || {};
      showOnboardingCard(cardObj, !!(ev && ev.detail && ev.detail.fromPop));
    });

    // ---- Step 3: Document Verification Page (Overview + Aadhaar Front/Back + Live Selfie) ----
    var kycCardData = null;
    var kycDocs = { front: '', back: '', selfie: '', toolbox: '' };
    var kycPaths = { front: '', back: '', selfie: '', toolbox: '' };
    var kycBusy = { front: false, back: false, selfie: false, toolbox: false, submit: false };
    var kycStream = null;
    var kycWired = false;
    var kycUnsub = null;

    function stopKycCamera() {
      if (kycStream) {
        try { kycStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        kycStream = null;
      }
      if ($('kyc-cam-video')) $('kyc-cam-video').srcObject = null;
      if ($('kyc-cam-wrap')) $('kyc-cam-wrap').hidden = true;
      if ($('kyc-selfie-frame')) $('kyc-selfie-frame').hidden = false;
    }

    function updateKycSubmitState() {
      var btn = $('kyc-request-btn');
      if (!btn) return;
      var needsToolbox = !!(kycCardData && (kycCardData.partner_type === 'carigar' || (kycCardData.partner_type === 'helper' && kycCardData.has_tools === true)));
      var ready = !!(kycDocs.front && kycDocs.back && kycDocs.selfie && (!needsToolbox || kycDocs.toolbox)) &&
        !kycBusy.front && !kycBusy.back && !kycBusy.selfie && !kycBusy.toolbox && !kycBusy.submit;
      btn.disabled = !ready;
    }

    function setKycDocPreview(kind, url, hintText, storagePath) {
      var suffix = kind === 'front' ? 'front' : kind === 'back' ? 'back' : kind === 'selfie' ? 'selfie' : 'toolbox';
      var imgId = 'kyc-' + suffix + '-img';
      var phId = 'kyc-' + suffix + '-ph';
      var cardId = 'kyc-card-' + suffix;
      var hintId = 'kyc-' + suffix + '-hint';
      kycDocs[kind] = url || '';
      if (storagePath !== undefined) kycPaths[kind] = storagePath || '';
      var img = $(imgId), ph = $(phId), cardEl = $(cardId), hintEl = $(hintId);
      if (url && img) {
        img.src = url;
        img.hidden = false;
        if (ph) ph.hidden = true;
        if (cardEl) cardEl.classList.add('ready');
      } else {
        if (img) { img.removeAttribute('src'); img.hidden = true; }
        if (ph) ph.hidden = false;
        if (cardEl) cardEl.classList.remove('ready');
      }
      if (hintEl && hintText !== undefined) hintEl.textContent = hintText;
      if (session && session.uuid && FS) {
        FS.save(session.uuid, { kycDocs: kycDocs, kycPaths: kycPaths }, session.phone);
      }
      updateKycSubmitState();
    }

    function renderKycOverview(card) {
      var grid = $('kyc-overview-grid');
      if (!grid) return;
      var c = card || {};
      var r = c.role || role || (session && session.role) || 'partner';
      var skillMap = { new: 'New', intermediate: 'Intermediate', experienced: 'Experienced' };
      var items = [
        ['Full Name (Aadhaar)', c.full_name || '-'],
        ['Date of Birth', c.date_of_birth || '-'],
        ['Age', c.age ? (c.age + ' years') : '-'],
        ['Business Name', c.business_name || '-'],
        ['Role', r.charAt(0).toUpperCase() + r.slice(1)],
        ['Mobile', '+91 ' + (c.phone || (session && session.phone) || '-')]
      ];
      if (r === 'partner' || r === 'supplier') items.push(['Category', c.category_name || '-']);
      if (r === 'partner') items.push(['Partner Type', c.partner_type === 'carigar' ? 'Carigar' : c.partner_type === 'helper' ? 'Helper' : '-']);
      if (r === 'partner' && c.partner_type === 'carigar') items.push(['Skill Level', skillMap[String(c.skill_level || '').toLowerCase()] || 'Intermediate']);
      if (r === 'partner' && c.partner_type === 'helper') {
        items.push(['Toolbox', typeof c.has_tools === 'boolean' ? (c.has_tools ? 'Yes' : 'No') : '-']);
        items.push(['Experience', (c.experience_years === 0 || c.experience_years) ? (c.experience_years + ' years') : '-']);
      }
      if (r === 'partner' && c.partner_type === 'carigar') {
        items.push(['Work Mode', c.has_team ? ('Team (' + (c.team_members_count || '-') + ' members)') : 'Solo']);
        items.push(['Toolbox', typeof c.has_tools === 'boolean' ? (c.has_tools ? 'Yes' : 'No') : '-']);
        items.push(['Work Knowledge', typeof c.knows_work_completely === 'boolean' ? (c.knows_work_completely ? 'Yes' : 'No') : '-']);
        items.push(['Experience', (c.experience_years === 0 || c.experience_years) ? (c.experience_years + ' years') : '-']);
      }
      if (r === 'architect') {
        items.push(['Experience', (c.experience_years === 0 || c.experience_years) ? (c.experience_years + ' years') : '-']);
        items.push(['Courses', c.courses_completed || c.education || '-']);
        items.push(['Design Software', c.design_software || '-']);
      }
      if (r === 'supplier') items.push(['Shop History', (c.shop_years === 0 || c.shop_years) ? (c.shop_years + ' years active') : '-']);
      items.push(['Address', c.address || '-']);
      items.push(['City / State', [c.city, c.state].filter(Boolean).join(', ') || '-']);
      items.push(['Pincode', c.pincode || '-']);

      grid.textContent = '';
      items.forEach(function (pair) {
        var box = document.createElement('div');
        box.className = 'kyc-ov-item';
        var dt = document.createElement('dt');
        dt.textContent = pair[0];
        var dd = document.createElement('dd');
        dd.textContent = String(pair[1] || '-');
        box.appendChild(dt);
        box.appendChild(dd);
        grid.appendChild(box);
      });
    }

    function applyKycRecordUI(rec) {
      var box = $('kyc-status-box');
      var pill = $('kyc-status-pill');
      var txt = $('kyc-status-text');
      var cont = $('kyc-continue-btn');
      var reqBtn = $('kyc-request-btn');
      var sparkles = $('kyc-welcome-sparkles');
      if (!box) return;
      if (!rec) {
        box.hidden = true;
        if (cont) cont.hidden = true;
        if (reqBtn) reqBtn.textContent = 'Submit for Verification';
        return;
      }

      if (rec.aadhaar_front_url && !kycDocs.front) setKycDocPreview('front', rec.aadhaar_front_url, 'Aadhaar front loaded.', rec.aadhaar_front_path || '');
      if (rec.aadhaar_back_url && !kycDocs.back) setKycDocPreview('back', rec.aadhaar_back_url, 'Aadhaar back loaded.', rec.aadhaar_back_path || '');
      if (rec.selfie_url && !kycDocs.selfie) setKycDocPreview('selfie', rec.selfie_url, 'Current selfie loaded.', rec.selfie_path || '');
      if (rec.tools_photo_url && !kycDocs.toolbox) setKycDocPreview('toolbox', rec.tools_photo_url, 'Toolbox photo loaded.', rec.tools_photo_path || '');

      var st = rec.status || 'pending';
      kycCurrentStatus = st;
      if (st !== 'approved') {
        var docsGrid = document.querySelector('.kyc-docs-grid');
        var overview = document.querySelector('.kyc-overview-box');
        var kycHead = document.querySelector('.kyc-step-head');
        var processingPage = $('step-processing');
        var inProcessing = processingPage && !processingPage.hidden;
        if (docsGrid) docsGrid.hidden = !!inProcessing;
        if (overview) overview.hidden = !!inProcessing;
        if (kycHead) kycHead.hidden = !!inProcessing;
        box.hidden = true;
        if (cont) cont.hidden = true;
        if (sparkles) sparkles.hidden = true;
        var statusText = $('kyc-status-text');
        if (statusText) statusText.textContent = '';
        var pill = $('kyc-status-pill');
        if (pill) pill.textContent = st === 'rejected' ? 'Resubmission Needed' : 'Awaiting Admin Approval';
        if (reqBtn) reqBtn.hidden = true;
        return;
      }
      var docsGrid = document.querySelector('.kyc-docs-grid');
      var overview = document.querySelector('.kyc-overview-box');
      var kycHead = document.querySelector('.kyc-step-head');
      if (docsGrid) docsGrid.hidden = approval;
      if (overview) overview.hidden = approval;
      if (kycHead) kycHead.hidden = approval;
      if (reqBtn) reqBtn.hidden = true;
      box.hidden = false;
      box.className = 'kyc-status-card ' + st;
      if (pill) {
        pill.className = 'kyc-status-pill ' + st;
        pill.textContent = st === 'approved' ? 'Approved' : st === 'rejected' ? 'Rejected' : 'Pending Verification';
      }

      if (st === 'approved') {
        var processingPage = $('step-processing');
        var stepKyc = $('step-kyc');
        if (processingPage) processingPage.hidden = true;
        if (stepKyc) stepKyc.hidden = false;
        if (txt) {
          var displayName = (kycCardData && (kycCardData.business_name || kycCardData.full_name)) || rec.business_name || rec.full_name || 'Dost';
          txt.textContent = '';
          var title = document.createElement('div');
          title.className = 'kyc-welcome-title';
          title.textContent = 'CONGRATULATIONS!';
          var message = document.createElement('div');
          message.className = 'kyc-welcome-message';
          var dear = document.createElement('span');
          dear.textContent = 'DEAR ';
          var name = document.createElement('span');
          name.className = 'kyc-welcome-name';
          name.textContent = displayName.toUpperCase();
          var rest = document.createElement('span');
          rest.textContent = ', INTERAGOOD MEIN AAPKA SWAGAT HAI. AB AAP INTERAGOOD FAMILY KA HISSA HAIN. TO CHALO SAATH MILKAR KAAM KARTE HAIN AUR APNI ALAG BHAROSE KI PAHCHAAN BANATE HAIN. AB AAP CONTINUE KARKE AAGE JAA SAKTE HAIN.';
          message.appendChild(dear); message.appendChild(name); message.appendChild(rest);
          txt.appendChild(title); txt.appendChild(message);
        }
        if (sparkles) sparkles.hidden = false;
        if (session) {
          try {
            session.profile = Object.assign({}, session.profile || {}, kycCardData || {}, rec, {
              reference_number: rec.reference_number || (kycCardData && kycCardData.reference_number) || '',
              kyc_status: 'approved'
            });
            sessionStorage.setItem('ig_session', JSON.stringify(session));
          } catch (e) {}
          if (FS) {
            FS.save(session.uuid, {
              maxStep: 4,
              profileSubmitted: true,
              profile: session.profile
            }, session.phone);
          }
        }
        if (cont) cont.hidden = false;
        if (reqBtn) reqBtn.textContent = 'Submitted & Approved';
      } else if (st === 'rejected') {
        if (sparkles) sparkles.hidden = true;
        if (txt) txt.textContent = 'Aapka verification reject hua hai' + (rec.rejection_reason ? (': ' + rec.rejection_reason) : '.') + ' Kripya clear photos dobara upload karke Submit for Verification karein.';
        if (cont) cont.hidden = true;
        if (reqBtn) reqBtn.textContent = 'Resubmit for Verification';
      } else {
        if (sparkles) sparkles.hidden = true;
        if (txt) {
          txt.textContent = 'Aapke documents verification queue (#' + (rec.queue_no || '-') + ') me submit ho gaye hain. Admin ke approve karte hi aapko yahin Continue & Pay button mil jaayega.';
        }
        if (cont) cont.hidden = true;
        if (reqBtn) reqBtn.textContent = 'Update Documents';
      }
      updateKycSubmitState();
    }

    function syncUserKycRecord() {
      if (!window.IGKycStore || !session) return Promise.resolve(null);
      return window.IGKycStore.getByUser(session.uuid, session.phone || (kycCardData && kycCardData.phone), session.accessToken)
        .then(function (rec) {
          applyKycRecordUI(rec);
          return rec;
        });
    }

    function handleKycFileSelect(kind, file) {
      var hintEl = $('kyc-' + (kind === 'front' ? 'front' : kind === 'back' ? 'back' : kind === 'selfie' ? 'selfie' : 'toolbox') + '-hint');
      if (!file) return;
      if (['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) < 0) {
        if (hintEl) hintEl.textContent = 'Only JPG, PNG or WebP images are allowed.';
        return;
      }
      if (file.size > 6 * 1024 * 1024) {
        if (hintEl) hintEl.textContent = 'File is larger than 6 MB.';
        return;
      }
      kycBusy[kind] = true;
      updateKycSubmitState();
      if (hintEl) hintEl.textContent = 'Uploading photo...';

      var uploadKind = kind === 'front' ? 'kyc_front' : kind === 'back' ? 'kyc_back' : kind === 'selfie' ? 'kyc_selfie' : 'kyc_toolbox';
      var isRemote = session && session.accessToken && String(session.uuid || '').indexOf('test_') !== 0;

      if (isRemote) {
        uploadDoc(uploadKind, file).then(function (res) {
          kycBusy[kind] = false;
          setKycDocPreview(kind, res.url, kind === 'selfie' ? 'Selfie uploaded.' : 'Photo uploaded.', res.path);
        }).catch(function (err) {
          kycBusy[kind] = false;
          if (hintEl) hintEl.textContent = (err && err.message) || 'Could not upload photo. Please retry.';
          updateKycSubmitState();
        });
        return;
      }

      var compressP = window.IGKycStore
        ? window.IGKycStore.compressImage(file, 960, 0.75)
        : Promise.resolve(URL.createObjectURL(file));

      compressP.then(function (dataUrl) {
        kycBusy[kind] = false;
        setKycDocPreview(kind, dataUrl, kind === 'selfie' ? 'Selfie ready.' : 'Photo uploaded & ready.', '');
      }).catch(function () {
        kycBusy[kind] = false;
        if (hintEl) hintEl.textContent = 'Could not read image. Try another photo.';
        updateKycSubmitState();
      });
    }

    function prefillBusinessFromCard(card) {
      if (!card) return;
      if (!built || (card.role && card.role !== role)) {
        role = card.role || role || (session && session.role) || 'partner';
        built = true;
        build();
      }
      if (role === 'partner' && (card.partner_type === 'carigar' || card.partner_type === 'helper') && partnerType !== card.partner_type) {
        partnerType = card.partner_type;
        Array.prototype.forEach.call(el.fields.querySelectorAll('[data-partner-type]'), function (o) {
          o.setAttribute('aria-checked', o.getAttribute('data-partner-type') === partnerType ? 'true' : 'false');
        });
        renderPartnerForm();
      }
      var setInput = function (id, v) {
        if (v !== undefined && v !== null && v !== '' && $(id)) $(id).value = String(v);
      };
      if (card.category_id) pendingCategoryId = String(card.category_id);
      if (card.skill_level) {
        skill = String(card.skill_level).toLowerCase();
        Array.prototype.forEach.call(el.fields.querySelectorAll('.skill-btn[data-skill]'), function (o) {
          o.setAttribute('aria-checked', o.getAttribute('data-skill') === skill ? 'true' : 'false');
        });
      }
      if (typeof card.has_team === 'boolean') {
        teamMode = card.has_team ? 'team' : 'solo';
        Array.prototype.forEach.call(el.fields.querySelectorAll('[data-team]'), function (o) {
          o.setAttribute('aria-checked', o.getAttribute('data-team') === teamMode ? 'true' : 'false');
        });
        var tWrap = $('team-members-wrap');
        if (tWrap) tWrap.hidden = teamMode !== 'team';
      }
      if (card.team_members_count) {
        memberCount = parseInt(card.team_members_count, 10) || 0;
        setInput('team_members_count', memberCount);
      }
      if (card.latitude != null && card.longitude != null) {
        coords = { lat: Number(card.latitude), lng: Number(card.longitude) };
        if ($('loc-hint')) $('loc-hint').textContent = 'Saved coordinates (' + coords.lat.toFixed(4) + ', ' + coords.lng.toFixed(4) + ').';
      }
      if (card.profile_photo_url) {
        urls.profile_photo = card.profile_photo_url;
        if ($('profile_photo-img')) { $('profile_photo-img').src = card.profile_photo_url; $('profile_photo-img').hidden = false; }
        if ($('profile_photo-hint')) $('profile_photo-hint').textContent = 'Profile photo saved.';
      }
      if (card.banner_url) {
        urls.banner = card.banner_url;
        if ($('banner-img')) { $('banner-img').src = card.banner_url; $('banner-img').hidden = false; }
        if ($('banner-hint')) $('banner-hint').textContent = 'Banner saved.';
      }
      setInput('full_name', card.full_name);
      setInput('date_of_birth', card.date_of_birth);
      if ($('dob-set') && card.date_of_birth) $('dob-set').disabled = false;
      if ($('calculated_age') && card.date_of_birth) {
        var a = calculateAge(card.date_of_birth);
        if (a !== null) $('calculated_age').value = a + ' years';
      }
      setInput('business_name', card.business_name);
      setInput('category_id', card.category_id);
      setInput('experience_years', card.experience_years);
      setInput('courses_completed', card.courses_completed || card.education);
      setInput('design_software', card.design_software);
      setInput('shop_years', card.shop_years);
      setInput('address', card.address);
      setInput('city', card.city);
      setInput('state', card.state);
      setInput('pincode', card.pincode);
      ['has_tools', 'knows_work_completely'].forEach(function (k) {
        if (typeof card[k] === 'boolean') {
          toggles[k] = card[k];
          Array.prototype.forEach.call(el.fields.querySelectorAll('[data-req-key="' + k + '"]'), function (b) {
            var match = (b.getAttribute('data-yn') === 'yes') === card[k];
            b.setAttribute('aria-checked', match ? 'true' : 'false');
          });
          var wrap = $('wrap-' + k);
          if (wrap) wrap.classList.toggle('checked', card[k]);
        }
      });
      refresh();
    }

    function wireKycStepOnce() {
      if (kycWired) return;
      kycWired = true;

      var fFront = $('kyc-aadhaar-front');
      var fBack = $('kyc-aadhaar-back');
      var fSelfie = $('kyc-selfie-file');
      var fToolbox = $('kyc-toolbox-file');
      if (fFront) fFront.addEventListener('change', function () { handleKycFileSelect('front', this.files[0]); });
      if (fBack) fBack.addEventListener('change', function () { handleKycFileSelect('back', this.files[0]); });
      if (fSelfie) fSelfie.addEventListener('change', function () { stopKycCamera(); handleKycFileSelect('selfie', this.files[0]); });
      if (fToolbox) fToolbox.addEventListener('change', function () { handleKycFileSelect('toolbox', this.files[0]); });

      var camOpen = $('kyc-cam-open');
      var camSnap = $('kyc-cam-snap');
      var camCancel = $('kyc-cam-cancel');
      if (camOpen) {
        camOpen.addEventListener('click', function () {
          var hintEl = $('kyc-selfie-hint');
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            if (fSelfie) fSelfie.click();
            return;
          }
          if (hintEl) hintEl.textContent = 'Opening camera...';
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
            .then(function (stream) {
              kycStream = stream;
              var vid = $('kyc-cam-video');
              if (vid) {
                vid.srcObject = stream;
                vid.play().catch(function () {});
              }
              if ($('kyc-cam-wrap')) $('kyc-cam-wrap').hidden = false;
              if ($('kyc-selfie-frame')) $('kyc-selfie-frame').hidden = true;
              if (hintEl) hintEl.textContent = 'Look at the camera and tap Capture Selfie.';
            })
            .catch(function () {
              if (hintEl) hintEl.textContent = 'Camera unavailable — please upload a current selfie photo.';
              if (fSelfie) fSelfie.click();
            });
        });
      }
      if (camCancel) {
        camCancel.addEventListener('click', function () {
          stopKycCamera();
          if ($('kyc-selfie-hint')) $('kyc-selfie-hint').textContent = '';
        });
      }
      if (camSnap) {
        camSnap.addEventListener('click', function () {
          var vid = $('kyc-cam-video');
          if (!vid || !vid.videoWidth) return;
          var w = 720;
          var h = Math.round((vid.videoHeight / vid.videoWidth) * w) || 540;
          var canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(vid, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          stopKycCamera();

          var isRemote = session && session.accessToken && String(session.uuid || '').indexOf('test_') !== 0;
          if (!isRemote) {
            setKycDocPreview('selfie', dataUrl, 'Current selfie captured.', '');
            return;
          }
          kycBusy.selfie = true;
          updateKycSubmitState();
          if ($('kyc-selfie-hint')) $('kyc-selfie-hint').textContent = 'Uploading selfie...';
          canvas.toBlob(function (blob) {
            if (!blob) {
              kycBusy.selfie = false;
              setKycDocPreview('selfie', dataUrl, 'Current selfie captured.', '');
              return;
            }
            uploadDoc('kyc_selfie', blob).then(function (res) {
              kycBusy.selfie = false;
              setKycDocPreview('selfie', res.url, 'Selfie uploaded.', res.path);
            }).catch(function () {
              kycBusy.selfie = false;
              setKycDocPreview('selfie', dataUrl, 'Current selfie captured.', '');
            });
          }, 'image/jpeg', 0.82);
        });
      }

      function goBackToBusiness(fromPop) {
        stopKycCamera();
        if (FS && session) FS.save(session.uuid, { currentStep: 'business' }, session.phone);
        try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
        if (!session || !session.uuid) {
          document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: !!fromPop } }));
          return;
        }
        hideAllOnboardingSteps();
        var saved = FS ? FS.load(session.uuid, session.phone) : null;
        var merged = FS ? FS.mergeProfile(saved && saved.profile, kycCardData || session.profile || {}) : (kycCardData || session.profile || {});
        prefillBusinessFromCard(merged);
        if (FS) {
          FS.save(session.uuid, { currentStep: 'business' }, session.phone);
          if (!fromPop) FS.pushRoute('business');
        }
        if ($('step-business')) {
          $('step-business').hidden = false;
          $('step-business').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }

      var editBtn = $('kyc-edit-details');
      if (editBtn) {
        editBtn.addEventListener('click', function () { goBackToBusiness(false); });
      }

      var reqBtn = $('kyc-request-btn');
      if (reqBtn) {
        reqBtn.addEventListener('click', function () {
          var needsToolbox = !!(kycCardData && (kycCardData.partner_type === 'carigar' || (kycCardData.partner_type === 'helper' && kycCardData.has_tools === true)));
          if (!kycDocs.front || !kycDocs.back || !kycDocs.selfie || (needsToolbox && !kycDocs.toolbox) || !window.IGKycStore) return;
          var errEl = $('kyc-error');
          if (errEl) errEl.hidden = true;
          kycBusy.submit = true;
          updateKycSubmitState();
          reqBtn.textContent = 'Submitting Documents...';

          var c = kycCardData || (session && session.profile) || {};
          var payload = {
            user_uuid: (session && session.uuid) || c.user_uuid || c.uuid || '',
            role: c.role || role || (session && session.role) || 'partner',
            ig_id: c.ig_id || (session && session.ig_id) || '',
            username: c.username || (session && session.username) || '',
            phone: c.phone || (session && session.phone) || '',
            full_name: c.full_name || '',
            date_of_birth: c.date_of_birth || '',
            age: c.age || null,
            business_name: c.business_name || '',
            category_id: c.category_id || null,
            category_name: c.category_name || '',
            skill_level: c.skill_level || 'intermediate',
            partner_type: c.partner_type || '',
            has_team: !!c.has_team,
            team_members_count: c.team_members_count || 0,
            has_tools: !!c.has_tools,
            knows_work_completely: !!c.knows_work_completely,
            experience_years: c.experience_years !== undefined ? c.experience_years : null,
            courses_completed: c.courses_completed || c.education || '',
            design_software: c.design_software || '',
            shop_years: c.shop_years !== undefined ? c.shop_years : null,
            address: c.address || '',
            city: c.city || '',
            state: c.state || '',
            pincode: c.pincode || '',
            latitude: c.latitude || null,
            longitude: c.longitude || null,
            profile_photo_url: c.profile_photo_url || '',
            banner_url: c.banner_url || '',
            aadhaar_front_url: kycDocs.front,
            aadhaar_back_url: kycDocs.back,
            selfie_url: kycDocs.selfie,
            tools_photo_url: kycDocs.toolbox || '',
            aadhaar_front_path: kycPaths.front || '',
            aadhaar_back_path: kycPaths.back || '',
            selfie_path: kycPaths.selfie || '',
            tools_photo_path: kycPaths.toolbox || ''
          };

          window.IGKycStore.submitRequest(payload, session && session.accessToken)
            .then(function (saved) {
              kycBusy.submit = false;
              showProcessingStep(kycCardData || (session && session.profile) || {}, false);
              applyKycRecordUI(saved);
            })
            .catch(function (err) {
              kycBusy.submit = false;
              if (errEl) {
                errEl.textContent = (err && err.message) || 'Could not submit verification documents.';
                errEl.hidden = false;
              }
              reqBtn.textContent = 'Submit for Verification';
              updateKycSubmitState();
            });
        });
      }

      var refreshBtn = $('kyc-refresh-btn');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', function () {
          refreshBtn.textContent = 'Checking...';
          syncUserKycRecord().then(function () {
            refreshBtn.textContent = 'Refresh Status';
          });
        });
      }

      var contBtn = $('kyc-continue-btn');
      if (contBtn) {
        contBtn.addEventListener('click', function () {
          stopKycCamera();
          showOnboardingCard(kycCardData || (session && session.profile) || {}, false);
        });
      }

      if (window.IGKycStore && !kycUnsub) {
        kycUnsub = window.IGKycStore.subscribe(function () {
          var stepKyc = $('step-kyc');
          if (stepKyc && !stepKyc.hidden) {
            syncUserKycRecord();
          }
        });
        setInterval(function () {
          var stepKyc = $('step-kyc');
          var processingPage = $('step-processing');
          if (stepKyc && ((!stepKyc.hidden) || (processingPage && !processingPage.hidden)) && document.visibilityState === 'visible') {
            syncUserKycRecord();
          }
        }, 6000);
      }
    }

    function showKycStep(card, fromPop) {
      try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
      if (!session || !session.uuid) {
        document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: true } }));
        return;
      }
      hideAllOnboardingSteps();
      var stepKyc = $('step-kyc');
      if (!stepKyc) { showOnboardingCard(card, fromPop); return; }

      var saved = FS ? FS.load(session.uuid, session.phone) : null;
      kycCardData = FS ? FS.mergeProfile(saved && saved.profile, card || session.profile || {}) : (card || session.profile || {});
      role = kycCardData.role || role || session.role || 'partner';
      var toolboxCard = $('kyc-card-toolbox');
      var needsToolbox = kycCardData.partner_type === 'carigar' || (kycCardData.partner_type === 'helper' && kycCardData.has_tools === true);
      if (toolboxCard) toolboxCard.hidden = !needsToolbox;
      wireKycStepOnce();

      if (saved && saved.kycDocs) {
        if (saved.kycDocs.front && !kycDocs.front) setKycDocPreview('front', saved.kycDocs.front, 'Photo restored.', (saved.kycPaths && saved.kycPaths.front) || '');
        if (saved.kycDocs.back && !kycDocs.back) setKycDocPreview('back', saved.kycDocs.back, 'Photo restored.', (saved.kycPaths && saved.kycPaths.back) || '');
        if (saved.kycDocs.selfie && !kycDocs.selfie) setKycDocPreview('selfie', saved.kycDocs.selfie, 'Selfie restored.', (saved.kycPaths && saved.kycPaths.selfie) || '');
        if (saved.kycDocs.toolbox && !kycDocs.toolbox) setKycDocPreview('toolbox', saved.kycDocs.toolbox, 'Toolbox photo restored.', (saved.kycPaths && saved.kycPaths.toolbox) || '');
      }

      if (FS) {
        FS.save(session.uuid, {
          role: role,
          phone: session.phone || kycCardData.phone || '',
          profileSubmitted: true,
          maxStep: 3,
          currentStep: 'kyc',
          profile: kycCardData
        }, session.phone || kycCardData.phone);
        if (!fromPop) FS.pushRoute('kyc');
      }

      renderKycOverview(kycCardData);
      var approval = kycCurrentStatus === 'approved' || kycCardData.kyc_status === 'approved';
      var docsGrid = document.querySelector('.kyc-docs-grid');
      var overview = document.querySelector('.kyc-overview-box');
      var kycHead = document.querySelector('.kyc-step-head');
      var reqBtn = $('kyc-request-btn');
      if (docsGrid) docsGrid.hidden = approval;
      if (overview) overview.hidden = approval;
      if (kycHead) kycHead.hidden = approval;
      if (reqBtn) reqBtn.hidden = approval;
      stepKyc.hidden = false;
      syncUserKycRecord();
      stepKyc.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function showProcessingStep(card, fromPop) {
      try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
      if (!session || !session.uuid) {
        document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: true } }));
        return;
      }
      var profile = card || session.profile || {};
      role = profile.role || role || session.role || 'partner';
      hideAllOnboardingSteps();
      if (FS) {
        FS.save(session.uuid, {
          role: role,
          phone: session.phone || profile.phone || '',
          profileSubmitted: true,
          maxStep: 3,
          currentStep: 'processing',
          profile: profile
        }, session.phone || profile.phone);
        if (!fromPop) FS.pushRoute('processing');
      }
      var page = $('step-processing');
      if (!page) { showKycStep(profile, fromPop); return; }
      var stepKyc = $('step-kyc');
      if (stepKyc) stepKyc.hidden = true;
      page.hidden = false;
      var loaderVideo = $('processing-video');
      if (loaderVideo) {
        loaderVideo.currentTime = 0;
        var playResult = loaderVideo.play();
        if (playResult && playResult.catch) playResult.catch(function () {});
      }
      page.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    document.addEventListener('ig:show-kyc', function (ev) {
      try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) {}
      if (!session) return;
      role = session.role || role;
      var cardObj = (ev && ev.detail && ev.detail.card) || session.profile || {};
      showKycStep(cardObj, !!(ev && ev.detail && ev.detail.fromPop));
    });

  function openBusinessStep(fromPop) {
    try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) { session = null; }
    if (!session || !session.uuid) {
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: true } }));
      return;
    }
    stopKycCamera();
    hideAllOnboardingSteps();
    var saved = FS ? FS.load(session.uuid, session.phone) : null;
    var merged = FS ? FS.mergeProfile(saved && saved.profile, session.profile || {}) : (session.profile || {});
    var targetRole = merged.role || session.role || role || 'partner';
    if (!built || role !== targetRole) {
      role = targetRole;
      built = true;
      build();
    }
    prefillBusinessFromCard(merged);
    if (FS) {
      FS.save(session.uuid, { currentStep: 'business', role: role, phone: session.phone || '' }, session.phone);
      if (!fromPop) FS.pushRoute('business');
    }
    if ($('step-business')) {
      $('step-business').hidden = false;
      $('step-business').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    refresh();
  }

  document.addEventListener('ig:account', function (e) {
    try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) { session = null; }
    role = (e && e.detail && e.detail.role) || (session && session.role) || 'partner';
    built = true;
    build();
    var saved = (FS && session && session.uuid) ? FS.load(session.uuid, session.phone) : null;
    var merged = FS ? FS.mergeProfile(saved && saved.profile, (session && session.profile) || {}) : ((session && session.profile) || {});
    prefillBusinessFromCard(merged);
    refresh();
  });

  document.addEventListener('ig:navigate-step', function (ev) {
    var d = (ev && ev.detail) || {};
    var st = d.step;
    if (st !== 'business' && st !== 'processing' && st !== 'kyc' && st !== 'card') return;
    try { session = JSON.parse(sessionStorage.getItem('ig_session')); } catch (err) { session = null; }
    if (!session || !session.uuid) {
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: true } }));
      return;
    }
    var saved = FS ? FS.load(session.uuid, session.phone) : null;
    var merged = FS ? FS.mergeProfile(saved && saved.profile, session.profile || {}) : (session.profile || {});

    if (st === 'business') {
      openBusinessStep(!!d.fromPop);
      return;
    }
    if (st === 'kyc') {
      var hasProfile = !!((saved && saved.profileSubmitted) || merged.business_name);
      if (!hasProfile) {
        openBusinessStep(true);
        return;
      }
      showKycStep(merged, !!d.fromPop);
      return;
    }
    if (st === 'processing') {
      var hasProfile = !!((saved && saved.profileSubmitted) || merged.business_name || merged.full_name);
      if (!hasProfile) { openBusinessStep(true); return; }
      showProcessingStep(merged, !!d.fromPop);
      return;
    }
    if (st === 'card') {
      var isApproved = kycCurrentStatus === 'approved' || merged.kyc_status === 'approved' || (saved && saved.maxStep >= 4 && merged.kyc_status === 'approved');
      if (!isApproved) {
        if (window.IGKycStore) {
          window.IGKycStore.getByUser(session.uuid, session.phone || merged.phone, session.accessToken).then(function (rec) {
            if (rec && rec.status === 'approved') {
              showOnboardingCard(Object.assign({}, merged, rec), !!d.fromPop);
            } else if ((saved && saved.profileSubmitted) || merged.business_name) {
              showKycStep(merged, true);
            } else {
              openBusinessStep(true);
            }
          });
        } else {
          showKycStep(merged, true);
        }
        return;
      }
      showOnboardingCard(merged, !!d.fromPop);
    }
  });

  // Partner is not ready to work yet: show the guidance screen instead of the onboarding card.
  function showNotReady() {
    var biz = $('step-business'), card = $('step-card'), done = $('step-done'), nr = $('step-notready'), rs = $('step-restricted');
    if (biz) biz.hidden = true;
    if (card) card.hidden = true;
    if (done) done.hidden = true;
    if (rs) rs.hidden = true;
    if (nr) nr.hidden = false;
    var errEl = $('biz-error'); if (errEl) errEl.hidden = true;
    if (nr) nr.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Unverified partner still inside the 7-day cooldown: show the restriction screen.
  function showRestricted(until) {
    var biz = $('step-business'), card = $('step-card'), done = $('step-done'), nr = $('step-notready'), rs = $('step-restricted');
    if (biz) biz.hidden = true;
    if (card) card.hidden = true;
    if (done) done.hidden = true;
    if (nr) nr.hidden = true;
    if (rs) rs.hidden = false;
    var ms = Math.max(0, until - Date.now());
    var days = Math.ceil(ms / 86400000);
    var msg = $('restricted-msg');
    if (msg) msg.textContent = 'Aapke 7 din abhi poore nahi hue hain. ' + (days > 0 ? days + ' din' : 'thoda time') + ' baad hi aap dobara apply kar sakte hain.';
    var errEl = $('biz-error'); if (errEl) errEl.hidden = true;
    if (rs) rs.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  document.addEventListener('ig:show-restricted', function (ev) {
    var until = ev && ev.detail && ev.detail.until;
    if (until) showRestricted(until);
  });

  // "Go to Home" logs the user out.
  Array.prototype.forEach.call(document.querySelectorAll('.go-home'), function (btn) {
    if (btn.getAttribute('data-wired')) return;
    btn.setAttribute('data-wired', '1');
    btn.addEventListener('click', function () {
      if (FS) FS.clearSessionOnly();
      else try { sessionStorage.removeItem('ig_session'); } catch (err) {}
      window.location.href = 'index.html';
    });
  });
})();
