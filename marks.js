<script>
(function(){
 var URL_ = __URL__, LS = window.localStorage, q = location.search;
 // Nick's own phone: open the page once with ?nick to hide marks there (?family shows them again)
 try { if (/[?&]nick\b/.test(q)) LS.setItem('giftHideMarks','1'); if (/[?&]family\b/.test(q)) LS.removeItem('giftHideMarks'); } catch(e) {}
 var HIDE = !!(LS && LS.getItem('giftHideMarks'));
 if (!HIDE) document.body.classList.add('marks-on');
 function get(k, d){ try { return JSON.parse(LS.getItem(k) || d); } catch(e) { return JSON.parse(d); } }
 function put(k, v){ try { LS.setItem(k, JSON.stringify(v)); } catch(e) {} }
 function codes(){ return get('giftCodes', '{}'); }
 function saveCodes(c){ put('giftCodes', c); }
 function me(){ try { return LS.getItem('giftMe') || ''; } catch(e) { return ''; } }
 function newCode(){ var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, function(b){ return ('0'+b.toString(16)).slice(-2); }).join(''); }
 var pins = {}; // PINs typed this visit, kept in memory only

 function demo(action, p){
  var t = get('giftDemo', '[]'), ppl = get('giftDemoPeople', '[]'), item = p.item;
  if (action === 'mark' && t.indexOf(item) < 0) t.push(item);
  if (action === 'undo') t = t.filter(function(x){ return x !== item; });
  put('giftDemo', t);
  var out = { ok: true, mine: action === 'mark', taken: t };
  var who = ppl.filter(function(x){ return p.name && x.name.toLowerCase() === p.name.toLowerCase(); })[0];
  if (action === 'addperson') { if (who) return { ok: false, error: 'exists' }; ppl.push({ name: p.name, pin: p.pin, links: [] }); }
  if (action === 'addlink' || action === 'dellink') {
   if (!who) return { ok: false, error: 'no person' };
   if (who.pin !== p.pin) return { ok: false, error: 'wrong pin' };
   if (action === 'addlink') who.links.push({ id: 'p-' + newCode().slice(0, 16), title: p.title, url: p.url });
   else who.links = who.links.filter(function(l){ return l.id !== p.id; });
  }
  put('giftDemoPeople', ppl);
  out.people = ppl.map(function(x){ return { name: x.name, links: x.links }; });
  return out;
 }
 function api(action, p){
  p = p || {};
  if (!URL_) return Promise.resolve(demo(action, p));
  var u = URL_ + '?action=' + action;
  Object.keys(p).forEach(function(k){ u += '&' + k + '=' + encodeURIComponent(p[k]); });
  return fetch(u + '&t=' + Date.now()).then(function(r){ return r.json(); });
 }

 /* ---------- bought marks ---------- */
 function wire(c){
  if (HIDE || c.querySelector('.mark')) return;
  var b = document.createElement('button'); b.className = 'mark'; b.type = 'button'; b.textContent = 'Mark as bought';
  c.querySelector('.body').appendChild(b);
  b.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); tap(c, b); });
 }
 Array.prototype.forEach.call(document.querySelectorAll('.card[data-id]'), wire);
 var lastTaken = [];
 function paint(taken){
  lastTaken = taken;
  if (HIDE) return;
  var mine = codes(), self = me().toLowerCase();
  Array.prototype.forEach.call(document.querySelectorAll('.card[data-id]'), function(c){
   var id = c.dataset.id, b = c.querySelector('.mark');
   var own = c.dataset.owner && c.dataset.owner.toLowerCase() === self; // your own list: no spoilers
   var t = !own && taken.indexOf(id) >= 0;
   if (b) b.classList.toggle('hide', !!own);
   if (t && !c.classList.contains('taken')) { c.classList.add('pop'); setTimeout(function(){ c.classList.remove('pop'); }, 500); }
   c.classList.toggle('taken', t);
   if (!b) return;
   b.dataset.state = t ? (mine[id] ? 'mine' : 'taken') : 'open';
   b.textContent = t ? (mine[id] ? 'You marked this. Undo' : 'Someone’s getting this') : 'Mark as bought';
   b.disabled = t && !mine[id];
  });
 }
 function tap(c, b){
  var id = c.dataset.id, name = c.querySelector('.name').childNodes[0].textContent, mine = codes();
  if (b.dataset.state === 'mine') {
   if (!confirm('Undo your mark on “' + name + '”? Everyone will see it as open again.')) return;
   b.disabled = true;
   api('undo', { item: id, code: mine[id] }).then(function(r){
    if (r.ok) { delete mine[id]; saveCodes(mine); } else alert('That didn’t work. Try again in a moment.');
    if (r.taken) paint(r.taken); else load();
   }).catch(function(){ alert('That didn’t save. Check your connection and try again.'); load(); });
   return;
  }
  if (!confirm('Mark “' + name + '” as bought? Everyone will see it’s taken, but not who took it. Only this phone can undo it.')) return;
  var code = newCode(); b.disabled = true; b.textContent = 'Saving…';
  api('mark', { item: id, code: code }).then(function(r){
   if (r.ok && r.mine) { mine[id] = code; saveCodes(mine); }
   else if (r.taken_already) alert('Someone just marked this one as bought, so it’s taken.');
   else alert('That didn’t save. Try again in a moment.');
   if (r.taken) paint(r.taken); else load();
  }).catch(function(){ alert('That didn’t save. Check your connection and try again.'); load(); });
 }

 /* ---------- everyone else's lists ---------- */
 var box = document.getElementById('people'), lastPeople = '';
 function el(tag, cls, text){ var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; }
 function errText(r){
  return ({ 'wrong pin': 'That PIN doesn’t match this list.', locked: 'Too many wrong PINs. Try again in 15 minutes.', exists: 'There’s already a list with that name. Tap Edit on it instead.',
   'bad name': 'Use letters only for the name, up to 30.', 'bad pin': 'Pick a PIN of 4 to 8 numbers.', 'bad url': 'Paste a full link that starts with https://', 'bad title': 'Add a short name for the gift.', full: 'The list is full.' })[r && r.error] || 'That didn’t save. Try again in a moment.';
 }
 function renderPeople(list, force){
  if (!box) return;
  var s = JSON.stringify(list || []);
  if (!force && (s === lastPeople || box.contains(document.activeElement))) return;
  lastPeople = s; box.textContent = '';
  (list || []).forEach(function(p){
   var wrap = el('div', 'person fade'), head = el('div', 'phead');
   head.appendChild(el('h3', '', p.name + '’s list'));
   var edit = el('button', 'ghost', pins[p.name] ? 'Done' : 'Edit'); edit.type = 'button';
   head.appendChild(edit); wrap.appendChild(head);
   var grid = el('div', 'grid pgrid');
   if (!p.links.length) grid.appendChild(el('p', 'note', 'Nothing on this list yet.'));
   p.links.forEach(function(l){
    var c = el('div', 'card pcard'); c.dataset.id = l.id; c.dataset.owner = p.name;
    var body = el('div', 'body'), nm = el('div', 'name'); nm.appendChild(document.createTextNode(l.title));
    body.appendChild(nm);
    var row = el('div', 'row');
    if (/^https:\/\//.test(l.url)) { var a = el('a', 'buy', 'View'); a.href = l.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; row.appendChild(a); }
    else row.appendChild(el('span', 'why', 'No link, ask ' + p.name));
    if (pins[p.name]) { var x = el('button', 'ghost', 'Remove'); x.type = 'button'; x.onclick = function(){
      if (!confirm('Remove “' + l.title + '” from your list?')) return;
      api('dellink', { name: p.name, pin: pins[p.name], id: l.id }).then(function(r){ if (!r.ok) alert(errText(r)); if (r.people) renderPeople(r.people, true); paint(lastTaken); });
     }; row.appendChild(x); }
    body.appendChild(row); c.appendChild(body); grid.appendChild(c); wire(c);
   });
   wrap.appendChild(grid);
   if (pins[p.name]) {
    var f = el('form', 'addform');
    var t = el('input'); t.placeholder = 'Gift name'; t.maxLength = 80; t.required = true;
    var u = el('input'); u.placeholder = 'Link (optional)'; u.type = 'url'; u.inputMode = 'url';
    var go = el('button', 'mark', 'Add to my list'); go.type = 'submit';
    f.appendChild(t); f.appendChild(u); f.appendChild(go);
    f.onsubmit = function(ev){ ev.preventDefault(); go.disabled = true;
     api('addlink', { name: p.name, pin: pins[p.name], title: t.value, url: u.value.trim() }).then(function(r){
      go.disabled = false; if (!r.ok) return alert(errText(r)); renderPeople(r.people, true); paint(lastTaken);
     }).catch(function(){ go.disabled = false; alert(errText()); });
    };
    wrap.appendChild(f);
   }
   edit.onclick = function(){
    if (pins[p.name]) { delete pins[p.name]; return renderPeople(JSON.parse(lastPeople), true); }
    var pin = prompt('Enter the PIN for ' + p.name + '’s list');
    if (!pin) return;
    // check the PIN with a harmless remove of nothing
    api('dellink', { name: p.name, pin: pin, id: 'p-none' }).then(function(r){
     if (!r.ok) return alert(errText(r));
     pins[p.name] = pin; try { LS.setItem('giftMe', p.name); } catch(e) {}
     renderPeople(r.people, true); paint(lastTaken);
    }).catch(function(){ alert(errText()); });
   };
   box.appendChild(wrap);
  });
  paint(lastTaken);
  if (window.giftReveal) window.giftReveal();
 }
 var add = document.getElementById('addme');
 if (add) add.onclick = function(){
  var name = (prompt('Your first name, as family knows you') || '').trim();
  if (!name) return;
  var pin = prompt('Pick a PIN of 4 to 8 numbers. You’ll need it to change your list.');
  if (!pin) return;
  api('addperson', { name: name, pin: pin }).then(function(r){
   if (!r.ok) return alert(errText(r));
   pins[name] = pin; try { LS.setItem('giftMe', name); } catch(e) {}
   renderPeople(r.people, true); paint(lastTaken);
   var last = box.lastElementChild; if (last) last.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }).catch(function(){ alert(errText()); });
 };

 function load(){ api('list').then(function(r){ if (!r) return; if (r.people) renderPeople(r.people); if (r.taken) paint(r.taken); }).catch(function(){}); }
 load();
 document.addEventListener('visibilitychange', function(){ if (!document.hidden) load(); });

})();
</script>
