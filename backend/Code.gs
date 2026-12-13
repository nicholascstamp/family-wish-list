/**
 * Christmas list "bought" marks.
 * Lives in the Sheet "Christmas list bought marks" (Extensions > Apps Script).
 * The gift page calls this web app to read and save marks, so family needs no login.
 * Column A: gift id, B: hash of the buyer's private undo code, C: when it was marked.
 */
var MAX_ROWS = 1000;

function doGet(e) {
  var p = (e && e.parameter) || {};
  var out;
  try {
    out = handle_(p);
  } catch (err) {
    out = { ok: false, error: 'server' };
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

function handle_(p) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  var action = String(p.action || 'list');

  if (action === 'list') {
    return { ok: true, taken: ids_(sh.getDataRange().getValues()) };
  }

  var item = String(p.item || '');
  var code = String(p.code || '');
  if (!/^[a-z0-9-]{1,100}$/.test(item) || !/^[A-Za-z0-9]{20,64}$/.test(code)) {
    return { ok: false, error: 'bad input' };
  }
  if (action !== 'mark' && action !== 'undo') {
    return { ok: false, error: 'bad action' };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var data = sh.getDataRange().getValues();
    var hash = hash_(code);
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== item) continue;
      var mine = String(data[i][1]) === hash;
      if (action === 'undo') {
        if (!mine) return { ok: false, error: 'not yours' };
        sh.deleteRow(i + 1);
        return { ok: true, undone: true, taken: ids_(sh.getDataRange().getValues()) };
      }
      return { ok: mine, taken_already: !mine, mine: mine, taken: ids_(data) };
    }
    if (action === 'undo') return { ok: true, undone: true, taken: ids_(data) };
    if (data.length > MAX_ROWS) return { ok: false, error: 'full' };
    sh.appendRow([item, hash, new Date()]);
    return { ok: true, mine: true, taken: ids_(sh.getDataRange().getValues()) };
  } finally {
    lock.releaseLock();
  }
}

function ids_(data) {
  var out = [];
  for (var i = 1; i < data.length; i++) if (data[i][0]) out.push(String(data[i][0]));
  return out;
}

function hash_(code) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, code);
  return 'h' + bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
