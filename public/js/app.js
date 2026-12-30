import { apiFetch, showGlobalAlert } from './api.js';
import { checkSession, loginWithCredentials, logoutSession, initGoogleSignIn } from './auth.js';
import {
  exportToExcel,
  exportToPdf,
  downloadWilayahTemplateExcel,
  parseExcelFile,
} from './export.js';
import { MODULE_CONFIG } from './forms.js';

const MENUS = [
  { id: 'dashboard', label: '1. Dashboard', section: 'Utama' },
  { id: 'Data_Keluarga', label: '2. Data Keluarga', section: 'Pendataan Dasar' },
  { id: 'Data_Anggota', label: '3. Data Anggota Keluarga', section: 'Pendataan Dasar' },
  { id: 'Data_Ibu_Hamil', label: '4. Data Ibu Hamil', section: 'Siklus Hidup' },
  { id: 'Data_Ibu_Bersalin_Nifas', label: '5. Ibu Bersalin & Nifas', section: 'Siklus Hidup' },
  { id: 'Data_Bayi_Balita', label: '6. Data Bayi & Balita', section: 'Siklus Hidup' },
  { id: 'Data_Remaja', label: '7. Data Remaja', section: 'Siklus Hidup' },
  { id: 'Data_Produktif', label: '8. Data Usia Produktif', section: 'Siklus Hidup' },
  { id: 'Data_Lansia', label: '9. Data Lansia', section: 'Siklus Hidup' },
  { id: 'Data_TBC', label: '10. Data TBC', section: 'Pengendalian Penyakit' },
  { id: 'Data_Kunjungan', label: '11. Kunjungan & Pemantauan', section: 'Layanan & Tindak Lanjut' },
  { id: 'Data_Tindak_Lanjut', label: '12. Tindak Lanjut', section: 'Layanan & Tindak Lanjut' },
  { id: 'rekapitulasi', label: '13. Rekapitulasi', section: 'Laporan' },
  { id: 'wilayah', label: '14. Master Wilayah', section: 'Administrasi', roles: ['ADMIN_DINKES', 'ADMIN_PUSKESMAS'] },
  { id: 'pengguna', label: '15. Manajemen Pengguna', section: 'Administrasi', roles: ['ADMIN_DINKES'] },
  { id: 'pengaturan', label: '16. Pengaturan', section: 'Sistem' },
];

