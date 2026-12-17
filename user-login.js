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

  function hideOtherSteps() {
    if ($('step-role')) $('step-role').hidden = true;
    if ($('step-signup')) $('step-signup').hidden = true;
    if ($('step-kyc-guide')) $('step-kyc-guide').hidden = true;
    if ($('step-business')) $('step-business').hidden = true;
    if ($('step-kyc')) $('step-kyc').hidden = true;
    if ($('step-card')) $('step-card').hidden = true;
  }

  function show(on) {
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
      if (location.hash !== '#login') history.replaceState(null, '', '#login');
    } else if (location.hash === '#login') {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  function showSi(on) {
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
      if (location.hash !== '#si-login') history.replaceState(null, '', '#si-login');
    } else if (location.hash === '#si-login') {
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  if (topTrigger) {
    topTrigger.addEventListener('click', function (e) {
      e.preventDefault();
      show(true);
    });
  }
  if (backBtn) {
    backBtn.addEventListener('click', function () {
      show(false);
      if ($('step-role')) $('step-role').hidden = false;
    });
  }
  if (signupBtn) {
    signupBtn.addEventListener('click', function () {
      show(false);
      if ($('step-role')) {
        $('step-role').hidden = false;
        $('step-role').scrollIntoView({ behavior: 'smooth' });
      }
    });
  }

  if (siTopTrigger) {
    siTopTrigger.addEventListener('click', function (e) {
      e.preventDefault();
      showSi(true);
    });
  }
  if (siBackBtn) {
    siBackBtn.addEventListener('click', function () {
      showSi(false);
      if ($('step-role')) $('step-role').hidden = false;
    });
  }

  function applyHashRoute() {
    if (location.hash === '#si-login' && siForm) {
      showSi(true);
    } else if (location.hash === '#login' && form) {
      show(true);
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
    var isPaid = d.payment_active !== undefined ? !!d.payment_active : d.payment_status === 'paid';
    sessionStorage.setItem('ig_session', JSON.stringify({
      uuid: d.uuid,
      role: d.role,
      username: d.username,
      phone: (d.profile && d.profile.phone) || (phone ? phone.value : '') || '',
      payment_status: isPaid ? 'paid' : (d.payment_status || 'unpaid'),
      payment_active: isPaid,
      next_due_at: d.next_due_at || (d.profile && d.profile.next_due_at) || null,
      is_online: isPaid && !!d.is_online,
      profile: d.profile || null,
      accessToken: d.accessToken,
      refreshToken: d.refreshToken
    }));
    if (isPaid && d.profile_completed) {
      location.href = 'dashboard.html';
      return;
    }
    show(false);
    if ($('step-role')) $('step-role').hidden = true;
    var p = d.profile || {};
    if (d.role === 'partner' && p.verified === false) {
      var until = p.restricted_until ? new Date(p.restricted_until).getTime() : 0;
      if (until > Date.now()) {
        document.dispatchEvent(new CustomEvent('ig:show-restricted', { detail: { until: until } }));
        return;
      }
      if (d.profile_completed && $('step-business')) {
        $('step-business').hidden = false;
        document.dispatchEvent(new CustomEvent('ig:account', { detail: { role: d.role } }));
        $('step-business').scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }

    var phoneForKyc = (d.profile && d.profile.phone) || (phone ? phone.value : '') || '';
    var kycCheck = d.kyc_request
      ? Promise.resolve(d.kyc_request)
      : (window.IGKycStore ? window.IGKycStore.getByUser(d.uuid, phoneForKyc, d.accessToken) : Promise.resolve(null));

    kycCheck.then(function (rec) {
      var st = (rec && rec.status) || d.kyc_status || '';
      if (rec && (st === 'pending' || st === 'rejected')) {
        var cardData = Object.assign({}, rec, p);
        try {
          var s = JSON.parse(sessionStorage.getItem('ig_session') || '{}');
          s.profile = cardData;
          sessionStorage.setItem('ig_session', JSON.stringify(s));
        } catch (e) {}
        document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: cardData } }));
        return;
      }
      if (st === 'approved') {
        var approvedCard = Object.assign({}, rec || {}, p, {
          reference_number: (rec && rec.reference_number) || d.reference_number || p.reference_number || ''
        });
        try {
          var s2 = JSON.parse(sessionStorage.getItem('ig_session') || '{}');
          s2.profile = approvedCard;
          sessionStorage.setItem('ig_session', JSON.stringify(s2));
        } catch (e) {}
        if (rec) {
          document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: approvedCard } }));
        } else {
          document.dispatchEvent(new CustomEvent('ig:show-onboarding-card', { detail: { card: approvedCard } }));
        }
        return;
      }
      if (!d.profile_completed) {
        if ($('step-business')) {
          $('step-business').hidden = false;
          document.dispatchEvent(new CustomEvent('ig:account', { detail: { role: d.role } }));
          $('step-business').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else {
        document.dispatchEvent(new CustomEvent('ig:show-kyc', { detail: { card: d.profile } }));
      }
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
