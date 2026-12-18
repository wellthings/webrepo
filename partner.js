(function () {
  'use strict';
  var API = (window.SITE && window.SITE.apiBase) || '';
  var ROLE_LABELS = { supplier: 'Supplier', partner: 'Partner', architect: 'Architect' };
  var $ = function (id) { return document.getElementById(id); };

  var state = { role: null, phoneOk: false, verified: true, otpToken: 'test_token', usernameOk: false, passwordOk: false };
  var el = {
    stepRole: $('step-role'), stepSignup: $('step-signup'), stepDone: $('step-done'),
    chosen: $('chosen-role'), phone: $('phone'), phoneHint: $('phone-hint'), send: $('send-otp'),
    otpField: $('otp-field'), otp: $('otp'), otpHint: $('otp-hint'), verify: $('verify-otp'), resend: $('resend-otp'),
    username: $('username'), usernameHint: $('username-hint'), password: $('password'), passwordHint: $('password-hint'),
    toggle: $('toggle-password'), agree: $('agree'), create: $('create-btn'), error: $('form-error'),
    roleNext: $('role-next'), signupBack: $('signup-back'), signupNext: $('signup-next')
  };
  var fieldOf = function (input) { return input.closest('.field'); };
  var FS = window.IGFlowState || null;

  function mark(input, hintEl, status, text) {
    var f = fieldOf(input);
    f.classList.toggle('ok', status === 'ok');
    f.classList.toggle('bad', status === 'bad');
    if (text !== undefined) hintEl.textContent = text;
  }

  var phoneSeq = 0, usernameSeq = 0, usernameRetryTimer = null, usernameLastChecked = '', usernameHadError = false;

  function api(path, options) {
    return fetch(API + path, options).then(function (res) {
      return res.text().then(function (txt) {
        var data = {};
        if (txt) {
          try { data = JSON.parse(txt); } catch (e) { data = { message: txt }; }
        }
        if (!res.ok) {
          var err = new Error(data.message || 'Something went wrong. Please try again.');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }
  function post(path, body) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  function debounce(fn, ms) {
    var t;
    var wrapped = function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); };
    wrapped.cancel = function () { clearTimeout(t); };
    return wrapped;
  }

  function hideAllSections() {
    ['step-role', 'step-login', 'step-si-login', 'step-signup', 'step-done', 'step-business', 'step-kyc', 'step-notready', 'step-restricted', 'step-card', 'step-download'].forEach(function (id) {
      var n = $(id);
      if (n) n.hidden = true;
    });
    document.body.classList.remove('logging-in', 'si-logging-in');
  }

  function updateRoleNextButton() {
    if (!el.roleNext) return;
    var activeSession = null;
    try { activeSession = JSON.parse(sessionStorage.getItem('ig_session') || 'null'); } catch (e) {}
    if (activeSession && activeSession.uuid) {
      var st = FS ? FS.load(activeSession.uuid, activeSession.phone) : null;
      var target = (st && st.currentStep) || 'business';
      el.roleNext.textContent = target === 'card'
        ? 'Next: Payment & Card \u2192'
        : target === 'kyc'
          ? 'Next: Verification \u2192'
          : 'Next: Business Profile \u2192';
      el.roleNext.hidden = false;
      return;
    }
    var draft = FS ? FS.loadSignupDraft() : null;
    if (state.role || (draft && draft.role)) {
      el.roleNext.textContent = 'Next: Continue Signup \u2192';
      el.roleNext.hidden = false;
      return;
    }
    el.roleNext.hidden = true;
  }

  function updateSignupNavButtons() {
    if (!el.signupNext) return;
    var activeSession = null;
    try { activeSession = JSON.parse(sessionStorage.getItem('ig_session') || 'null'); } catch (e) {}
    el.signupNext.hidden = !(activeSession && activeSession.uuid);
  }

  function openRoleStep(fromPop) {
    hideAllSections();
    if (el.stepRole) {
      el.stepRole.hidden = false;
      updateRoleNextButton();
      el.stepRole.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (!fromPop && FS) FS.pushRoute('role');
  }

  function openSignupStep(chosenRole, fromPop) {
    var r = chosenRole || state.role || (FS && FS.loadSignupDraft() && FS.loadSignupDraft().role) || 'partner';
    if (state.role && state.role !== r) resetForm();
    state.role = r;
    cards.forEach(function (c) { c.setAttribute('aria-checked', c.getAttribute('data-role') === r ? 'true' : 'false'); });
    el.chosen.textContent = ROLE_LABELS[r] || r;
    hideAllSections();
    el.stepSignup.hidden = false;
    updateSignupNavButtons();
    if (FS) {
      FS.saveSignupDraft({
        role: state.role,
        phone: el.phone.value,
        username: el.username.value,
        agree: el.agree.checked
      });
      if (!fromPop) FS.pushRoute('signup');
    }
    el.stepSignup.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // role selection -> opens Signup directly
  var cards = Array.prototype.slice.call(document.querySelectorAll('.role-card'));
  cards.forEach(function (card) {
    card.addEventListener('click', function () {
      openSignupStep(card.getAttribute('data-role'), false);
    });
  });

  $('change-role').addEventListener('click', function () {
    openRoleStep(false);
  });
  if (el.signupBack) {
    el.signupBack.addEventListener('click', function () {
      openRoleStep(false);
    });
  }
  if (el.signupNext) {
    el.signupNext.addEventListener('click', function () {
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'business', fromPop: false } }));
    });
  }
  if (el.roleNext) {
    el.roleNext.addEventListener('click', function () {
      var activeSession = null;
      try { activeSession = JSON.parse(sessionStorage.getItem('ig_session') || 'null'); } catch (e) {}
      if (activeSession && activeSession.uuid) {
        var st = FS ? FS.load(activeSession.uuid, activeSession.phone) : null;
        var target = (st && st.currentStep) || 'business';
        document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: target, fromPop: false } }));
        return;
      }
      var draft = FS ? FS.loadSignupDraft() : null;
      if (state.role || (draft && draft.role)) {
        openSignupStep(state.role || draft.role, false);
      }
    });
  }

  function resetForm() {
    phoneSeq++;
    usernameSeq++;
    usernameLastChecked = '';
    usernameHadError = false;
    if (checkPhone && checkPhone.cancel) checkPhone.cancel();
    if (checkUsername && checkUsername.cancel) checkUsername.cancel();
    clearTimeout(usernameRetryTimer);
    state.phoneOk = state.usernameOk = state.passwordOk = false;
    state.verified = true;
    state.otpToken = 'test_token';
    $('signup-form').reset();
    ['phone', 'otp', 'username', 'password'].forEach(function (n) { var f = document.querySelector('[data-field="' + n + '"]'); if (f) f.classList.remove('ok', 'bad'); });
    if (el.phoneHint) el.phoneHint.textContent = 'Enter any 10-digit number (OTP is turned off for testing).';
    if (el.otpHint) el.otpHint.textContent = '';
    if (el.usernameHint) el.usernameHint.textContent = 'Letters, numbers, dot or underscore. At least 3 characters.';
    if (el.passwordHint) el.passwordHint.textContent = 'At least 6 characters, mixing letters and numbers.';
    el.phone.disabled = false;
    if (el.otpField) el.otpField.hidden = true;
    if (el.send) { el.send.hidden = true; el.send.disabled = true; }
    setAccountFieldsEnabled(true);
    el.create.textContent = 'Create account';
    el.error.hidden = true;
    refresh();
  }

  function setAccountFieldsEnabled(on) {
    el.username.disabled = el.password.disabled = el.toggle.disabled = !on;
  }

  // phone: digits only, live availability check + OTP bypass for testing
  var checkPhone = debounce(function (phone) {
    var seq = ++phoneSeq;
    var qs = '/availability?phone=' + encodeURIComponent(phone) + (state.role ? '&role=' + encodeURIComponent(state.role) : '');
    api(qs).then(function (d) {
      if (seq !== phoneSeq || el.phone.value !== phone) return;
      state.phoneOk = !!d.available;
      mark(el.phone, el.phoneHint, d.available ? 'ok' : 'bad', d.available ? 'Number is ready (OTP disabled for test).' : 'This number is already registered. You can still test with another number.');
      refresh();
    }).catch(function () {
      if (seq !== phoneSeq || el.phone.value !== phone) return;
      state.phoneOk = true;
      mark(el.phone, el.phoneHint, 'ok', 'Number accepted (Test mode - OTP bypassed).');
      refresh();
    });
  }, 300);

  el.phone.addEventListener('input', function () {
    el.phone.value = el.phone.value.replace(/\D/g, '').slice(0, 10);
    var v = el.phone.value;
    state.phoneOk = false;
    if (el.send) { el.send.hidden = true; el.send.disabled = true; }
    if (el.otpField) el.otpField.hidden = true;
    if (!v) return mark(el.phone, el.phoneHint, '', '');
    if (!/^[6-9]/.test(v)) return mark(el.phone, el.phoneHint, 'bad', 'Mobile number must start with 6, 7, 8 or 9.');
    if (v.length < 10) return mark(el.phone, el.phoneHint, '', v.length + ' of 10 digits');
    
    // 10 digits entered - instantly ready for testing without OTP!
    state.phoneOk = true;
    state.verified = true;
    state.otpToken = 'test_token_' + v;
    mark(el.phone, el.phoneHint, 'ok', 'Mobile number accepted (Test mode - OTP bypassed).');
    setAccountFieldsEnabled(true);
    refresh();
    checkPhone(v);
  });

  // OTP field is intentionally bypassed for testing
  if (el.otpField) el.otpField.hidden = true;
  if (el.send) el.send.hidden = true;

  // username
  function runUsernameCheck(name, attempt) {
    var seq = ++usernameSeq;
    clearTimeout(usernameRetryTimer);
    usernameHadError = false;
    var qs = '/availability?username=' + encodeURIComponent(name) + (state.role ? '&role=' + encodeURIComponent(state.role) : '');
    api(qs).then(function (d) {
      if (seq !== usernameSeq || el.username.value.trim() !== name) return;
      usernameLastChecked = name;
      usernameHadError = false;
      state.usernameOk = !!d.available;
      mark(el.username, el.usernameHint, d.available ? 'ok' : 'bad', d.available ? 'Username is available.' : 'This username is taken. Try another one.');
      refresh();
    }).catch(function (err) {
      if (seq !== usernameSeq || el.username.value.trim() !== name) return;
      state.usernameOk = false;
      refresh();
      var tries = attempt || 0;
      if (tries < 2 && (!err || !err.status || err.status === 429 || err.status >= 500)) {
        mark(el.username, el.usernameHint, '', 'Checking availability...');
        usernameRetryTimer = setTimeout(function () {
          if (el.username.value.trim() === name) runUsernameCheck(name, tries + 1);
        }, 1200);
        return;
      }
      usernameLastChecked = '';
      usernameHadError = true;
      var msg = (err && err.status === 429)
        ? 'Too many checks right now. Wait a few seconds and try again.'
        : 'Could not check the username. Please try again.';
      mark(el.username, el.usernameHint, 'bad', msg);
    });
  }
  var checkUsername = debounce(function (name) {
    runUsernameCheck(name, 0);
  }, 350);
  function handleUsernameChange(forceImmediate) {
    var v = el.username.value.trim();
    clearTimeout(usernameRetryTimer);
    if (!v) {
      usernameSeq++;
      usernameLastChecked = '';
      usernameHadError = false;
      checkUsername.cancel();
      state.usernameOk = false;
      refresh();
      return mark(el.username, el.usernameHint, '', 'Letters, numbers, dot or underscore. At least 3 characters.');
    }
    if (!/^[A-Za-z0-9._]{3,60}$/.test(v)) {
      usernameSeq++;
      usernameLastChecked = '';
      usernameHadError = false;
      checkUsername.cancel();
      state.usernameOk = false;
      refresh();
      return mark(el.username, el.usernameHint, 'bad', 'Use at least 3 letters, numbers, dot or underscore.');
    }
    if (forceImmediate && usernameLastChecked === v && !usernameHadError) return;
    usernameLastChecked = '';
    usernameHadError = false;
    state.usernameOk = false;
    refresh();
    mark(el.username, el.usernameHint, '', 'Checking availability...');
    if (forceImmediate) {
      checkUsername.cancel();
      runUsernameCheck(v, 0);
    } else {
      checkUsername(v);
    }
  }
  el.username.addEventListener('input', function () { handleUsernameChange(false); });
  el.username.addEventListener('change', function () { handleUsernameChange(true); });
  el.username.addEventListener('blur', function () {
    var v = el.username.value.trim();
    if (v && /^[A-Za-z0-9._]{3,60}$/.test(v) && (usernameHadError || usernameLastChecked !== v)) handleUsernameChange(true);
  });

  // password
  el.password.addEventListener('input', function () {
    var v = el.password.value;
    state.passwordOk = v.length >= 6 && /[A-Za-z]/.test(v) && /\d/.test(v);
    if (!v) mark(el.password, el.passwordHint, '', 'At least 6 characters, mixing letters and numbers.');
    else mark(el.password, el.passwordHint, state.passwordOk ? 'ok' : 'bad', state.passwordOk ? 'Strong enough.' : 'Use at least 6 characters with both letters and numbers.');
    refresh();
  });
  el.toggle.addEventListener('click', function () {
    var show = el.password.type === 'password';
    el.password.type = show ? 'text' : 'password';
    el.toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    el.toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    el.toggle.querySelector('.eye-open').hidden = show;
    el.toggle.querySelector('.eye-off').hidden = !show;
  });

  function syncSignupDraft() {
    if (!FS || !state.role) return;
    FS.saveSignupDraft({
      role: state.role,
      phone: el.phone.value,
      username: el.username.value,
      agree: el.agree.checked
    });
  }
  el.phone.addEventListener('input', syncSignupDraft);
  el.username.addEventListener('input', syncSignupDraft);
  el.agree.addEventListener('change', function () { syncSignupDraft(); refresh(); });
  function refresh() {
    el.create.disabled = !(el.agree.checked && state.phoneOk && state.usernameOk && state.passwordOk);
  }

  // submit
  $('signup-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (el.create.disabled) return;
    el.create.disabled = true;
    el.create.textContent = 'Creating account...';
    el.error.hidden = true;

    function proceedToBusiness(d) {
      var ph = el.phone.value, un = el.username.value.trim();
      var uid = d.uuid || ('usr_' + Date.now().toString(36));
      var chosenRole = d.role || state.role;
      try {
        sessionStorage.setItem('ig_session', JSON.stringify({
          uuid: uid,
          role: chosenRole,
          username: d.username || un,
          phone: ph,
          payment_status: 'unpaid',
          accessToken: d.accessToken || 'test_token',
          refreshToken: d.refreshToken || 'test_refresh'
        }));
      } catch (err) { /* storage unavailable */ }
      if (FS) {
        FS.clearSignupDraft();
        FS.save(uid, {
          role: chosenRole,
          phone: ph,
          currentStep: 'business',
          maxStep: 2
        }, ph);
        FS.pushRoute('business');
      }
      el.stepRole.hidden = el.stepSignup.hidden = true;
      $('done-summary').textContent = (ROLE_LABELS[chosenRole] || chosenRole) + ' - +91 ' + ph.slice(0, 3) + 'XXXXXXX - ' + un.slice(0, 2) + 'XXXX';
      el.stepDone.hidden = false;
      $('step-business').hidden = false;
      document.dispatchEvent(new CustomEvent('ig:account', { detail: { role: chosenRole } }));
      $('step-business').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    post('/register', {
      role: state.role, phone: el.phone.value, otpToken: state.otpToken || 'test_token', termsAccepted: true,
      username: el.username.value.trim(), password: el.password.value
    }).then(function (d) {
      proceedToBusiness(d);
    }).catch(function (err) {
      el.error.textContent = (err && err.message) || 'Could not create account. Please try again.';
      el.error.hidden = false;
      el.create.textContent = 'Create account';
      refresh();
    });
  });

  function restoreActiveSessionOrDraft() {
    var savedSession = null;
    try { savedSession = JSON.parse(sessionStorage.getItem('ig_session') || 'null'); } catch (e) {}

    if (savedSession && savedSession.uuid) {
      hideAllSections();
      var sp = savedSession.profile || {};
      var savedFlow = FS ? FS.load(savedSession.uuid, savedSession.phone || sp.phone) : null;
      var mergedProfile = FS ? FS.mergeProfile(savedFlow && savedFlow.profile, sp) : sp;
      savedSession.profile = mergedProfile;
      try { sessionStorage.setItem('ig_session', JSON.stringify(savedSession)); } catch (e) {}

      var kycP = window.IGKycStore
        ? window.IGKycStore.getByUser(savedSession.uuid, savedSession.phone || mergedProfile.phone, savedSession.accessToken)
        : Promise.resolve(null);

      kycP.then(function (rec) {
        var st = (rec && rec.status) || mergedProfile.kyc_status || '';
        var hashStep = FS ? FS.getStepFromHash(location.hash) : 'role';
        var desired = (hashStep === 'business' || hashStep === 'kyc' || hashStep === 'card')
          ? hashStep
          : ((savedFlow && savedFlow.currentStep) || '');

        if (st === 'approved') {
          var approvedCard = Object.assign({}, mergedProfile, rec || {}, {
            reference_number: (rec && rec.reference_number) || mergedProfile.reference_number || ''
          });
          if (desired === 'kyc') {
            document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: approvedCard, fromPop: true } }));
          } else if (desired === 'business') {
            document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'business', fromPop: true } }));
          } else {
            document.dispatchEvent(new CustomEvent('ig:show-onboarding-card', { detail: { card: approvedCard, fromPop: true } }));
          }
          return;
        }

        if ((rec && (st === 'pending' || st === 'rejected')) || (savedFlow && savedFlow.profileSubmitted) || mergedProfile.business_name) {
          var card = Object.assign({}, mergedProfile, rec || {});
          if (desired === 'business') {
            document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'business', fromPop: true } }));
          } else {
            document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: card, fromPop: true } }));
          }
          return;
        }

        document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'business', fromPop: true } }));
      });
      return;
    }

    // No active session: restore pre-auth signup draft if present
    var draft = FS ? FS.loadSignupDraft() : null;
    if (draft && draft.role) {
      state.role = draft.role;
      cards.forEach(function (c) { c.setAttribute('aria-checked', c.getAttribute('data-role') === draft.role ? 'true' : 'false'); });
      el.chosen.textContent = ROLE_LABELS[draft.role] || draft.role;
      if (draft.phone) {
        el.phone.value = draft.phone;
        if (/^[6-9]\d{9}$/.test(draft.phone)) {
          state.phoneOk = true;
          state.verified = true;
          state.otpToken = 'test_token_' + draft.phone;
          mark(el.phone, el.phoneHint, 'ok', 'Mobile number accepted (Test mode - OTP bypassed).');
        }
      }
      if (draft.username) {
        el.username.value = draft.username;
        if (/^[A-Za-z0-9._]{3,60}$/.test(draft.username)) {
          runUsernameCheck(draft.username, 0);
        }
      }
      if (draft.agree) el.agree.checked = true;
      refresh();
    }

    var initStep = FS ? FS.getStepFromHash(location.hash) : 'role';
    if (initStep === 'signup' && draft && draft.role) {
      openSignupStep(draft.role, true);
      if (FS) FS.pushRoute('signup', true);
    } else if (initStep !== 'login' && initStep !== 'si-login') {
      updateRoleNextButton();
      if (FS) FS.pushRoute('role', true);
    }
  }

  document.addEventListener('ig:navigate-step', function (ev) {
    var d = (ev && ev.detail) || {};
    if (d.step === 'role') {
      openRoleStep(!!d.fromPop);
    } else if (d.step === 'signup') {
      openSignupStep(d.role || state.role, !!d.fromPop);
    }
  });

  window.addEventListener('popstate', function (ev) {
    var st = (ev && ev.state && ev.state.igStep) || (FS ? FS.getStepFromHash(location.hash) : 'role');
    if (st === 'resume') st = 'card';
    document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: st, fromPop: true } }));
  });

  restoreActiveSessionOrDraft();

  // terms and privacy, fetched from the backend (stored in the admin_uploads bucket)
  var modal = $('doc-modal'), body = $('doc-body'), lastFocus = null;
  var DOC_TITLES = { terms: 'Terms & Conditions', privacy: 'Privacy Policy' };
  function renderBlocks(blocks) {
    body.textContent = '';
    var list = null;
    blocks.forEach(function (b) {
      var bullet = b.type === 'paragraph' && /^[-•]\s+/.test(b.text);
      if (!bullet) list = null;
      var node;
      if (bullet) {
        if (!list) { list = document.createElement('ul'); body.appendChild(list); }
        node = document.createElement('li');
        node.textContent = b.text.replace(/^[-•]\s+/, '');
        list.appendChild(node);
        return;
      }
      node = document.createElement(b.type === 'title' ? 'h3' : b.type === 'heading' ? 'h4' : 'p');
      node.textContent = b.text;
      body.appendChild(node);
    });
  }
  function openDoc(doc) {
    lastFocus = document.activeElement;
    $('doc-title').textContent = DOC_TITLES[doc];
    body.textContent = 'Loading...';
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('doc-close').focus();
    api('/content/common/' + doc).then(function (d) { renderBlocks(d.blocks || []); })
      .catch(function () { body.textContent = 'This document could not be loaded right now. Please try again in a moment.'; });
  }
  function closeDoc() {
    modal.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.doc-link'), function (b) {
    b.addEventListener('click', function () { openDoc(b.getAttribute('data-doc')); });
  });
  $('doc-close').addEventListener('click', closeDoc);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeDoc(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeDoc(); });
})();