const state = {
  user: null,
  activeMenu: 'dashboard',
  wilayahList: [],
  keluargaCache: [],
  anggotaCache: [],
  currentRows: [],
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCellValue(key, val) {
  const str = String(val ?? '-');
  if (/tanggal|tgl/i.test(key) && /^\d{4}-\d{2}-\d{2}/.test(str)) {
    const [y, m, d] = str.slice(0, 10).split('-');
    return `${d}-${m}-${y}`;
  }
  return str;
}

function uniqueSorted(arr) {
  return [...new Set(arr.map((v) => String(v || '').trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'id')
  );
}

function openModal(title, htmlContent) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = htmlContent;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

function toggleMobileSidebar(open) {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  if (open) {
    sidebar.classList.add('open');
    overlay.classList.remove('hidden');
  } else {
    sidebar.classList.remove('open');
    overlay.classList.add('hidden');
  }
}

async function loadWilayahCache() {
  try {
    const res = await apiFetch('/api/wilayah');
    state.wilayahList = res.data || [];
  } catch {
    state.wilayahList = [];
  }
}

function populateCascadeSelects(kecEl, pkmEl, desaEl, posEl, initial = {}) {
  const all = state.wilayahList;

  const fillSelect = (el, items, selected, allLabel = '-- Pilih --') => {
    if (!el) return;
    const opts = [`<option value="">${allLabel}</option>`].concat(
      items.map((v) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(v)}</option>`)
    );
    el.innerHTML = opts.join('');
    if (selected && !items.includes(selected)) {
      const opt = document.createElement('option');
      opt.value = selected;
      opt.textContent = selected;
      opt.selected = true;
      el.appendChild(opt);
    }
  };

  const refreshPkm = (selPkm, selDesa, selPos) => {
    const kec = kecEl?.value || '';
    const filtered = kec ? all.filter((w) => w.Kecamatan === kec) : all;
    const pkms = uniqueSorted(filtered.map((w) => w.Puskesmas));
    fillSelect(pkmEl, pkms, selPkm ?? pkmEl?.value ?? '');
    refreshDesa(selDesa, selPos);
  };

  const refreshDesa = (selDesa, selPos) => {
    const kec = kecEl?.value || '';
    const pkm = pkmEl?.value || '';
    const filtered = all.filter(
      (w) => (!kec || w.Kecamatan === kec) && (!pkm || w.Puskesmas === pkm)
    );
    const desas = uniqueSorted(filtered.map((w) => w.Desa_Kelurahan));
    fillSelect(desaEl, desas, selDesa ?? desaEl?.value ?? '');
    refreshPos(selPos);
  };

  const refreshPos = (selPos) => {
    const kec = kecEl?.value || '';
    const pkm = pkmEl?.value || '';
    const desa = desaEl?.value || '';
    const filtered = all.filter(
      (w) =>
        (!kec || w.Kecamatan === kec) &&
        (!pkm || w.Puskesmas === pkm) &&
        (!desa || w.Desa_Kelurahan === desa)
    );
    const posList = uniqueSorted(filtered.map((w) => w.Posyandu));
    fillSelect(posEl, posList, selPos ?? posEl?.value ?? '', '-- Opsional / Pilih --');
  };

  const kecs = uniqueSorted(all.map((w) => w.Kecamatan));
  fillSelect(kecEl, kecs, initial.Kecamatan || '');
  refreshPkm(initial.Puskesmas || '', initial.Desa_Kelurahan || '', initial.Posyandu || '');

  if (kecEl) kecEl.onchange = () => refreshPkm('', '', '');
  if (pkmEl) pkmEl.onchange = () => refreshDesa('', '');
  if (desaEl) desaEl.onchange = () => refreshPos('');
}

function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  let currentSection = '';
  const parts = [];

  for (const m of MENUS) {
    if (m.roles && !m.roles.includes(state.user.role)) continue;
    if (m.section !== currentSection) {
      currentSection = m.section;
      parts.push(`<div class="nav-section">${esc(currentSection)}</div>`);
    }
    const activeClass = state.activeMenu === m.id ? 'active' : '';
    parts.push(
      `<button class="nav-item ${activeClass}" data-menu="${esc(m.id)}">${esc(m.label)}</button>`
    );
  }

  nav.innerHTML = parts.join('');
  nav.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeMenu = btn.dataset.menu;
      toggleMobileSidebar(false);
      renderSidebar();
      renderActivePage();
    });
  });
}

function renderUserProfile() {
  const u = state.user;
  document.getElementById('user-avatar').textContent = (u.nama || 'U').charAt(0).toUpperCase();
  document.getElementById('user-name').textContent = u.nama;
  document.getElementById('user-role').textContent = u.role.replace(/_/g, ' ');
  document.getElementById('user-scope').textContent =
    u.role === 'ADMIN_DINKES'
      ? 'Kabupaten Deli Serdang'
      : [u.puskesmas, u.desa, u.posyandu].filter((x) => x && x !== 'SEMUA').join(' • ');
}

function renderActivePage() {
  const id = state.activeMenu;
  if (id === 'dashboard') return renderDashboard();
  if (id === 'rekapitulasi') return renderRekapitulasi();
  if (id === 'wilayah') return renderMasterWilayah();
  if (id === 'pengguna') return renderManajemenPengguna();
  if (id === 'pengaturan') return renderPengaturan();
  if (MODULE_CONFIG[id]) return renderCrudModule(id);
}

/* ==================== 1. DASHBOARD ==================== */
async function renderDashboard() {
  document.getElementById('page-title').textContent = 'Dashboard PERMATA DELI';
  document.getElementById('page-subtitle').textContent =
    'Pemantauan data keluarga dan siklus hidup secara real-time dari Google Sheets';

  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="filter-group">
          <label>Kecamatan</label>
          <select id="dash-kec"></select>
        </div>
        <div class="filter-group">
          <label>Puskesmas</label>
          <select id="dash-pkm"></select>
        </div>
        <div class="filter-group">
          <label>Desa / Kelurahan</label>
          <select id="dash-desa"></select>
        </div>
        <div class="filter-group">
          <label>Posyandu</label>
          <select id="dash-pos"></select>
        </div>
        <div class="filter-group">
          <label>Dari Tanggal</label>
          <input type="date" id="dash-start" />
        </div>
        <div class="filter-group">
          <label>Sampai Tanggal</label>
          <input type="date" id="dash-end" />
        </div>
        <div>
          <button id="dash-apply" class="btn">Terapkan Filter</button>
        </div>
      </div>
    </div>

    <div id="dash-stats" class="stats-grid">
      <div class="stat-card"><div class="stat-label">Memuat statistik...</div><div class="stat-value">...</div></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Peta Risiko Keluarga (SK PERMATA DELI) & Ringkasan Puskesmas</h3>
      </div>
      <div id="dash-risiko" class="toolbar" style="margin-bottom:14px;"></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Puskesmas</th>
              <th>Total Keluarga</th>
              <th>Risiko Hijau (Rendah)</th>
              <th>Risiko Kuning (Sedang)</th>
              <th>Risiko Merah (Tinggi)</th>
            </tr>
          </thead>
          <tbody id="dash-pkm-tbody">
            <tr><td colspan="5">Memuat data...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  populateCascadeSelects(
    document.getElementById('dash-kec'),
    document.getElementById('dash-pkm'),
    document.getElementById('dash-desa'),
    document.getElementById('dash-pos')
  );

  const loadStats = async () => {
    const params = new URLSearchParams({
      kecamatan: document.getElementById('dash-kec').value,
      puskesmas: document.getElementById('dash-pkm').value,
      desa: document.getElementById('dash-desa').value,
      posyandu: document.getElementById('dash-pos').value,
      startDate: document.getElementById('dash-start').value,
      endDate: document.getElementById('dash-end').value,
    });
    try {
      const res = await apiFetch(`/api/dashboard?${params.toString()}`);
      const t = res.totals;
      const cards = [
        ['Total Keluarga Terdata', t.keluarga],
        ['Total Anggota Keluarga', t.anggota],
        ['Total Ibu Hamil', t.ibuHamil],
        ['Total Ibu Bersalin & Nifas', t.ibuBersalinNifas],
        ['Total Bayi & Balita', t.bayiBalita],
        ['Total Remaja', t.remaja],
        ['Total Usia Produktif', t.usiaProduktif],
        ['Total Lansia', t.lansia],
        ['Total Data TBC', t.tbc],
        ['Total Kunjungan', t.kunjungan],
        ['Total Tindak Lanjut', t.tindakLanjut],
      ];
      document.getElementById('dash-stats').innerHTML = cards
        .map(
          ([label, val]) =>
            `<div class="stat-card"><div class="stat-label">${label}</div><div class="stat-value">${val}</div></div>`
        )
        .join('');

      document.getElementById('dash-risiko').innerHTML = `
        <span class="badge badge-hijau">Hijau (Rendah): ${res.risiko.Hijau} KK</span>
        <span class="badge badge-kuning">Kuning (Sedang): ${res.risiko.Kuning} KK</span>
        <span class="badge badge-merah">Merah (Tinggi): ${res.risiko.Merah} KK</span>
      `;

      const tbody = document.getElementById('dash-pkm-tbody');
      if (!res.byPuskesmas || res.byPuskesmas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5">Belum ada data keluarga pada filter ini.</td></tr>';
      } else {
        tbody.innerHTML = res.byPuskesmas
          .map(
            (r) => `<tr>
              <td>${esc(r.puskesmas)}</td>
              <td><strong>${r.keluarga}</strong></td>
              <td><span class="badge badge-hijau">${r.hijau}</span></td>
              <td><span class="badge badge-kuning">${r.kuning}</span></td>
              <td><span class="badge badge-merah">${r.merah}</span></td>
            </tr>`
          )
          .join('');
      }
    } catch (err) {
      showGlobalAlert(err.message, 'error');
    }
  };

  document.getElementById('dash-apply').addEventListener('click', loadStats);
  await loadStats();
}

/* ==================== 2-12. MODUL CRUD ==================== */
async function renderCrudModule(sheetName) {
  const cfg = MODULE_CONFIG[sheetName];
  document.getElementById('page-title').textContent = cfg.title;
  document.getElementById('page-subtitle').textContent = cfg.subtitle;

  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Daftar ${esc(cfg.title)}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="btn-export-xlsx" class="btn btn-outline btn-sm">Ekspor Excel</button>
          <button id="btn-export-pdf" class="btn btn-outline btn-sm">Ekspor PDF</button>
          <button id="btn-add-record" class="btn btn-sm">+ Tambah Data</button>
        </div>
      </div>

      <div class="toolbar">
        <div class="filter-group" style="flex:2 1 240px;">
          <label>Pencarian Cepat</label>
          <input type="text" id="crud-search" placeholder="Cari nama, ID, desa, atau keterangan..." />
        </div>
        <div class="filter-group">
          <label>Filter Puskesmas</label>
          <select id="crud-filter-pkm"><option value="">Semua Puskesmas</option></select>
        </div>
        <div class="filter-group">
          <label>Filter Desa/Kelurahan</label>
          <select id="crud-filter-desa"><option value="">Semua Desa</option></select>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${cfg.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody id="crud-tbody">
            <tr><td colspan="${cfg.columns.length + 1}">Memuat data dari Google Sheets...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  let rows = [];

  const renderTable = () => {
    const q = (document.getElementById('crud-search').value || '').toLowerCase().trim();
    const pkmFilter = document.getElementById('crud-filter-pkm').value;
    const desaFilter = document.getElementById('crud-filter-desa').value;

    const filtered = rows.filter((r) => {
      const rPkm = r.Puskesmas || r._Puskesmas || '';
      const rDesa = r.Desa_Kelurahan || r._Desa_Kelurahan || '';
      if (pkmFilter && rPkm !== pkmFilter) return false;
      if (desaFilter && rDesa !== desaFilter) return false;
      if (q) {
        const hay = Object.values(r).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    state.currentRows = filtered;
    const tbody = document.getElementById('crud-tbody');
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${cfg.columns.length + 1}">Tidak ada data ditemukan.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((r) => {
        const idVal = r[cfg.idField];
        const cells = cfg.columns
          .map((c) => {
            const val = formatCellValue(c.key, r[c.key] || '-');
            if (c.badge) {
              const cls =
                val === 'Merah' ? 'badge-merah' : val === 'Kuning' ? 'badge-kuning' : 'badge-hijau';
              return `<td><span class="badge ${cls}">${esc(val)}</span></td>`;
            }
            return `<td>${esc(val)}</td>`;
          })
          .join('');
        return `<tr>
          ${cells}
          <td>
            ${
              r._isVirtualSasaran
                ? `<button class="btn btn-sm btn-isi-sasaran" data-kel="${esc(r.ID_Keluarga)}" data-ang="${esc(
                    r.ID_Anggota
                  )}">Isi Pemantauan</button>`
                : `<button class="btn btn-outline btn-sm btn-edit" data-id="${esc(idVal)}">Ubah</button>
                   <button class="btn btn-danger btn-sm btn-del" data-id="${esc(idVal)}">Hapus</button>`
            }
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('.btn-isi-sasaran').forEach((b) =>
      b.addEventListener('click', () =>
        openCrudForm(sheetName, {
          ID_Keluarga: b.dataset.kel,
          ID_Anggota: b.dataset.ang,
          _isPrefillNew: true,
        })
      )
    );
    tbody.querySelectorAll('.btn-edit').forEach((b) =>
      b.addEventListener('click', () => openCrudForm(sheetName, rows.find((x) => x[cfg.idField] === b.dataset.id)))
    );
    tbody.querySelectorAll('.btn-del').forEach((b) =>
      b.addEventListener('click', () => handleDelete(sheetName, cfg.idField, b.dataset.id, loadData))
    );
  };

  const loadData = async () => {
    try {
      const res = await apiFetch(`/api/data?sheet=${encodeURIComponent(sheetName)}`);
      rows = res.data || [];

      const pkms = uniqueSorted(rows.map((r) => r.Puskesmas || r._Puskesmas));
      const desas = uniqueSorted(rows.map((r) => r.Desa_Kelurahan || r._Desa_Kelurahan));
      document.getElementById('crud-filter-pkm').innerHTML =
        '<option value="">Semua Puskesmas</option>' +
        pkms.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
      document.getElementById('crud-filter-desa').innerHTML =
        '<option value="">Semua Desa</option>' +
        desas.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');

      renderTable();
    } catch (err) {
      showGlobalAlert(err.message, 'error');
    }
  };

  document.getElementById('crud-search').addEventListener('input', renderTable);
  document.getElementById('crud-filter-pkm').addEventListener('change', renderTable);
  document.getElementById('crud-filter-desa').addEventListener('change', renderTable);
  document.getElementById('btn-add-record').addEventListener('click', () => openCrudForm(sheetName, null));
  document.getElementById('btn-export-xlsx').addEventListener('click', () =>
    exportToExcel(sheetName, cfg.title, cfg.columns, state.currentRows)
  );
  document.getElementById('btn-export-pdf').addEventListener('click', () =>
    exportToPdf(sheetName, cfg.title, cfg.columns, state.currentRows)
  );

  await loadData();
}

async function handleDelete(sheetName, idField, idVal, onDone) {
  if (!confirm(`Yakin ingin menghapus data ${idVal}? Tindakan ini tidak dapat dibatalkan.`)) return;
  try {
    await apiFetch(`/api/data?sheet=${encodeURIComponent(sheetName)}&id=${encodeURIComponent(idVal)}`, {
      method: 'DELETE',
    });
    showGlobalAlert(`Data ${idVal} berhasil dihapus.`, 'success');
    await onDone();
  } catch (err) {
    showGlobalAlert(err.message, 'error');
  }
}

async function openCrudForm(sheetName, existingRow = null) {
  const cfg = MODULE_CONFIG[sheetName];
  const isEditing = Boolean(existingRow && !existingRow._isPrefillNew);
  let record = existingRow ? { ...existingRow } : {};

  // Jika mengedit Data_Keluarga atau Data_Anggota, ambil No_KK/NIK asli secara khusus untuk form edit
  if (isEditing && (sheetName === 'Data_Anggota' || sheetName === 'Data_Keluarga')) {
    const idVal = existingRow[cfg.idField];
    try {
      const res = await apiFetch(
        `/api/data?sheet=${encodeURIComponent(sheetName)}&id=${encodeURIComponent(idVal)}&includeNik=1`
      );
      const found = (res.data || []).find((x) => x[cfg.idField] === idVal);
      if (found) record = found;
    } catch {
      // Abaikan jika gagal mengambil NIK/No_KK asli
    }
  }

  // Muat daftar keluarga & anggota untuk dropdown relasi
  const needsKeluarga = cfg.fields.some((f) => f.type === 'keluarga_select');
  const needsAnggota = cfg.fields.some((f) => f.type === 'anggota_select');

  if (needsKeluarga) {
    const resKel = await apiFetch('/api/data?sheet=Data_Keluarga');
    state.keluargaCache = resKel.data || [];
  }
  if (needsAnggota) {
    const resAng = await apiFetch('/api/data?sheet=Data_Anggota');
    state.anggotaCache = resAng.data || [];
  }

  const formHtml = cfg.fields
    .map((f) => {
      if (f.section) {
        return `<div class="form-section-title">${esc(f.section)}</div>`;
      }
      const val = record[f.name] ?? f.defaultValue ?? '';
      const req = f.required ? 'required' : '';
      const fullClass = f.full ? 'full' : '';

      if (f.type === 'textarea') {
        return `<div class="form-field ${fullClass}">
          <label>${esc(f.label)} ${f.required ? '*' : ''}</label>
          <textarea name="${esc(f.name)}" rows="2" ${req}>${esc(val)}</textarea>
        </div>`;
      }

      if (f.type === 'select') {
        const opts = ['<option value="">-- Pilih --</option>']
          .concat(
            (f.options || []).map(
              (o) => `<option value="${esc(o)}" ${val === o ? 'selected' : ''}>${esc(o)}</option>`
            )
          )
          .join('');
        return `<div class="form-field ${fullClass}">
          <label>${esc(f.label)} ${f.required ? '*' : ''}</label>
          <select name="${esc(f.name)}" ${req}>${opts}</select>
        </div>`;
      }

      if (
        f.type === 'wilayah_kecamatan' ||
        f.type === 'wilayah_puskesmas' ||
        f.type === 'wilayah_desa' ||
        f.type === 'wilayah_posyandu'
      ) {
        return `<div class="form-field ${fullClass}">
          <label>${esc(f.label)} ${f.required ? '*' : ''}</label>
          <select name="${esc(f.name)}" data-wilayah-role="${esc(f.type)}" ${req}></select>
        </div>`;
      }

      if (f.type === 'keluarga_select') {
        const opts = ['<option value="">-- Pilih Keluarga --</option>']
          .concat(
            state.keluargaCache.map(
              (k) =>
                `<option value="${esc(k.ID_Keluarga)}" ${val === k.ID_Keluarga ? 'selected' : ''}>${esc(
                  k.Nama_Kepala_Keluarga
                )} (${esc(k.Desa_Kelurahan)} - ${esc(k.ID_Keluarga)})</option>`
            )
          )
          .join('');
        return `<div class="form-field ${fullClass}">
          <label>${esc(f.label)} ${f.required ? '*' : ''}</label>
          <select name="${esc(f.name)}" id="form-keluarga-select" ${req}>${opts}</select>
        </div>`;
      }

      if (f.type === 'anggota_select') {
        return `<div class="form-field ${fullClass}">
          <label>${esc(f.label)} ${f.required ? '*' : ''}</label>
          <select name="${esc(f.name)}" id="form-anggota-select" ${req}></select>
        </div>`;
      }

      return `<div class="form-field ${fullClass}">
        <label>${esc(f.label)} ${f.required ? '*' : ''}</label>
        <input type="${esc(f.type || 'text')}" name="${esc(f.name)}" value="${esc(val)}" placeholder="${esc(
        f.placeholder || ''
      )}" ${req} />
      </div>`;
    })
    .join('');

  openModal(
    isEditing ? `Ubah ${cfg.title} (${record[cfg.idField]})` : `Tambah ${cfg.title}`,
    `<form id="crud-modal-form" class="form-grid">
      ${formHtml}
      <div class="form-actions">
        <button type="button" id="form-cancel-btn" class="btn btn-outline">Batal</button>
        <button type="submit" class="btn">Simpan Data</button>
      </div>
    </form>`
  );

  const form = document.getElementById('crud-modal-form');

  // Setup cascading wilayah jika ada
  const kecEl = form.querySelector('[data-wilayah-role="wilayah_kecamatan"]');
  if (kecEl) {
    populateCascadeSelects(
      kecEl,
      form.querySelector('[data-wilayah-role="wilayah_puskesmas"]'),
      form.querySelector('[data-wilayah-role="wilayah_desa"]'),
      form.querySelector('[data-wilayah-role="wilayah_posyandu"]'),
      {
        Kecamatan: record.Kecamatan || (state.user.kecamatan !== 'SEMUA' ? state.user.kecamatan : ''),
        Puskesmas: record.Puskesmas || (state.user.puskesmas !== 'SEMUA' ? state.user.puskesmas : ''),
        Desa_Kelurahan: record.Desa_Kelurahan || (state.user.desa !== 'SEMUA' ? state.user.desa : ''),
        Posyandu: record.Posyandu || (state.user.posyandu !== 'SEMUA' ? state.user.posyandu : ''),
      }
    );
  }

  // Setup cascading keluarga -> anggota
  const kelSelect = document.getElementById('form-keluarga-select');
  const angSelect = document.getElementById('form-anggota-select');
  if (kelSelect && angSelect) {
    const refreshAnggota = (selectedAng) => {
      const idKel = kelSelect.value;
      const list = state.anggotaCache.filter((a) => !idKel || a.ID_Keluarga === idKel);
      angSelect.innerHTML =
        '<option value="">-- Pilih Anggota Keluarga --</option>' +
        list
          .map(
            (a) =>
              `<option value="${esc(a.ID_Anggota)}" ${selectedAng === a.ID_Anggota ? 'selected' : ''}>${esc(
                a.Nama_Lengkap
              )} (${esc(a.Kelompok_Sasaran || a.Jenis_Kelamin)})</option>`
          )
          .join('');
    };
    refreshAnggota(record.ID_Anggota || '');
    kelSelect.addEventListener('change', () => refreshAnggota(''));
  }

  document.getElementById('form-cancel-btn').addEventListener('click', closeModal);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const data = Object.fromEntries(fd.entries());
    if (isEditing) {
      data[cfg.idField] = record[cfg.idField];
    }

    // Ambil ID_Wilayah jika cocok dari master
    if (sheetName === 'Data_Keluarga') {
      const match = state.wilayahList.find(
        (w) =>
          w.Kecamatan === data.Kecamatan &&
          w.Puskesmas === data.Puskesmas &&
          w.Desa_Kelurahan === data.Desa_Kelurahan &&
          (!data.Posyandu || w.Posyandu === data.Posyandu)
      );
      if (match) data.ID_Wilayah = match.ID_Wilayah;
    }

    try {
      await apiFetch('/api/data', {
        method: isEditing ? 'PUT' : 'POST',
        body: JSON.stringify({ sheet: sheetName, data }),
      });
      closeModal();
      showGlobalAlert(`Data ${cfg.title} berhasil disimpan.`, 'success');
      renderCrudModule(sheetName);
    } catch (err) {
      alert(err.message);
    }
  });
}

/* ==================== 13. REKAPITULASI ==================== */
async function renderRekapitulasi() {
  document.getElementById('page-title').textContent = 'Rekapitulasi dan Laporan';
  document.getElementById('page-subtitle').textContent =
    'Rekapitulasi otomatis per Puskesmas, Desa/Kelurahan, dan Posyandu beserta ekspor Excel & PDF';

  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="filter-group">
          <label>Kelompokkan Berdasarkan</label>
          <select id="rekap-groupby">
            <option value="puskesmas">Per Puskesmas</option>
            <option value="desa">Per Desa / Kelurahan</option>
            <option value="posyandu">Per Posyandu</option>
          </select>
        </div>
        <div class="filter-group">
          <label>Kecamatan</label>
          <select id="rekap-kec"></select>
        </div>
        <div class="filter-group">
          <label>Puskesmas</label>
          <select id="rekap-pkm"></select>
        </div>
        <div class="filter-group">
          <label>Dari Tanggal</label>
          <input type="date" id="rekap-start" />
        </div>
        <div class="filter-group">
          <label>Sampai Tanggal</label>
          <input type="date" id="rekap-end" />
        </div>
        <div style="display:flex;gap:8px;">
          <button id="rekap-load" class="btn">Tampilkan</button>
          <button id="rekap-xlsx" class="btn btn-outline">Excel</button>
          <button id="rekap-pdf" class="btn btn-outline">PDF</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Wilayah</th>
              <th>Keluarga</th>
              <th>Anggota</th>
              <th>Bumil</th>
              <th>Bufas</th>
              <th>Balita</th>
              <th>Remaja</th>
              <th>Produktif</th>
              <th>Lansia</th>
              <th>TBC</th>
              <th>Kunjungan</th>
              <th>Tindak Lanjut</th>
              <th>Hijau</th>
              <th>Kuning</th>
              <th>Merah</th>
            </tr>
          </thead>
          <tbody id="rekap-tbody">
            <tr><td colspan="15">Memuat rekapitulasi...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  populateCascadeSelects(
    document.getElementById('rekap-kec'),
    document.getElementById('rekap-pkm'),
    null,
    null
  );

  let rekapRows = [];
  const cols = [
    { key: 'Wilayah', label: 'Wilayah' },
    { key: 'Jumlah_Keluarga', label: 'Keluarga' },
    { key: 'Jumlah_Anggota', label: 'Anggota' },
    { key: 'Ibu_Hamil', label: 'Bumil' },
    { key: 'Ibu_Bersalin_Nifas', label: 'Bufas' },
    { key: 'Bayi_Balita', label: 'Balita' },
    { key: 'Remaja', label: 'Remaja' },
    { key: 'Usia_Produktif', label: 'Produktif' },
    { key: 'Lansia', label: 'Lansia' },
    { key: 'Data_TBC', label: 'TBC' },
    { key: 'Kunjungan', label: 'Kunjungan' },
    { key: 'Tindak_Lanjut', label: 'Tindak Lanjut' },
    { key: 'Risiko_Hijau', label: 'Hijau' },
    { key: 'Risiko_Kuning', label: 'Kuning' },
    { key: 'Risiko_Merah', label: 'Merah' },
  ];

  const loadRekap = async () => {
    const params = new URLSearchParams({
      groupBy: document.getElementById('rekap-groupby').value,
      kecamatan: document.getElementById('rekap-kec').value,
      puskesmas: document.getElementById('rekap-pkm').value,
      startDate: document.getElementById('rekap-start').value,
      endDate: document.getElementById('rekap-end').value,
    });
    try {
      const res = await apiFetch(`/api/rekap?${params.toString()}`);
      rekapRows = res.data || [];
      const tbody = document.getElementById('rekap-tbody');
      if (rekapRows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="15">Belum ada data pada periode/wilayah ini.</td></tr>';
        return;
      }
      tbody.innerHTML = rekapRows
        .map(
          (r) => `<tr>${cols.map((c) => `<td>${esc(r[c.key])}</td>`).join('')}</tr>`
        )
        .join('');
    } catch (err) {
      showGlobalAlert(err.message, 'error');
    }
  };

  document.getElementById('rekap-load').addEventListener('click', loadRekap);
  document.getElementById('rekap-xlsx').addEventListener('click', () =>
    exportToExcel('Rekapitulasi_PERMATA_DELI', 'Rekapitulasi', cols, rekapRows)
  );
  document.getElementById('rekap-pdf').addEventListener('click', () =>
    exportToPdf('Rekapitulasi_PERMATA_DELI', 'Rekapitulasi Data Kesehatan Keluarga', cols, rekapRows)
  );

  await loadRekap();
}

/* ==================== 14. MASTER WILAYAH ==================== */
async function renderMasterWilayah() {
  const isDinkes = state.user.role === 'ADMIN_DINKES';
  document.getElementById('page-title').textContent = 'Master Wilayah Terpadu';
  document.getElementById('page-subtitle').textContent =
    'Kabupaten Deli Serdang — Kecamatan, 34 Puskesmas, Desa/Kelurahan, dan Posyandu';

  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Daftar Master Wilayah (${state.wilayahList.length} Entri)</h3>
        ${
          isDinkes
            ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button id="wil-template" class="btn btn-outline btn-sm">Unduh Template Excel</button>
                <label class="btn btn-outline btn-sm" style="cursor:pointer;">
                  Impor Excel
                  <input type="file" id="wil-import-file" accept=".xlsx,.xls,.csv" class="hidden" />
                </label>
                <button id="wil-seed-dalu" class="btn btn-outline btn-sm">Muat 22 Kec & 34 Puskesmas Deli Serdang</button>
                <button id="wil-add" class="btn btn-sm">+ Tambah Wilayah</button>
              </div>`
            : ''
        }
      </div>
      <div class="toolbar">
        <div class="filter-group">
          <label>Cari Wilayah</label>
          <input type="text" id="wil-search" placeholder="Cari kecamatan, puskesmas, desa, atau posyandu..." />
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID Wilayah</th>
              <th>Kabupaten</th>
              <th>Kecamatan</th>
              <th>Puskesmas</th>
              <th>Desa / Kelurahan</th>
              <th>Posyandu Prima</th>
              <th>Posyandu</th>
              ${isDinkes ? '<th>Aksi</th>' : ''}
            </tr>
          </thead>
          <tbody id="wil-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  const renderRows = () => {
    const q = (document.getElementById('wil-search').value || '').toLowerCase().trim();
    const list = state.wilayahList.filter((w) => !q || Object.values(w).join(' ').toLowerCase().includes(q));
    const tbody = document.getElementById('wil-tbody');
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="${isDinkes ? 8 : 7}">Belum ada data wilayah. Admin Dinkes dapat mengimpor Excel atau menambah manual.</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (w) => `<tr>
          <td>${esc(w.ID_Wilayah)}</td>
          <td>${esc(w.Kabupaten)}</td>
          <td>${esc(w.Kecamatan)}</td>
          <td>${esc(w.Puskesmas)}</td>
          <td>${esc(w.Desa_Kelurahan)}</td>
          <td>${esc(w.Posyandu_Prima || '-')}</td>
          <td>${esc(w.Posyandu || '-')}</td>
          ${
            isDinkes
              ? `<td><button class="btn btn-danger btn-sm wil-del" data-id="${esc(w.ID_Wilayah)}">Hapus</button></td>`
              : ''
          }
        </tr>`
      )
      .join('');

    if (isDinkes) {
      tbody.querySelectorAll('.wil-del').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!confirm(`Hapus wilayah ${b.dataset.id}?`)) return;
          await apiFetch(`/api/wilayah?id=${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE' });
          await loadWilayahCache();
          renderMasterWilayah();
        })
      );
    }
  };

  document.getElementById('wil-search').addEventListener('input', renderRows);
  renderRows();

  if (isDinkes) {
    document.getElementById('wil-template').addEventListener('click', downloadWilayahTemplateExcel);
    document.getElementById('wil-seed-dalu').addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/wilayah', {
          method: 'POST',
          body: JSON.stringify({ action: 'seed_dalu_sepuluh' }),
        });
        showGlobalAlert(res.message, 'success');
        await loadWilayahCache();
        renderMasterWilayah();
      } catch (err) {
        showGlobalAlert(err.message, 'error');
      }
    });

    document.getElementById('wil-import-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = await parseExcelFile(file);
        const res = await apiFetch('/api/wilayah', {
          method: 'POST',
          body: JSON.stringify({ action: 'import', rows: parsed }),
        });
        showGlobalAlert(res.message, 'success');
        await loadWilayahCache();
        renderMasterWilayah();
      } catch (err) {
        showGlobalAlert(err.message, 'error');
      }
    });

    document.getElementById('wil-add').addEventListener('click', () => {
      openModal(
        'Tambah Master Wilayah',
        `<form id="wil-form" class="form-grid">
          <div class="form-field"><label>Kabupaten</label><input name="Kabupaten" value="Deli Serdang" required /></div>
          <div class="form-field"><label>Kecamatan *</label><input name="Kecamatan" required /></div>
          <div class="form-field"><label>Puskesmas *</label><input name="Puskesmas" required /></div>
          <div class="form-field"><label>Desa / Kelurahan *</label><input name="Desa_Kelurahan" required /></div>
          <div class="form-field"><label>Posyandu Prima / Pustu</label><input name="Posyandu_Prima" /></div>
          <div class="form-field"><label>Posyandu</label><input name="Posyandu" /></div>
          <div class="form-actions">
            <button type="submit" class="btn">Simpan Wilayah</button>
          </div>
        </form>`
      );
      document.getElementById('wil-form').addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const data = Object.fromEntries(new FormData(ev.target).entries());
        try {
          await apiFetch('/api/wilayah', { method: 'POST', body: JSON.stringify(data) });
          closeModal();
          await loadWilayahCache();
          renderMasterWilayah();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }
}

/* ==================== 15. MANAJEMEN PENGGUNA ==================== */
async function renderManajemenPengguna() {
  document.getElementById('page-title').textContent = 'Manajemen Pengguna';
  document.getElementById('page-subtitle').textContent =
    'Pengaturan akun Username/Password (hash aman di Google Sheets) & Google Sign-In serta hak akses wilayah';

  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Daftar Pengguna Terdaftar</h3>
        <button id="usr-add" class="btn btn-sm">+ Tambah Pengguna</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Username</th>
              <th>Email Google</th>
              <th>Nama Lengkap</th>
              <th>Role</th>
              <th>Puskesmas</th>
              <th>Desa / Posyandu</th>
              <th>Password</th>
              <th>Status</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody id="usr-tbody"><tr><td colspan="10">Memuat pengguna...</td></tr></tbody>
        </table>
      </div>
    </div>
  `;

  let users = [];
  const loadUsers = async () => {
    try {
      const res = await apiFetch('/api/users');
      users = res.data || [];
      const tbody = document.getElementById('usr-tbody');
      tbody.innerHTML = users
        .map(
          (u) => `<tr>
            <td>${esc(u.ID_Pengguna)}</td>
            <td>${esc(u.Username || '-')}</td>
            <td>${esc(u.Email_Google || '-')}</td>
            <td>${esc(u.Nama_Lengkap)}</td>
            <td><span class="badge badge-hijau">${esc(u.Role)}</span></td>
            <td>${esc(u.Puskesmas || '-')}</td>
            <td>${esc(u.Desa_Kelurahan || '-')} / ${esc(u.Posyandu || '-')}</td>
            <td>${u.Has_Password ? 'Tersimpan (Hash)' : 'Belum diatur'}</td>
            <td>${esc(u.Status_Aktif)}</td>
            <td>
              <button class="btn btn-outline btn-sm usr-edit" data-id="${esc(u.ID_Pengguna)}">Ubah</button>
              <button class="btn btn-danger btn-sm usr-del" data-id="${esc(u.ID_Pengguna)}">Hapus</button>
            </td>
          </tr>`
        )
        .join('');

      tbody.querySelectorAll('.usr-edit').forEach((b) =>
        b.addEventListener('click', () => openUserForm(users.find((x) => x.ID_Pengguna === b.dataset.id)))
      );
      tbody.querySelectorAll('.usr-del').forEach((b) =>
        b.addEventListener('click', async () => {
          if (!confirm(`Hapus pengguna ${b.dataset.id}?`)) return;
          try {
            await apiFetch(`/api/users?id=${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE' });
            loadUsers();
          } catch (err) {
            alert(err.message);
          }
        })
      );
    } catch (err) {
      showGlobalAlert(err.message, 'error');
    }
  };

  const openUserForm = (u = null) => {
    openModal(
      u ? `Ubah Pengguna (${u.Username || u.Email_Google})` : 'Tambah Pengguna Baru',
      `<form id="usr-form" class="form-grid">
        <div class="form-field"><label>Username (untuk login langsung)</label><input name="Username" value="${esc(u?.Username || '')}" placeholder="contoh: kader_bangunsari" /></div>
        <div class="form-field"><label>Password ${u ? '(kosongkan jika tidak diubah)' : '(min. 6 karakter)'}</label><input type="password" name="Password" placeholder="${u ? 'Biarkan kosong jika tetap' : 'Minimal 6 karakter'}" /></div>
        <div class="form-field"><label>Email Google (opsional jika pakai Username)</label><input type="email" name="Email_Google" value="${esc(u?.Email_Google || '')}" /></div>
        <div class="form-field"><label>Nama Lengkap *</label><input name="Nama_Lengkap" value="${esc(u?.Nama_Lengkap || '')}" required /></div>
        <div class="form-field">
          <label>Role Hak Akses *</label>
          <select name="Role" required>
            <option value="KADER_POSYANDU" ${u?.Role === 'KADER_POSYANDU' ? 'selected' : ''}>KADER_POSYANDU</option>
            <option value="ADMIN_PUSKESMAS" ${u?.Role === 'ADMIN_PUSKESMAS' ? 'selected' : ''}>ADMIN_PUSKESMAS</option>
            <option value="ADMIN_DINKES" ${u?.Role === 'ADMIN_DINKES' ? 'selected' : ''}>ADMIN_DINKES</option>
          </select>
        </div>
        <div class="form-field">
          <label>Status Aktif</label>
          <select name="Status_Aktif">
            <option value="Aktif" ${u?.Status_Aktif !== 'Nonaktif' ? 'selected' : ''}>Aktif</option>
            <option value="Nonaktif" ${u?.Status_Aktif === 'Nonaktif' ? 'selected' : ''}>Nonaktif</option>
          </select>
        </div>
        <div class="form-field"><label>Kecamatan Tugas</label><select name="Kecamatan" id="usr-kec"></select></div>
        <div class="form-field"><label>Puskesmas Tugas</label><select name="Puskesmas" id="usr-pkm"></select></div>
        <div class="form-field"><label>Desa / Kelurahan Tugas</label><select name="Desa_Kelurahan" id="usr-desa"></select></div>
        <div class="form-field"><label>Posyandu Tugas</label><select name="Posyandu" id="usr-pos"></select></div>
        <div class="form-actions"><button type="submit" class="btn">Simpan Pengguna</button></div>
      </form>`
    );

    populateCascadeSelects(
      document.getElementById('usr-kec'),
      document.getElementById('usr-pkm'),
      document.getElementById('usr-desa'),
      document.getElementById('usr-pos'),
      u || {}
    );

    document.getElementById('usr-form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const data = Object.fromEntries(new FormData(ev.target).entries());
      if (u) data.ID_Pengguna = u.ID_Pengguna;
      try {
        await apiFetch('/api/users', { method: u ? 'PUT' : 'POST', body: JSON.stringify(data) });
        closeModal();
        loadUsers();
      } catch (err) {
        alert(err.message);
      }
    });
  };

  document.getElementById('usr-add').addEventListener('click', () => openUserForm(null));
  await loadUsers();
}

