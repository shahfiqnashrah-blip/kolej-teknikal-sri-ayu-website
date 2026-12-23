/**
 * Google Apps Script — Log Aduan & Maklum Balas Rasmi KTSA
 * Kolej Teknikal Sri Ayu (Kampar, Perak)
 *
 * PANDUAN PEMASANGAN (OLEH PEMILIK AKAUN GOOGLE KTSA):
 * 1. Buka Google Sheet baharu di bawah akaun Google rasmi KTSA (namakan: "KTSA Log Aduan Rasmi").
 * 2. Klik Extensions > Apps Script, padam kod sedia ada dan tampal kod ini.
 * 3. Tukar SHEET_NAME jika perlu, kemudian klik Save.
 * 4. Klik Deploy > New deployment > Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Salin Web App URL yang dijana dan tampal ke dalam `site.config.json` di bahagian `aduan.endpoint`.
 * 6. Setelah PIC Aduan dilantik secara rasmi oleh pengurusan KTSA, tukar `aduan.formEnabled` kepada `true`.
 *
 * KESELAMATAN & PDPA:
 * - Data aduan kekal sepenuhnya dalam Google Sheet milik KTSA.
 * - Jangan kongsikan data peribadi pengadu kepada pihak ketiga atau alat AI tanpa kebenaran.
 */

var SHEET_NAME = 'Log Aduan KTSA';
var HEADERS = [
  'Timestamp',
  'ID Aduan',
  'Kategori',
  'Mod Sulit',
  'Nama Pengadu',
  'No Telefon / E-mel',
  'Butiran Aduan',
  'Status',
  'PIC Bertanggungjawab',
  'Tarikh Tindakan',
  'Catatan Penyelesaian'
];

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function generateId_() {
  var now = new Date();
  var ymd = Utilities.formatDate(now, 'Asia/Kuala_Lumpur', 'yyyyMMdd');
  var rand = Math.floor(1000 + Math.random() * 9000);
  return 'ADU-' + ymd + '-' + rand;
}

function doPost(e) {
  try {
    var sheet = getOrCreateSheet_();
    var p = (e && e.parameter) ? e.parameter : {};
    var isSulit = p.sulit === 'Ya' || p.sulit === 'on' || p.sulit === 'true';
    var timestamp = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');
    var aduanId = generateId_();

    sheet.appendRow([
      timestamp,
      aduanId,
      p.kategori || 'Lain-lain',
      isSulit ? 'Ya (Tanpa Nama)' : 'Tidak',
      isSulit ? '(Dirahsiakan)' : (p.nama || ''),
      isSulit ? (p.hubungi_sulit || '(Tiada)') : (p.hubungi || ''),
      p.butiran || '',
      'Baru',
      '',
      '',
      ''
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, id: aduanId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
