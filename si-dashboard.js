(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  var session = null;
  try {
    session = JSON.parse(sessionStorage.getItem('ig_si_session') || sessionStorage.getItem('ig_session') || 'null');
  } catch (e) {
    session = null;
  }

  if (!session || !session.accessToken || (session.role && session.role !== 'site_inspector')) {
    location.replace('partner-program.html#si-login');
    return;
  }

  var phoneEl = $('si-info-phone');
  var userEl = $('si-info-user');
  if (phoneEl) phoneEl.textContent = session.phone ? '+91 ' + session.phone : '-';
  if (userEl) userEl.textContent = session.username ? '@' + session.username : '-';

  var logoutBtn = $('si-logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
      try {
        sessionStorage.removeItem('ig_si_session');
        sessionStorage.removeItem('ig_session');
      } catch (e) {}
      location.replace('partner-program.html#si-login');
    });
  }
})();
