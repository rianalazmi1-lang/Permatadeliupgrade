export async function apiFetch(url, options = {}) {
  const badge = document.getElementById('connection-badge');
  try {
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    const data = await res.json().catch(() => ({}));
    if (badge) {
      badge.textContent = 'Terhubung';
      badge.className = 'status-pill status-ok';
    }

    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `Permintaan gagal (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (!err.status && badge) {
      badge.textContent = 'Gangguan Koneksi';
      badge.className = 'status-pill status-err';
    }
    throw err;
  }
}

export function showGlobalAlert(message, type = 'error') {
  const el = document.getElementById('global-alert');
  if (!el) return;
  el.textContent = message;
  el.className = `alert alert-${type}`;
  el.classList.remove('hidden');
  setTimeout(() => {
    el.classList.add('hidden');
  }, 6000);
}