/* ==================== 16. PENGATURAN ==================== */
async function renderPengaturan() {
  const isDinkes = state.user.role === 'ADMIN_DINKES';
  document.getElementById('page-title').textContent = 'Pengaturan & Pemeliharaan Sistem';
  document.getElementById('page-subtitle').textContent =
    'Inisialisasi 16 sheet Google Sheets, backup data, dan log aktivitas pengguna';

  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Status Database Google Sheets</h3>
        ${
          isDinkes
            ? `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button id="btn-init-sheets" class="btn btn-sm">Inisialisasi 16 Sheet & Header</button>
                <button id="btn-backup-json" class="btn btn-outline btn-sm">Unduh Backup Data (JSON)</button>
              </div>`
            : ''
        }
      </div>
      <div id="health-info">Memeriksa koneksi Google Sheets...</div>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">Log Aktivitas Terbaru</h3></div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr><th>Waktu</th><th>Pengguna</th><th>Role</th><th>Aksi</th><th>Modul</th><th>ID Data</th><th>Ringkasan</th></tr>
          </thead>
          <tbody id="logs-tbody"><tr><td colspan="7">Memuat log...</td></tr></tbody>
        </table>
      </div>
    </div>
  `;

  try {
    const h = await apiFetch('/api/health');
    document.getElementById('health-info').innerHTML = `
      <p><strong>Spreadsheet:</strong> ${esc(h.spreadsheetTitle)}</p>
      <p><strong>Jumlah Sheet Aktif:</strong> ${h.sheetCount} (${esc((h.sheets || []).join(', '))})</p>
    `;
  } catch (err) {
    document.getElementById('health-info').innerHTML = `<span class="badge badge-merah">${esc(err.message)}</span>`;
  }

  if (state.user.role !== 'KADER_POSYANDU') {
    try {
      const l = await apiFetch('/api/settings?action=logs');
      const rows = l.data || [];
      document.getElementById('logs-tbody').innerHTML = rows.length
        ? rows
            .map(
              (r) => `<tr>
                <td>${esc(r.Waktu)}</td>
                <td>${esc(r.Nama_Pengguna)} (${esc(r.Email_Pengguna)})</td>
                <td>${esc(r.Role)}</td>
                <td>${esc(r.Aksi)}</td>
                <td>${esc(r.Modul)}</td>
                <td>${esc(r.ID_Data)}</td>
                <td>${esc(r.Ringkasan)}</td>
              </tr>`
            )
            .join('')
        : '<tr><td colspan="7">Belum ada log aktivitas.</td></tr>';
    } catch {
      document.getElementById('logs-tbody').innerHTML = '<tr><td colspan="7">Log tidak tersedia.</td></tr>';
    }
  } else {
    document.getElementById('logs-tbody').innerHTML =
      '<tr><td colspan="7">Log aktivitas hanya dapat dilihat oleh Admin Puskesmas dan Admin Dinkes.</td></tr>';
  }

  if (isDinkes) {
    document.getElementById('btn-init-sheets').addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/settings', {
          method: 'POST',
          body: JSON.stringify({ action: 'init_sheets' }),
        });
        showGlobalAlert('Inisialisasi 16 sheet berhasil dijalankan.', 'success');
        console.log('Init report:', res.report);
        renderPengaturan();
      } catch (err) {
        showGlobalAlert(err.message, 'error');
      }
    });

    document.getElementById('btn-backup-json').addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/settings?action=backup');
        const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `Backup_PERMATA_DELI_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
      } catch (err) {
        showGlobalAlert(err.message, 'error');
      }
    });
  }
}

/* ==================== BOOTSTRAP APLIKASI ==================== */
async function enterApp(user) {
  state.user = user;
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  renderUserProfile();
  await loadWilayahCache();
  renderSidebar();
  renderActivePage();
}

async function bootstrap() {
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('open-sidebar-btn').addEventListener('click', () => toggleMobileSidebar(true));
  document.getElementById('close-sidebar-btn').addEventListener('click', () => toggleMobileSidebar(false));
  document.getElementById('sidebar-overlay').addEventListener('click', () => toggleMobileSidebar(false));
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await logoutSession();
    window.location.reload();
  });

  const localForm = document.getElementById('local-login-form');
  if (localForm) {
    localForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = document.getElementById('login-alert');
      alertEl.classList.add('hidden');
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;
      try {
        const res = await loginWithCredentials(username, password);
        await enterApp(res.user);
      } catch (err) {
        alertEl.textContent = err.message;
        alertEl.classList.remove('hidden');
      }
    });
  }

  try {
    const session = await checkSession();
    if (session.authenticated && session.user) {
      await enterApp(session.user);
    }
  } catch (err) {
    const el = document.getElementById('login-alert');
    el.textContent = err.message;
    el.classList.remove('hidden');
  }
}

bootstrap();
