(function () {
  'use strict';
  var API = (window.SITE && window.SITE.apiBase) || '';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('login-form');
  var topTrigger = $('top-login');
  var backBtn = $('login-back');
  var signupBtn = $('lg-signup');

  var siForm = $('si-login-form');
  var siTopTrigger = $('top-si-login');
  var siBackBtn = $('si-login-back');

  if (!form && !siForm) return;

  var phone = $('lg-phone');
  var pass = $('lg-pass');
  var togglePass = $('lg-toggle-pass');
  var submit = $('lg-submit');
  var msg = $('lg-msg');
  var errBox = $('lg-error');
  var busy = false;

  var siPhone = $('si-lg-phone');
  var siPass = $('si-lg-pass');
  var siTogglePass = $('si-lg-toggle-pass');
  var siSubmit = $('si-lg-submit');
  var siMsg = $('si-lg-msg');
  var siErrBox = $('si-lg-error');
  var siBusy = false;

  var FS = window.IGFlowState || null;

  function hideOtherSteps() {
    ['step-role', 'step-signup', 'step-done', 'step-business', 'step-kyc', 'step-notready', 'step-restricted', 'step-card', 'step-download'].forEach(function (id) {
      if ($(id)) $(id).hidden = true;
    });
  }

  function show(on, fromPop) {
    if (on) {
      document.body.classList.remove('si-logging-in');
      if ($('step-si-login')) $('step-si-login').hidden = true;
    }
    document.body.classList.toggle('logging-in', on);
    if ($('step-login')) $('step-login').hidden = !on;
    if (on) {
      hideOtherSteps();
      say('');
      if (phone) phone.focus();
      if (!fromPop && FS) FS.pushRoute('login');
      else if (!fromPop && location.hash !== '#login') history.replaceState(null, '', '#login');
    } else if (location.hash === '#login' && !fromPop) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  function showSi(on, fromPop) {
    if (on) {
      document.body.classList.remove('logging-in');
      if ($('step-login')) $('step-login').hidden = true;
    }
    document.body.classList.toggle('si-logging-in', on);
    if ($('step-si-login')) $('step-si-login').hidden = !on;
    if (on) {
      hideOtherSteps();
      saySi('');
      if (siPhone) siPhone.focus();
      if (!fromPop && FS) FS.pushRoute('si-login');
      else if (!fromPop && location.hash !== '#si-login') history.replaceState(null, '', '#si-login');
    } else if (location.hash === '#si-login' && !fromPop) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  if (topTrigger) {
    topTrigger.addEventListener('click', function (e) {
      e.preventDefault();
      show(true, false);
    });
  }
  if (backBtn) {
    backBtn.addEventListener('click', function () {
      show(false, false);
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: false } }));
    });
  }
  if (signupBtn) {
    signupBtn.addEventListener('click', function () {
      show(false, false);
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: false } }));
    });
  }

  if (siTopTrigger) {
    siTopTrigger.addEventListener('click', function (e) {
      e.preventDefault();
      showSi(true, false);
    });
  }
  if (siBackBtn) {
    siBackBtn.addEventListener('click', function () {
      showSi(false, false);
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'role', fromPop: false } }));
    });
  }

  document.addEventListener('ig:navigate-step', function (ev) {
    var d = (ev && ev.detail) || {};
    if (d.step === 'login' && form) {
      show(true, !!d.fromPop);
    } else if (d.step === 'si-login' && siForm) {
      showSi(true, !!d.fromPop);
    } else if (d.step && d.step !== 'login' && d.step !== 'si-login') {
      document.body.classList.remove('logging-in', 'si-logging-in');
      if ($('step-login')) $('step-login').hidden = true;
      if ($('step-si-login')) $('step-si-login').hidden = true;
    }
  });

  function applyHashRoute() {
    var active = null;
    try { active = JSON.parse(sessionStorage.getItem('ig_session') || 'null'); } catch (e) {}
    if (active && active.uuid && (location.hash === '#login' || location.hash === '#si-login')) return;
    if (location.hash === '#si-login' && siForm) {
      showSi(true, true);
    } else if (location.hash === '#login' && form) {
      show(true, true);
    }
  }
  applyHashRoute();
  window.addEventListener('hashchange', applyHashRoute);

  function bindEye(btn, input) {
    if (!btn || !input) return;
    btn.addEventListener('click', function () {
      var isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      btn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
      btn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
      var openEye = btn.querySelector('.eye-open');
      var offEye = btn.querySelector('.eye-off');
      if (openEye) openEye.hidden = isHidden;
      if (offEye) offEye.hidden = !isHidden;
    });
  }

  bindEye(togglePass, pass);
  bindEye(siTogglePass, siPass);

  function say(text, bad) {
    if (msg) {
      msg.textContent = bad ? '' : (text || '');
      msg.style.color = '';
    }
    if (errBox) {
      errBox.textContent = bad ? (text || '') : '';
      errBox.hidden = !(bad && text);
    }
  }

  function saySi(text, bad) {
    if (siMsg) {
      siMsg.textContent = bad ? '' : (text || '');
      siMsg.style.color = '';
    }
    if (siErrBox) {
      siErrBox.textContent = bad ? (text || '') : '';
      siErrBox.hidden = !(bad && text);
    }
  }

  function validate() {
    if (!submit) return;
    var phoneOk = phone && /^[6-9]\d{9}$/.test(phone.value);
    var hasPass = pass && pass.value.length > 0;
    submit.disabled = busy || !(phoneOk && hasPass);
  }

  function validateSi() {
    if (!siSubmit) return;
    var phoneOk = siPhone && /^[6-9]\d{9}$/.test(siPhone.value);
    var hasPass = siPass && siPass.value.length > 0;
    siSubmit.disabled = siBusy || !(phoneOk && hasPass);
  }

  if (phone) {
    phone.addEventListener('input', function () {
      phone.value = phone.value.replace(/\D/g, '').slice(0, 10);
      validate();
    });
  }
  if (pass) pass.addEventListener('input', validate);

  if (siPhone) {
    siPhone.addEventListener('input', function () {
      siPhone.value = siPhone.value.replace(/\D/g, '').slice(0, 10);
      validateSi();
    });
  }
  if (siPass) siPass.addEventListener('input', validateSi);

  function post(path, data) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.message || d.error || 'Invalid mobile number or password');
        return d;
      });
    });
  }

  function saveSiSessionAndRedirect(d, phoneNumber) {
    var payload = {
      uuid: d.uuid,
      role: d.role || 'site_inspector',
      username: d.username || '',
      phone: (d.profile && d.profile.phone) || phoneNumber || '',
      is_online: !!d.is_online,
      profile: d.profile || null,
      accessToken: d.accessToken,
      refreshToken: d.refreshToken
    };
    sessionStorage.setItem('ig_si_session', JSON.stringify(payload));
    sessionStorage.setItem('ig_session', JSON.stringify(payload));
    location.href = 'si-dashboard.html';
  }

  function routeUser(d) {
    if (d.role === 'site_inspector') {
      saveSiSessionAndRedirect(d, phone ? phone.value : '');
      return;
    }
    var phoneForKyc = (d.profile && d.profile.phone) || (phone ? phone.value : '') || '';
    var savedFlow = FS ? FS.load(d.uuid, phoneForKyc) : null;
    var p = FS ? FS.mergeProfile(savedFlow && savedFlow.profile, d.profile || {}) : (d.profile || {});
    var isPaid = d.payment_active !== undefined ? !!d.payment_active : d.payment_status === 'paid';
    sessionStorage.setItem('ig_session', JSON.stringify({
      uuid: d.uuid,
      role: d.role,
      username: d.username,
      phone: phoneForKyc,
      payment_status: isPaid ? 'paid' : (d.payment_status || 'unpaid'),
      payment_active: isPaid,
      next_due_at: d.next_due_at || (d.profile && d.profile.next_due_at) || null,
      is_online: isPaid && !!d.is_online,
      profile: p,
      accessToken: d.accessToken,
      refreshToken: d.refreshToken
    }));
    if (isPaid && (d.profile_completed || (savedFlow && savedFlow.profileSubmitted))) {
      location.href = 'dashboard.html';
      return;
    }
    show(false, true);
    if ($('step-role')) $('step-role').hidden = true;

    var until = p.restricted_until ? new Date(p.restricted_until).getTime() : 0;
    if (d.role === 'partner' && until > Date.now()) {
      document.dispatchEvent(new CustomEvent('ig:show-restricted', { detail: { until: until } }));
      return;
    }

    var kycCheck = d.kyc_request
      ? Promise.resolve(d.kyc_request)
      : (window.IGKycStore ? window.IGKycStore.getByUser(d.uuid, phoneForKyc, d.accessToken) : Promise.resolve(null));

    kycCheck.then(function (rec) {
      var st = (rec && rec.status) || d.kyc_status || '';
      var mergedCard = FS ? FS.mergeProfile(p, rec || {}) : Object.assign({}, p, rec || {});
      if (st === 'approved') {
        var approvedCard = Object.assign({}, mergedCard, {
          reference_number: (rec && rec.reference_number) || d.reference_number || p.reference_number || '',
          kyc_status: 'approved'
        });
        try {
          var s2 = JSON.parse(sessionStorage.getItem('ig_session') || '{}');
          s2.profile = approvedCard;
          sessionStorage.setItem('ig_session', JSON.stringify(s2));
        } catch (e) {}
        if (FS) {
          FS.save(d.uuid, {
            role: d.role,
            phone: phoneForKyc,
            profileSubmitted: true,
            maxStep: 4,
            currentStep: 'card',
            profile: approvedCard
          }, phoneForKyc);
        }
        document.dispatchEvent(new CustomEvent('ig:show-onboarding-card', { detail: { card: approvedCard } }));
        return;
      }

      if (rec && (st === 'pending' || st === 'rejected')) {
        try {
          var s = JSON.parse(sessionStorage.getItem('ig_session') || '{}');
          s.profile = mergedCard;
          sessionStorage.setItem('ig_session', JSON.stringify(s));
        } catch (e) {}
        if (FS) {
          FS.save(d.uuid, {
            role: d.role,
            phone: phoneForKyc,
            profileSubmitted: true,
            maxStep: 3,
            currentStep: 'kyc',
            profile: mergedCard
          }, phoneForKyc);
        }
        document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: mergedCard } }));
        return;
      }

      if (d.profile_completed || (savedFlow && savedFlow.profileSubmitted)) {
        if (FS) {
          FS.save(d.uuid, {
            role: d.role,
            phone: phoneForKyc,
            profileSubmitted: true,
            maxStep: 3,
            profile: mergedCard
          }, phoneForKyc);
        }
        if (savedFlow && savedFlow.currentStep === 'business') {
          document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'business', fromPop: false } }));
        } else {
          document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: mergedCard } }));
        }
        return;
      }

      if (FS) {
        FS.save(d.uuid, {
          role: d.role,
          phone: phoneForKyc,
          currentStep: 'business',
          maxStep: 2,
          profile: mergedCard
        }, phoneForKyc);
      }
      document.dispatchEvent(new CustomEvent('ig:navigate-step', { detail: { step: 'business', fromPop: false } }));
    });
  }

  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      validate();
      if (submit.disabled) return;

      var phoneVal = phone.value;
      var passVal = pass ? pass.value : '';

      busy = true;
      submit.disabled = true;
      submit.textContent = 'Logging in...';
      say('');

      post('/login', {
        identifier: phoneVal,
        phone: phoneVal,
        password: passVal
      })
        .then(function (d) {
          routeUser(d);
        })
        .catch(function (err) {
          busy = false;
          submit.textContent = 'Login';
          say(err.message || 'Invalid mobile number or password', true);
          validate();
        });
    });
  }

  if (siForm) {
    siForm.addEventListener('submit', function (e) {
      e.preventDefault();
      validateSi();
      if (siSubmit.disabled) return;

      var phoneVal = siPhone.value;
      var passVal = siPass ? siPass.value : '';

      siBusy = true;
      siSubmit.disabled = true;
      siSubmit.textContent = 'Logging in...';
      saySi('');

      post('/login', {
        identifier: phoneVal,
        phone: phoneVal,
        password: passVal
      })
        .then(function (d) {
          if (d.role && d.role !== 'site_inspector') {
            throw new Error('This login is only for Site Inspectors (SI).');
          }
          saveSiSessionAndRedirect(d, phoneVal);
        })
        .catch(function (err) {
          siBusy = false;
          siSubmit.textContent = 'Login as SI';
          saySi(err.message || 'Invalid mobile number or password', true);
          validateSi();
        });
    });
  }

  validate();
  validateSi();
})();
