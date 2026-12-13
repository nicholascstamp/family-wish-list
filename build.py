"""Builds index.html from a person's gift file (nick.json).
To add another family member later: copy nick.json to their name, edit it,
and run: python3 build.py nick.json index.html"""
import json, re, sys, html
args = [a for a in sys.argv[1:] if not a.startswith('--')]
TEST = '--test' in sys.argv  # test copy: lives in /test/, demo marks if no script URL yet
src = args[0] if len(args) > 0 else 'nick.json'
out = args[1] if len(args) > 1 else 'index.html'
D = json.load(open(src))
MARKS = (D.get('marks_url') or '').strip()  # Apps Script web app URL for bought marks
MARKS_ON = bool(MARKS) or TEST
pre = '../' if TEST else ''
gid = lambda x: re.sub('[^a-z0-9]+', '-', (x['brand'] + ' ' + x['name']).lower()).strip('-')[:80]
e = lambda s: html.escape(s, quote=True)
def num(p):
    m = re.search(r'[\d,]+(?:\.\d+)?', p or '')
    if not m or not re.match(r'^[$£]', p.strip()): return None
    v = float(m.group().replace(',', ''))
    return v * 1.27 if p.strip().startswith('£') else v
def band(v):
    if v is None: return 'any'
    return 'low' if v < 50 else ('mid' if v <= 150 else 'high')
nav, body, total = [], [], 0
for s in D['sections']:
    items = sorted(s['items'], key=lambda x: (num(x['price']) is None, num(x['price']) or 0))
    total += len(items)
    nav.append(f'<a href="#{s["id"]}">{s["title"]}</a>')
    cards = []
    for x in items:
        v = num(x['price'])
        img = x.get('img') or ''
        if img.startswith('img/'): img = pre + img
        tile = f'<div class="tile">{e(x["brand"])}</div>'
        if img:
            pic = f'<img src="{e(img)}" alt="{e(x["name"])}" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML=this.nextElementSibling.outerHTML">' \
                  f'<template>{tile}</template>'
            pic = f'<img src="{e(img)}" alt="{e(x["name"])}" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(\'div\'),{{className:\'tile\',textContent:this.dataset.b}}))" data-b="{e(x["brand"])}">'
        else:
            pic = tile
        if x['price'] == 'Check site':
            approx = f' <span class="approx">about {e(x["approx"])}</span>' if x.get('approx') else ''
            price = f'<div class="price chk">Check site{approx}</div>'
        else:
            price = f'<div class="price">{e(x["price"])}</div>'
        flag = '<span class="tag">CHECK PRICE</span>' if x.get('check') and x['price'] != 'Check site' else ''
        cards.append(f'''<a class="card" data-id="{gid(x)}" data-band="{band(v)}" href="{e(x["url"])}" target="_blank" rel="noopener">
<div class="imgbox">{pic}</div>
<div class="body"><div class="brand">{e(x["brand"])}</div><div class="name">{e(x["name"])}{flag}</div>
<div class="why">{e(x["note"])}</div><div class="row">{price}<span class="buy">View</span></div></div></a>''')
    body.append(f'<section id="{s["id"]}"><h2>{s["title"]} <span class="count">{len(items)}</span></h2><p class="note">{e(html.unescape(s["blurb"]))}</p><div class="grid">{"".join(cards)}</div></section>')

