(function () {
  'use strict';
  var FLOW_PREFIX = 'ig_flow_v2_';
  var PHONE_INDEX_KEY = 'ig_flow_phone_v2';
  var SIGNUP_DRAFT_KEY = 'ig_signup_draft_v1';

  var STEP_RANK = {
    role: 0,
    login: 0,
    'si-login': 0,
    signup: 1,
    business: 2,
    processing: 3,
    kyc: 3,
    card: 4
  };

  function cleanPhone(p) {
    return String(p || '').replace(/\D/g, '').slice(-10);
  }

  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function readPhoneIndex() {
    try {
      return safeParse(localStorage.getItem(PHONE_INDEX_KEY), {}) || {};
    } catch (e) {
      return {};
    }
  }

  function resolveUuid(uuid, phone) {
    if (uuid) return String(uuid);
    var ph = cleanPhone(phone);
    if (!ph) return '';
    var map = readPhoneIndex();
    return map[ph] || '';
  }

  function stripHeavyDataUrls(docs) {
    var out = {};
    ['front', 'back', 'selfie'].forEach(function (k) {
      var v = docs && docs[k] ? String(docs[k]) : '';
      out[k] = v.indexOf('data:') === 0 ? '' : v;
    });
    return out;
  }

  function load(uuid, phone) {
    var uid = resolveUuid(uuid, phone);
    if (!uid) return null;
    try {
      var rec = safeParse(localStorage.getItem(FLOW_PREFIX + uid), null);
      if (rec && typeof rec === 'object') return rec;
    } catch (e) {}
    return null;
  }

  function save(uuid, patch, phone) {
    var uid = resolveUuid(uuid, phone);
    if (!uid || !patch) return null;
    var cur = load(uid, phone) || {
      uuid: uid,
      phone: cleanPhone(phone),
      role: '',
      currentStep: 'business',
      maxStep: 2,
      profileSubmitted: false,
      profile: {},
      kycDocs: { front: '', back: '', selfie: '' },
      kycPaths: { front: '', back: '', selfie: '' },
      updatedAt: Date.now()
    };

    var next = Object.assign({}, cur, patch, {
      uuid: uid,
      phone: cleanPhone(patch.phone || cur.phone || phone),
      updatedAt: Date.now()
    });
    if (patch.profile) {
      next.profile = Object.assign({}, cur.profile || {}, patch.profile);
    }
    if (patch.kycDocs) {
      next.kycDocs = Object.assign({}, cur.kycDocs || {}, patch.kycDocs);
    }
    if (patch.kycPaths) {
      next.kycPaths = Object.assign({}, cur.kycPaths || {}, patch.kycPaths);
    }
    var curMax = typeof cur.maxStep === 'number' ? cur.maxStep : 2;
    var patchMax = typeof patch.maxStep === 'number' ? patch.maxStep : curMax;
    next.maxStep = Math.max(curMax, patchMax);

    try {
      localStorage.setItem(FLOW_PREFIX + uid, JSON.stringify(next));
    } catch (e) {
      // Quota fallback: strip inline base64 previews while preserving server URLs and all text profile fields
      try {
        var slim = Object.assign({}, next, { kycDocs: stripHeavyDataUrls(next.kycDocs) });
        localStorage.setItem(FLOW_PREFIX + uid, JSON.stringify(slim));
      } catch (e2) {}
    }

    if (next.phone) {
      try {
        var map = readPhoneIndex();
        map[next.phone] = uid;
        localStorage.setItem(PHONE_INDEX_KEY, JSON.stringify(map));
      } catch (e3) {}
    }
    return next;
  }

  function mergeProfile(savedProfile, serverProfile) {
    var out = Object.assign({}, savedProfile || {});
    if (!serverProfile || typeof serverProfile !== 'object') return out;
    Object.keys(serverProfile).forEach(function (k) {
      var v = serverProfile[k];
      if (v === undefined || v === null || v === '') return;
      out[k] = v;
    });
    return out;
  }

  function loadSignupDraft() {
    try {
      return safeParse(sessionStorage.getItem(SIGNUP_DRAFT_KEY), null);
    } catch (e) {
      return null;
    }
  }

  function saveSignupDraft(draft) {
    try {
      if (!draft) return;
      var safeDraft = {
        role: draft.role || '',
        phone: cleanPhone(draft.phone || ''),
        username: String(draft.username || ''),
        agree: !!draft.agree
      };
      sessionStorage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(safeDraft));
    } catch (e) {}
  }

  function clearSignupDraft() {
    try { sessionStorage.removeItem(SIGNUP_DRAFT_KEY); } catch (e) {}
  }

  function clearSessionOnly() {
    try { sessionStorage.removeItem('ig_session'); } catch (e) {}
    try { sessionStorage.removeItem('ig_si_session'); } catch (e) {}
  }

  function pushRoute(step, replace) {
    if (!step) return;
    var hash = step === 'role' ? '' : '#' + step;
    var targetUrl = location.pathname + location.search + hash;
    var st = { igStep: step };
    try {
      if (replace) {
        history.replaceState(st, '', targetUrl);
      } else if (!history.state || history.state.igStep !== step || location.hash !== hash) {
        history.pushState(st, '', targetUrl);
      }
    } catch (e) {}
  }

  function getStepFromHash(hash) {
    var h = String(hash || location.hash || '').replace(/^#/, '');
    if (!h) return 'role';
    if (h === 'onboarding-pay') return 'resume';
    if (Object.prototype.hasOwnProperty.call(STEP_RANK, h)) return h;
    return 'role';
  }

  window.IGFlowState = {
    STEP_RANK: STEP_RANK,
    load: load,
    save: save,
    mergeProfile: mergeProfile,
    loadSignupDraft: loadSignupDraft,
    saveSignupDraft: saveSignupDraft,
    clearSignupDraft: clearSignupDraft,
    clearSessionOnly: clearSessionOnly,
    pushRoute: pushRoute,
    getStepFromHash: getStepFromHash
  };
})();
