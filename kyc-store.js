(function () {
  'use strict';
  var API = (window.SITE && window.SITE.apiBase) || '';
  var STORAGE_KEY = 'ig_kyc_requests_v1';
  var CHANNEL_NAME = 'ig_kyc_sync_v1';
  var bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
  var remoteStatus = API ? 'online' : 'local';

  function readAllLocal() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function writeAllLocal(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list || []));
    } catch (e) {}
    notifyListeners();
  }

  function cacheAllLocal(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list || [])); } catch (e) {}
  }

  function notifyListeners() {
    if (bc) {
      try { bc.postMessage({ type: 'kyc_updated', at: Date.now() }); } catch (e) {}
    }
  }

  function upsertLocal(rec) {
    if (!rec) return null;
    var list = readAllLocal();
    var uid = rec.user_uuid || rec.uuid || '';
    var ph = String(rec.phone || '').replace(/\D/g, '');
    var idx = list.findIndex(function (x) {
      if (!x) return false;
      if (rec.id && x.id === rec.id) return true;
      if (uid && (x.user_uuid === uid || x.uuid === uid)) return true;
      if (ph && String(x.phone || '').replace(/\D/g, '') === ph) return true;
      return false;
    });
    if (idx >= 0) {
      var previous = JSON.stringify(list[idx]);
      list[idx] = Object.assign({}, list[idx], rec);
      rec = list[idx];
      if (JSON.stringify(rec) === previous) return rec;
    } else {
      list.push(rec);
    }
    writeAllLocal(list);
    return rec;
  }

  function apiFetch(path, options, token) {
    var headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(API + path, Object.assign({}, options || {}, { headers: headers })).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) {
          var err = new Error(d.message || d.error || ('Request failed (' + r.status + ')'));
          err.status = r.status;
          throw err;
        }
        remoteStatus = 'online';
        return d;
      });
    });
  }

  function compressImage(file, maxWidth, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('No file selected'));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Could not read file')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { resolve(reader.result); };
        img.onload = function () {
          var w = img.width || 800;
          var h = img.height || 600;
          var maxW = maxWidth || 960;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          try {
            resolve(canvas.toDataURL('image/jpeg', quality || 0.78));
          } catch (e) {
            resolve(reader.result);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function submitRequest(payload, accessToken) {
    var uid = payload.user_uuid || payload.uuid || ('usr_' + Date.now().toString(36));
    var localRec = Object.assign({}, payload, {
      id: payload.id || ('kyc_' + uid),
      user_uuid: uid,
      uuid: uid,
      status: 'pending',
      rejection_reason: '',
      requested_at: new Date().toISOString()
    });
    var isLocalTest = String(uid).indexOf('test_') === 0 || !accessToken || accessToken === 'test_token';
    if (isLocalTest || !API) {
      var savedLocal = upsertLocal(localRec);
      return Promise.resolve(savedLocal);
    }
    return apiFetch('/users/' + encodeURIComponent(uid) + '/kyc-request', {
      method: 'POST',
      body: JSON.stringify(payload)
    }, accessToken).then(function (d) {
      var row = d.data || d.verification || d.kyc || d;
      if (row && typeof row === 'object') {
        var merged = Object.assign({}, localRec, row);
        upsertLocal(merged);
        return merged;
      }
      return upsertLocal(localRec);
    }).catch(function (err) {
      if (err && (err.status === 404 || err.status === 0 || !err.status)) {
        remoteStatus = 'local';
        return upsertLocal(localRec);
      }
      throw err;
    });
  }

  function getByUser(userUuid, phone, accessToken) {
    var ph = String(phone || '').replace(/\D/g, '');
    function findLocal() {
      var list = readAllLocal();
      return list.find(function (x) {
        if (!x) return false;
        if (userUuid && (x.user_uuid === userUuid || x.uuid === userUuid)) return true;
        if (ph && String(x.phone || '').replace(/\D/g, '') === ph) return true;
        return false;
      }) || null;
    }

    var isLocalTest = !userUuid || String(userUuid).indexOf('test_') === 0 || !accessToken || accessToken === 'test_token';
    if (isLocalTest || !API) {
      return Promise.resolve(findLocal());
    }

    return apiFetch('/users/' + encodeURIComponent(userUuid) + '/kyc', { method: 'GET' }, accessToken)
      .then(function (d) {
        var row = d.data || d.verification || d.kyc || (d.id || d.status ? d : null);
        if (row && (row.id || row.status)) {
          return upsertLocal(row);
        }
        return findLocal();
      })
      .catch(function (err) {
        if (err && err.status === 404) return findLocal();
        return findLocal();
      });
  }

  function listAll(adminToken) {
    if (!API || !adminToken) {
      return Promise.resolve(readAllLocal());
    }
    return apiFetch('/admin/verifications', { method: 'GET' }, adminToken)
      .then(function (d) {
        var rows = Array.isArray(d) ? d : (d.data || d.verifications || []);
        if (Array.isArray(rows)) {
          cacheAllLocal(rows);
          return rows;
        }
        return readAllLocal();
      })
      .catch(function (err) {
        if (err && (err.status === 401 || err.status === 403)) throw err;
        remoteStatus = 'local';
        return readAllLocal();
      });
  }

  function decide(id, status, reason, adminToken, referenceNumber, orderAssign) {
    var patch = {
      status: status,
      rejection_reason: status === 'rejected' ? (reason || '') : '',
      reference_number: status === 'approved' ? (referenceNumber || '') : undefined,
      reviewed_at: new Date().toISOString()
    };
    if (!API || !adminToken || String(id).indexOf('kyc_test_') === 0) {
      var list = readAllLocal();
      var item = list.find(function (x) { return x && x.id === id; });
      if (status === 'approved' || status === 'rejected') {
        writeAllLocal(list.filter(function (x) { return x && x.id !== id; }));
        return Promise.resolve({ success: true, removed: true, id: id, data: item || patch });
      }
      if (item) {
        Object.assign(item, patch);
        writeAllLocal(list);
      }
      return Promise.resolve(item || patch);
    }
    return apiFetch('/admin/verifications/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify({
        status: status,
        rejection_reason: status === 'rejected' ? (reason || '') : '',
        reference_number: referenceNumber || '',
        order_assign: orderAssign === true
      })
    }, adminToken).then(function (d) {
      var row = d.data || d.verification || d;
      if (d.removed) {
        writeAllLocal(readAllLocal().filter(function (x) { return x && x.id !== id; }));
        return row;
      }
      if (row && typeof row === 'object' && row.id) {
        upsertLocal(row);
        return row;
      }
      var list = readAllLocal();
      var item = list.find(function (x) { return x && x.id === id; });
      if (item) {
        Object.assign(item, patch);
        writeAllLocal(list);
      }
      return item || patch;
    });
  }

  function removeRejected(id, adminToken) {
    function removeLocal() {
      var remaining = readAllLocal().filter(function (item) { return item && item.id !== id; });
      writeAllLocal(remaining);
    }
    if (!API || !adminToken || String(id).indexOf('kyc_test_') === 0) {
      removeLocal();
      return Promise.resolve({ success: true, id: id });
    }
    return apiFetch('/admin/verifications/' + encodeURIComponent(id), { method: 'DELETE' }, adminToken)
      .then(function (data) {
        removeLocal();
        return data;
      });
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    function onStorage(ev) {
      if (ev && ev.key && ev.key !== STORAGE_KEY) return;
      fn();
    }
    function onBc() { fn(); }
    window.addEventListener('storage', onStorage);
    if (bc) bc.addEventListener('message', onBc);
    return function () {
      window.removeEventListener('storage', onStorage);
      if (bc) bc.removeEventListener('message', onBc);
    };
  }

  window.IGKycStore = {
    compressImage: compressImage,
    submitRequest: submitRequest,
    getByUser: getByUser,
    listAll: listAll,
    decide: decide,
    removeRejected: removeRejected,
    subscribe: subscribe,
    getRemoteStatus: function () { return remoteStatus; }
  };
})();
