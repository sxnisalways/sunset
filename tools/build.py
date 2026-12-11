#!/usr/bin/env python3
"""Re-embed tide JSON + src/sun.js + src/moon.js + src/app.js into index.html and stamp sw.js cache hash."""
import hashlib, json, os, re

with open('index.html', encoding='utf-8') as f:
    s = f.read()
i = s.index('<script id="tide-data"')
j = s.rindex('</script>') + 9

with open('data/tide2027.json', encoding='utf-8') as f:
    h27 = json.load(f)['hourly']
hv = [x for k in sorted(h27) for x in h27[k]]
with open('data/tide2026.json', encoding='utf-8') as f:
    t26 = json.load(f)
with open('data/tide2027_events.json', encoding='utf-8') as f:
    t27 = json.load(f)
ev = {**t26['events'], **t27['events']}
tj = json.dumps({'years': [2026, 2027], 'est': {'2027': True}, 'hourly': {'start': '2027-01-01', 'v': hv}, 'events': ev}, ensure_ascii=False, separators=(',', ':'))

with open('src/sun.js', encoding='utf-8') as f:
    sun_js = f.read().split('if (typeof module')[0]
with open('src/moon.js', encoding='utf-8') as f:
    moon_js = f.read().split('if (typeof module')[0]
with open('src/app.js', encoding='utf-8') as f:
    app = f.read()

out = (
    s[:i]
    + '<script id="tide-data" type="application/json">'
    + tj
    + '</script>\n<script>\n'
    + sun_js
    + '\n'
    + moon_js
    + '\n</script>\n<script>\n'
    + app
    + '</script>'
    + s[j:]
)
with open('index.html', 'w', encoding='utf-8') as f:
    f.write(out)

tag = ''
if os.path.exists('sw.js'):
    h = hashlib.sha256(out.encode('utf-8'))
    if os.path.exists('manifest.webmanifest'):
        with open('manifest.webmanifest', 'rb') as mf:
            h.update(mf.read())
    tag = 'bco-' + h.hexdigest()[:8]
    with open('sw.js', encoding='utf-8') as f:
        sw = f.read()
    sw2 = re.sub(r'const CACHE = "bco-[^"]+";', f'const CACHE = "{tag}";', sw, count=1)
    if sw2 != sw:
        with open('sw.js', 'w', encoding='utf-8') as f:
            f.write(sw2)

print(f"Built index.html ({len(out.encode('utf-8')):,} bytes)" + (f" · sw cache {tag}" if tag else ""))
