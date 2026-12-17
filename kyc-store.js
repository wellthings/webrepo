(function () {
  'use strict';
  var API = (window.SITE && window.SITE.apiBase) || '';
  var DB_NAME = 'interagood_kyc_db';
  var STORE_NAME = 'verifications';
  var LS_KEY = 'ig_kyc_verifications_v1';
  var SEQ_KEY = 'ig_kyc_seq_v1';
  var BC_NAME = 'ig_kyc_sync_channel';
  var DEFAULT_MEET_URL = 'https://meet.google.com/uzz-dngy-zbp';
  var lastRemoteStatus = 'unknown'; // 'unknown' | 'ok' | 'missing_backend' | 'error'

  var dbPromise = null;
  var channel = null;
  try {
    if (typeof BroadcastChannel === 'function') {
      channel = new BroadcastChannel(BC_NAME);
    }
  } catch (e) {
    channel = null;
  }

  function broadcast(type, payload) {
    if (channel) {
      try { channel.postMessage({ type: type || 'kyc_updated', payload: payload || null, ts: Date.now() }); } catch (e) {}
    }
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    dbPromise = new Promise(function (resolve) {
      try {
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = function (ev) { resolve(ev.target.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function readLsList() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeLsList(list) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(list || []));
    } catch (e) {
      // If storage quota is tight, strip heavy data URLs from localStorage backup (IndexedDB still holds full images)
      try {
        var compact = (list || []).map(function (item) {
          var copy = Object.assign({}, item);
          if (copy.aadhaar_front_url && copy.aadhaar_front_url.indexOf('data:') === 0) copy.aadhaar_front_url = '';
          if (copy.aadhaar_back_url && copy.aadhaar_back_url.indexOf('data:') === 0) copy.aadhaar_back_url = '';
          if (copy.selfie_url && copy.selfie_url.indexOf('data:') === 0) copy.selfie_url = '';
          return copy;
        });
        localStorage.setItem(LS_KEY, JSON.stringify(compact));
      } catch (err) {}
    }
  }

  function nextQueueNo() {
    var n = 1;
    try {
      var cur = parseInt(localStorage.getItem(SEQ_KEY) || '0', 10) || 0;
      var existing = readLsList();
      existing.forEach(function (r) {
        if (r && r.queue_no && Number(r.queue_no) > cur) cur = Number(r.queue_no);
      });
      n = cur + 1;
      localStorage.setItem(SEQ_KEY, String(n));
    } catch (e) {}
    return n;
  }

  function idbGetAll() {
    return openDb().then(function (db) {
      if (!db) return readLsList();
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var store = tx.objectStore(STORE_NAME);
          var req = store.getAll();
          req.onsuccess = function () {
            var rows = Array.isArray(req.result) ? req.result : [];
            if (!rows.length) {
              rows = readLsList();
            }
            resolve(rows);
          };
          req.onerror = function () { resolve(readLsList()); };
        } catch (e) {
          resolve(readLsList());
        }
      });
    });
  }

  function idbPut(record) {
    var ls = readLsList();
    var idx = -1;
    for (var i = 0; i < ls.length; i++) {
      if (ls[i] && ls[i].id === record.id) { idx = i; break; }
    }
    if (idx >= 0) ls[idx] = record;
    else ls.push(record);
    writeLsList(ls);

    return openDb().then(function (db) {
      if (!db) return record;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          store.put(record);
          tx.oncomplete = function () { resolve(record); };
          tx.onerror = function () { resolve(record); };
        } catch (e) {
          resolve(record);
        }
      });
    });
  }

  function idbGetById(id) {
    if (!id) return Promise.resolve(null);
    return openDb().then(function (db) {
      if (!db) {
        return readLsList().find(function (x) { return x && x.id === id; }) || null;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var req = tx.objectStore(STORE_NAME).get(id);
          req.onsuccess = function () {
            if (req.result) resolve(req.result);
            else resolve(readLsList().find(function (x) { return x && x.id === id; }) || null);
          };
          req.onerror = function () {
            resolve(readLsList().find(function (x) { return x && x.id === id; }) || null);
          };
        } catch (e) {
          resolve(readLsList().find(function (x) { return x && x.id === id; }) || null);
        }
      });
    });
  }

  function sortQueue(list) {
    var statusRank = { pending: 0, approved: 1, rejected: 2 };
    return (list || []).slice().sort(function (a, b) {
      var ra = statusRank[a.status || 'pending'];
      var rb = statusRank[b.status || 'pending'];
      if (ra == null) ra = 9;
      if (rb == null) rb = 9;
      if (ra !== rb) return ra - rb;
      if ((a.status || 'pending') === 'pending') {
        // Proper FIFO order for pending verification queue
        var ta = new Date(a.requested_at || a.created_at || 0).getTime();
        var tb = new Date(b.requested_at || b.created_at || 0).getTime();
        if (ta !== tb) return ta - tb;
        return (a.queue_no || 0) - (b.queue_no || 0);
      }
      // Reviewed records newest first
      var ua = new Date(a.reviewed_at || a.updated_at || a.requested_at || 0).getTime();
      var ub = new Date(b.reviewed_at || b.updated_at || b.requested_at || 0).getTime();
      return ub - ua;
    });
  }

  function requestJson(url, opts, throwOnError) {
    if (!API) return Promise.resolve(null);
    return fetch(API + url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 404) {
          lastRemoteStatus = 'missing_backend';
          if (throwOnError) throw new Error((d && d.message) || 'Backend KYC endpoint unavailable.');
          return null;
        }
        if (!r.ok) {
          lastRemoteStatus = 'error';
          if (throwOnError) throw new Error((d && (d.message || d.error)) || ('Request failed (' + r.status + ')'));
          return null;
        }
        lastRemoteStatus = 'ok';
        return d;
      });
    }).catch(function (err) {
      lastRemoteStatus = 'error';
      if (throwOnError) throw err;
      return null;
    });
  }

  function compressImage(source, maxDim, quality) {
    maxDim = maxDim || 960;
    quality = quality || 0.74;
    return new Promise(function (resolve, reject) {
      function fromImage(img) {
        var w = img.naturalWidth || img.width || 800;
        var h = img.naturalHeight || img.height || 600;
        var scale = Math.min(1, maxDim / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve(canvas.toDataURL('image/jpeg', quality));
      }

      if (source instanceof HTMLCanvasElement) {
        resolve(source.toDataURL('image/jpeg', quality));
        return;
      }

      if (source && typeof source === 'object' && source.type) {
        var reader = new FileReader();
        reader.onload = function () {
          var img = new Image();
          img.onload = function () { fromImage(img); };
          img.onerror = function () { reject(new Error('Could not read image.')); };
          img.src = reader.result;
        };
        reader.onerror = function () { reject(new Error('Could not read image file.')); };
        reader.readAsDataURL(source);
        return;
      }

      reject(new Error('Unsupported image input.'));
    });
  }

  function buildRecordKey(uuid, phone) {
    if (uuid) return 'kyc_' + String(uuid);
    if (phone) return 'kyc_phone_' + String(phone).replace(/\D/g, '');
    return 'kyc_' + Date.now();
  }

  function submitRequest(payload, accessToken) {
    var uuid = payload.user_uuid || payload.uuid || '';
    var id = payload.id || buildRecordKey(uuid, payload.phone);
    var now = new Date().toISOString();
    return idbGetById(id).then(function (existing) {
      var record = Object.assign({}, existing || {}, payload, {
        id: id,
        queue_no: (existing && existing.queue_no) || nextQueueNo(),
        status: 'pending',
        rejection_reason: '',
        meet_url: '',
        meet_code: '',
        requested_at: now,
        updated_at: now,
        reviewed_at: null
      });
      if (uuid && accessToken && String(uuid).indexOf('test_') !== 0) {
        return requestJson('/users/' + encodeURIComponent(uuid) + '/kyc-request', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + accessToken
          },
          body: JSON.stringify(record)
        }, true).then(function (res) {
          var remoteRec = (res && (res.data || res.kyc)) || record;
          return idbPut(Object.assign({}, record, remoteRec, { id: remoteRec.id || id })).then(function (saved) {
            broadcast('kyc_submitted', { id: saved.id, status: saved.status });
            return saved;
          });
        });
      }
      return idbPut(record).then(function (saved) {
        broadcast('kyc_submitted', { id: saved.id, status: saved.status });
        return saved;
      });
    });
  }

  function getByUser(uuid, phone, accessToken) {
    var id = buildRecordKey(uuid, phone);
    var cleanPhone = String(phone || '').replace(/\D/g, '');
    var remotePromise = (uuid && accessToken && String(uuid).indexOf('test_') !== 0)
      ? requestJson('/users/' + encodeURIComponent(uuid) + '/kyc', {
          headers: { Authorization: 'Bearer ' + accessToken }
        }, false)
      : Promise.resolve(null);

    return Promise.all([idbGetAll(), remotePromise]).then(function (res) {
      var rows = res[0] || [];
      var remote = res[1] && (res[1].data || res[1].kyc || (res[1].id ? res[1] : null));
      var local = rows.find(function (r) {
        if (!r) return false;
        if (uuid && (r.user_uuid === uuid || r.uuid === uuid || r.id === id)) return true;
        if (cleanPhone && String(r.phone || '').replace(/\D/g, '') === cleanPhone) return true;
        return false;
      }) || null;
      if (remote && (!local || new Date(remote.updated_at || 0) >= new Date(local.updated_at || 0))) {
        var merged = Object.assign({}, local || {}, remote, { id: (local && local.id) || remote.id || id });
        idbPut(merged);
        return merged;
      }
      return local;
    });
  }

  function listAll(adminToken) {
    var remotePromise = adminToken
      ? requestJson('/admin/verifications', {
          headers: { Authorization: 'Bearer ' + adminToken }
        }, false)
      : Promise.resolve(null);

    return Promise.all([idbGetAll(), remotePromise]).then(function (res) {
      var localRows = res[0] || [];
      var remoteRows = (res[1] && Array.isArray(res[1].data)) ? res[1].data : [];
      if (adminToken && lastRemoteStatus === 'ok') {
        // Server is the authoritative source of truth across devices
        var localOnly = localRows.filter(function (r) { return r && String(r.user_uuid || r.id || '').indexOf('test_') === 0; });
        var seen = {};
        var combined = [];
        remoteRows.forEach(function (r) {
          if (!r) return;
          var key = r.id || buildRecordKey(r.user_uuid || r.uuid, r.phone);
          seen[key] = 1;
          var norm = Object.assign({}, r, { id: key });
          combined.push(norm);
        });
        localOnly.forEach(function (r) {
          if (r && r.id && !seen[r.id]) combined.push(r);
        });
        return sortQueue(combined);
      }
      var map = {};
      localRows.forEach(function (r) {
        if (r && r.id) map[r.id] = r;
      });
      remoteRows.forEach(function (r) {
        if (!r) return;
        var key = r.id || buildRecordKey(r.user_uuid || r.uuid, r.phone);
        var prev = map[key];
        if (!prev || new Date(r.updated_at || 0) >= new Date(prev.updated_at || 0)) {
          map[key] = Object.assign({}, prev || {}, r, { id: key });
        }
      });
      return sortQueue(Object.keys(map).map(function (k) { return map[k]; }));
    });
  }

  function attachMeetLink(id, meetInfo, adminToken) {
    return idbGetById(id).then(function (existing) {
      if (adminToken) {
        return requestJson('/admin/verifications/' + encodeURIComponent(id) + '/meet', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + adminToken
          },
          body: JSON.stringify({
            meet_url: meetInfo.meet_url || DEFAULT_MEET_URL,
            meet_code: meetInfo.meet_code || 'uzz-dngy-zbp'
          })
        }, true).then(function (res) {
          var saved = (res && res.data) || Object.assign({}, existing || { id: id }, {
            meet_url: meetInfo.meet_url || DEFAULT_MEET_URL,
            meet_code: meetInfo.meet_code || 'uzz-dngy-zbp',
            updated_at: new Date().toISOString()
          });
          return idbPut(saved).then(function (s) {
            broadcast('kyc_meet_created', { id: s.id, meet_url: s.meet_url });
            return s;
          });
        });
      }
      if (!existing) throw new Error('Verification record not found.');
      var now = new Date().toISOString();
      var updated = Object.assign({}, existing, {
        meet_url: meetInfo.meet_url || DEFAULT_MEET_URL,
        meet_code: meetInfo.meet_code || 'uzz-dngy-zbp',
        meet_created_by: meetInfo.created_by || 'Admin',
        meet_created_at: now,
        updated_at: now
      });
      return idbPut(updated).then(function (saved) {
        broadcast('kyc_meet_created', { id: saved.id, meet_url: saved.meet_url });
        return saved;
      });
    });
  }

  function decide(id, decision, reason, adminToken, referenceNumber) {
    var cleanDecision = decision === 'approved' ? 'approved' : (decision === 'pending' ? 'pending' : 'rejected');
    var rejText = cleanDecision === 'rejected' ? (reason || 'Verification documents or video KYC did not meet requirements.') : '';
    var refNo = cleanDecision === 'approved' ? String(referenceNumber || '').trim() : '';

    return idbGetById(id).then(function (existing) {
      if (adminToken) {
        return requestJson('/admin/verifications/' + encodeURIComponent(id), {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + adminToken
          },
          body: JSON.stringify({
            status: cleanDecision,
            reference_number: refNo,
            rejection_reason: rejText
          })
        }, true).then(function (res) {
          var saved = (res && res.data) || Object.assign({}, existing || { id: id }, {
            status: cleanDecision,
            reference_number: refNo,
            rejection_reason: rejText,
            reviewed_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
          return idbPut(saved).then(function (s) {
            broadcast('kyc_decision', { id: s.id, status: s.status });
            return s;
          });
        });
      }
      if (!existing) throw new Error('Verification record not found.');
      var now = new Date().toISOString();
      var updated = Object.assign({}, existing, {
        status: cleanDecision,
        reference_number: refNo,
        rejection_reason: rejText,
        reviewed_at: now,
        updated_at: now
      });
      return idbPut(updated).then(function (saved) {
        broadcast('kyc_decision', { id: saved.id, status: saved.status });
        return saved;
      });
    });
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    function onStorage(e) {
      if (e.key === LS_KEY) fn({ type: 'storage' });
    }
    function onMsg(ev) {
      fn((ev && ev.data) || { type: 'broadcast' });
    }
    window.addEventListener('storage', onStorage);
    if (channel) channel.addEventListener('message', onMsg);
    return function () {
      window.removeEventListener('storage', onStorage);
      if (channel) channel.removeEventListener('message', onMsg);
    };
  }

  window.IGKycStore = {
    DEFAULT_MEET_URL: DEFAULT_MEET_URL,
    compressImage: compressImage,
    submitRequest: submitRequest,
    getByUser: getByUser,
    listAll: listAll,
    attachMeetLink: attachMeetLink,
    decide: decide,
    subscribe: subscribe,
    getRemoteStatus: function () { return lastRemoteStatus; }
  };
})();
