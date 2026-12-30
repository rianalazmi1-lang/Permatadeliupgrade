export function exportToExcel(filename, sheetName, columns, rows) {
  if (!window.XLSX) {
    alert('Pustaka Excel (SheetJS) belum termuat. Periksa koneksi internet.');
    return;
  }
  const data = rows.map((r) => {
    const obj = {};
    columns.forEach((c) => {
      obj[c.label] = r[c.key] ?? '';
    });
    return obj;
  });

  const ws = window.XLSX.utils.json_to_sheet(data);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  window.XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportToPdf(filename, title, columns, rows) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert('Pustaka PDF (jsPDF) belum termuat. Periksa koneksi internet.');
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: columns.length > 7 ? 'landscape' : 'portrait' });

  doc.setFontSize(13);
  doc.text('PERMATA DELI - Dinas Kesehatan Kabupaten Deli Serdang', 14, 15);
  doc.setFontSize(10);
  doc.text(title, 14, 22);
  doc.setFontSize(8);
  doc.text(`Dicetak: ${new Date().toLocaleString('id-ID')}`, 14, 27);

  doc.autoTable({
    startY: 32,
    head: [columns.map((c) => c.label)],
    body: rows.map((r) => columns.map((c) => String(r[c.key] ?? '-'))),
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [21, 128, 61] },
  });

  doc.save(`${filename}.pdf`);
}

export function downloadWilayahTemplateExcel() {
  const sample = [
    {
      Kabupaten: 'Deli Serdang',
      Kecamatan: 'Contoh Kecamatan',
      Puskesmas: 'Contoh Puskesmas',
      Desa_Kelurahan: 'Contoh Desa',
      Posyandu_Prima: 'Pustu Contoh',
      Posyandu: 'Posyandu Contoh',
    },
  ];
  const ws = window.XLSX.utils.json_to_sheet(sample);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Template_Wilayah');
  window.XLSX.writeFile(wb, 'Template_Master_Wilayah_PERMATA_DELI.xlsx');
}

export function parseExcelFile(file) {
  return new Promise((resolve, reject) => {
    if (!window.XLSX) {
      return reject(new Error('Pustaka Excel belum termuat.'));
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = window.XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.SheetNames[0];
        const rows = window.XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
        resolve(rows);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file Excel.'));
    reader.readAsArrayBuffer(file);
  });
}
