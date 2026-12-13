/**
 * Christmas list "bought" marks.
 * Lives in the Sheet "Christmas list bought marks" (Extensions > Apps Script).
 * The gift page calls this web app to read and save marks, so family needs no login.
 * First tab: gift id, hash of the buyer's private undo code, when it was marked.
 * Tab "People": name, hash of that person's PIN, when added.
 * Tab "Links": link id, person, title, url, when added.
 * The two extra tabs are made automatically the first time someone adds a section.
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
    return { ok: true, taken: ids_(sh.getDataRange().getValues()), people: people_() };
  }
  if (action === 'addperson' || action === 'addlink' || action === 'dellink') {
    return people_action_(action, p);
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

/* ---------- per-person sections ---------- */
var MAX_PEOPLE = 40;
var MAX_LINKS = 400;

function tab_(name, header) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var t = ss.getSheetByName(name);
  if (!t) { t = ss.insertSheet(name); t.appendRow(header); }
  return t;
}

function people_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var pt = ss.getSheetByName('People');
  if (!pt) return [];
  var lt = ss.getSheetByName('Links');
  var pd = pt.getDataRange().getValues();
  var ld = lt ? lt.getDataRange().getValues() : [];
  var out = [];
  for (var i = 1; i < pd.length; i++) {
    if (!pd[i][0]) continue;
    var name = String(pd[i][0]);
    var links = [];
    for (var j = 1; j < ld.length; j++) {
      if (String(ld[j][1]) === name) links.push({ id: String(ld[j][0]), title: String(ld[j][2]), url: String(ld[j][3]) });
    }
    out.push({ name: name, links: links });
  }
  return out;
}

function clean_name_(n) {
  n = String(n || '').replace(/\s+/g, ' ').trim();
  return /^[A-Za-z][A-Za-z .'\-]{0,29}$/.test(n) ? n : '';
}

function pin_ok_(pin) { return /^[0-9]{4,8}$/.test(String(pin || '')); }

function too_many_tries_(name) {
  var c = CacheService.getScriptCache();
  var k = 'tries_' + name.toLowerCase();
  return Number(c.get(k) || 0) >= 5;
}
function bad_try_(name) {
  var c = CacheService.getScriptCache();
  var k = 'tries_' + name.toLowerCase();
  c.put(k, String(Number(c.get(k) || 0) + 1), 900);
}

function people_action_(action, p) {
  var name = clean_name_(p.name);
  if (!name) return { ok: false, error: 'bad name' };
  if (!pin_ok_(p.pin)) return { ok: false, error: 'bad pin' };
  if (too_many_tries_(name)) return { ok: false, error: 'locked' };

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var pt = tab_('People', ['name', 'pin', 'added']);
    var pd = pt.getDataRange().getValues();
    var row = -1;
    for (var i = 1; i < pd.length; i++) {
      if (String(pd[i][0]).toLowerCase() === name.toLowerCase()) { row = i; break; }
    }
    var hash = hash_('pin:' + name.toLowerCase() + ':' + p.pin);

    if (action === 'addperson') {
      if (row >= 0) return { ok: false, error: 'exists' };
      if (pd.length > MAX_PEOPLE) return { ok: false, error: 'full' };
      pt.appendRow([name, hash, new Date()]);
      return { ok: true, people: people_() };
    }

    if (row < 0) return { ok: false, error: 'no person' };
    if (String(pd[row][1]) !== hash) { bad_try_(name); return { ok: false, error: 'wrong pin' }; }
    name = String(pd[row][0]);
    var lt = tab_('Links', ['id', 'person', 'title', 'url', 'added']);

    if (action === 'addlink') {
      var title = String(p.title || '').replace(/[\u0000-\u001f<>]/g, '').trim().replace(/^[=+\-@]+/, '').trim().slice(0, 80);
      var url = String(p.url || '').trim();
      if (!title) return { ok: false, error: 'bad title' };
      if (url && (!/^https:\/\/[^\s"'<>]{4,500}$/.test(url))) return { ok: false, error: 'bad url' };
      if (lt.getLastRow() > MAX_LINKS) return { ok: false, error: 'full' };
      var id = 'p-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
      lt.appendRow([id, name, title, url, new Date()]);
      return { ok: true, people: people_() };
    }

    // dellink
    var lid = String(p.id || '');
    var ld = lt.getDataRange().getValues();
    for (var j = 1; j < ld.length; j++) {
      if (String(ld[j][0]) === lid && String(ld[j][1]) === name) { lt.deleteRow(j + 1); break; }
    }
    return { ok: true, people: people_() };
  } finally {
    lock.releaseLock();
  }
}