MARKS_JS = r'''<script>
(function(){
 var URL_ = __URL__, LS = window.localStorage, q = location.search;
 // Nick's own phone: open the page once with ?nick to hide marks there (?family shows them again)
 try { if (/[?&]nick\b/.test(q)) LS.setItem('giftHideMarks','1'); if (/[?&]family\b/.test(q)) LS.removeItem('giftHideMarks'); } catch(e) {}
 if (LS && LS.getItem('giftHideMarks')) return;
 document.body.classList.add('marks-on');
 function codes(){ try { return JSON.parse(LS.getItem('giftCodes') || '{}'); } catch(e) { return {}; } }
 function saveCodes(c){ try { LS.setItem('giftCodes', JSON.stringify(c)); } catch(e) {} }
 function newCode(){ var a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, function(b){ return ('0'+b.toString(16)).slice(-2); }).join(''); }
 function api(action, item, code){
  if (!URL_) { // demo mode for the test copy
   var t = JSON.parse(LS.getItem('giftDemo') || '[]');
   if (action === 'mark' && t.indexOf(item) < 0) t.push(item);
   if (action === 'undo') t = t.filter(function(x){ return x !== item; });
   LS.setItem('giftDemo', JSON.stringify(t));
   return Promise.resolve({ ok: true, mine: action === 'mark', taken: t });
  }
  var u = URL_ + '?action=' + action + (item ? '&item=' + encodeURIComponent(item) + '&code=' + code : '') + '&t=' + Date.now();
  return fetch(u).then(function(r){ return r.json(); });
 }
 var cards = Array.prototype.slice.call(document.querySelectorAll('.card[data-id]'));
 cards.forEach(function(c){
  var b = document.createElement('button'); b.className = 'mark'; b.type = 'button'; b.textContent = 'Mark as bought';
  c.querySelector('.body').appendChild(b);
  b.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); tap(c, b); });
 });
 function paint(taken){
  var mine = codes();
  cards.forEach(function(c){
   var id = c.dataset.id, t = taken.indexOf(id) >= 0, b = c.querySelector('.mark');
   c.classList.toggle('taken', t);
   b.dataset.state = t ? (mine[id] ? 'mine' : 'taken') : 'open';
   b.textContent = t ? (mine[id] ? 'You marked this. Undo' : 'Someone’s getting this') : 'Mark as bought';
   b.disabled = t && !mine[id];
  });
 }
 function load(){ api('list').then(function(r){ if (r && r.taken) paint(r.taken); }).catch(function(){}); }
 function tap(c, b){
  var id = c.dataset.id, name = c.querySelector('.name').childNodes[0].textContent, mine = codes();
  if (b.dataset.state === 'mine') {
   if (!confirm('Undo your mark on “' + name + '”? Everyone will see it as open again.')) return;
   b.disabled = true;
   api('undo', id, mine[id]).then(function(r){
    if (r.ok) { delete mine[id]; saveCodes(mine); } else alert('That didn’t work. Try again in a moment.');
    if (r.taken) paint(r.taken); else load();
   }).catch(function(){ alert('That didn’t save. Check your connection and try again.'); load(); });
   return;
  }
  if (!confirm('Mark “' + name + '” as bought? Everyone will see it’s taken. Only this phone can undo it.')) return;
  var code = newCode(); b.disabled = true; b.textContent = 'Saving…';
  api('mark', id, code).then(function(r){
   if (r.ok && r.mine) { mine[id] = code; saveCodes(mine); }
   else if (r.taken_already) alert('Someone just marked this one as bought, so it’s taken.');
   else alert('That didn’t save. Try again in a moment.');
   if (r.taken) paint(r.taken); else load();
  }).catch(function(){ alert('That didn’t save. Check your connection and try again.'); load(); });
 }
 load();
 document.addEventListener('visibilitychange', function(){ if (!document.hidden) load(); });
})();
</script>'''

page = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{e(D["title"])}</title>
<style>
*{{margin:0;padding:0;box-sizing:border-box}}
html{{scroll-behavior:smooth;scroll-padding-top:112px}}
body{{background:#0e0e10;color:#f2f2f4;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}}
.wrap{{max-width:1120px;margin:0 auto;padding:28px 16px 64px}}
header{{text-align:center;padding:16px 0 4px}}
header h1{{font-size:36px;font-weight:800;letter-spacing:-.5px}}
header h1 .tree{{color:#e5484d}}
header p.sub{{color:#b9b9c0;margin-top:10px;font-size:15.5px;line-height:1.5}}
.sizes{{display:inline-block;margin-top:14px;padding:8px 16px;border:1px solid #2c2c31;border-radius:999px;color:#d8d8de;font-size:13.5px;background:#17171a}}
.bar{{position:sticky;top:0;z-index:5;background:rgba(14,14,16,.94);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);margin:20px -16px 0;padding:10px 16px 8px;border-bottom:1px solid #222}}
.jump,.filters{{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}}
.jump::-webkit-scrollbar,.filters::-webkit-scrollbar{{display:none}}
.jump a,.filters button{{flex:none;padding:7px 13px;border-radius:999px;background:#1b1b1f;border:1px solid #2c2c31;font-size:13.5px;color:#e8e8ec;text-decoration:none;white-space:nowrap;font-family:inherit;cursor:pointer}}
.filters{{margin-top:8px}}
.filters span{{flex:none;align-self:center;color:#8a8a93;font-size:12.5px;margin-right:2px}}
.filters button.on{{background:#f2f2f4;color:#111;border-color:#f2f2f4;font-weight:700}}
h2{{font-size:22px;font-weight:750;margin:36px 0 4px}}
h2 .count{{font-size:13px;color:#8a8a93;font-weight:600;margin-left:6px}}
p.note{{color:#9a9aa3;font-size:14px;line-height:1.45;margin-bottom:14px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}}
.card{{background:#17171a;border:1px solid #26262b;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;color:inherit;text-decoration:none}}
.card:hover{{border-color:#3a3a42}}
.imgbox{{background:#fff;aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;overflow:hidden}}
.imgbox img{{width:100%;height:100%;object-fit:contain;display:block}}
.tile{{width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-align:center;padding:12px;background:linear-gradient(135deg,#202026,#121215);color:#d8d8de;font-weight:800;font-size:18px;letter-spacing:.5px}}
.body{{padding:12px 14px 14px;display:flex;flex-direction:column;gap:5px;flex:1}}
.brand{{font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#9a9aa3;font-weight:700}}
.name{{font-size:15px;font-weight:650;line-height:1.35}}
.why{{font-size:13px;color:#b9b9c0;line-height:1.45;flex:1}}
.row{{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}}
.price{{font-size:17px;font-weight:750}}
.price.chk{{font-size:13px;color:#ffb224;font-weight:700}}
.approx{{display:block;color:#8a8a93;font-weight:500;font-size:12px}}
.buy{{background:#f2f2f4;color:#111;font-size:13px;font-weight:700;padding:7px 13px;border-radius:999px;flex:none}}
.tag{{display:inline-block;font-size:10.5px;font-weight:700;color:#ffb224;border:1px solid #4d3a08;background:#2a2003;padding:1px 7px;border-radius:999px;margin-left:6px;vertical-align:2px}}
.hide{{display:none!important}}
section.empty{{display:none}}
.imgbox{{position:relative}}
.mark{{margin-top:8px;width:100%;padding:8px 10px;border-radius:10px;border:1px solid #3a3a42;background:#1f1f24;color:#e8e8ec;font:inherit;font-size:13px;font-weight:650;cursor:pointer}}
.mark:disabled{{opacity:.6}}
.taken .imgbox img,.taken .imgbox .tile,.taken .brand,.taken .name,.taken .why,.taken .price{{opacity:.38}}
.taken .imgbox::after{{content:"Taken";position:absolute;top:10px;left:10px;background:#e5484d;color:#fff;font-size:12px;font-weight:800;letter-spacing:.4px;padding:4px 10px;border-radius:999px}}
.taken .buy{{background:#2a2a30;color:#8a8a93}}
.taken .mark{{background:transparent;border-color:#2c2c31;color:#9a9aa3}}
.marknote{{display:none;margin-top:12px;color:#b9b9c0;font-size:13.5px;line-height:1.5}}
.marks-on .marknote{{display:block}}
.testbar{{background:#2a2003;border:1px solid #4d3a08;color:#ffb224;font-size:13px;padding:8px 12px;border-radius:10px;margin-bottom:12px;text-align:center}}
footer{{margin-top:48px;text-align:center;color:#77777f;font-size:13px;line-height:1.6}}
@media (max-width:520px){{
 header h1{{font-size:28px}}
 .grid{{grid-template-columns:1fr 1fr;gap:10px}}
 .body{{padding:10px 11px 12px}}
 .name{{font-size:13.5px}} .why{{font-size:12px}} .price{{font-size:15px}}
 .buy{{padding:6px 10px;font-size:12px}}
 .tile{{font-size:15px}}
}}
</style>
</head>
<body>
<div class="wrap">
{'<div class="testbar">Test copy of the page. ' + ('Bought marks save to the shared Sheet.' if MARKS else 'Demo mode: marks only save on this phone until the Google script is set up.') + '</div>' if TEST else ''}
<header>
<h1>{e(D["title"])} <span class="tree">🎄</span></h1>
<p class="sub">{total} ideas, sorted by category and cheapest first. Tap any card to go straight to the product, then pick the size shown.</p>
<div class="sizes">{e(D["sizes"])}</div>
<p class="marknote">Buying something? Tap “Mark as bought” on it so nobody doubles up. Taken gifts turn grey for everyone.</p>
</header>
<div class="bar">
<nav class="jump">{"".join(nav)}</nav>
<div class="filters"><span>Price</span><button class="on" data-f="all">All</button><button data-f="low">Under $50</button><button data-f="mid">$50 to $150</button><button data-f="high">Over $150</button></div>
</div>
{"".join(body)}
<footer>Prices were checked on each store’s site on December 8 and 9, 2026 and can change. “Check site” means the store wouldn’t show me a price I could trust.<br>Chrome Hearts eyewear or jewelry is always a yes too, it just moves through resale, so ask me first on that one.<br>Merry Christmas 🎄</footer>
</div>
<script>
document.querySelectorAll('.filters button').forEach(b=>b.onclick=()=>{{
 document.querySelectorAll('.filters button').forEach(x=>x.classList.toggle('on',x===b));
 const f=b.dataset.f;
 document.querySelectorAll('.card').forEach(c=>c.classList.toggle('hide',f!=='all'&&c.dataset.band!==f));
 document.querySelectorAll('section').forEach(s=>s.classList.toggle('empty',!s.querySelector('.card:not(.hide)')));
}});
</script>
{MARKS_JS.replace('__URL__', json.dumps(MARKS)) if MARKS_ON else ''}
</body>
</html>
'''
open(out, 'w').write(page)
print('wrote', out, total, 'items')
