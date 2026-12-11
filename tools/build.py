#!/usr/bin/env python3
"""Re-embed tide JSON + src/sun.js + src/app.js into index.html (single-file output)."""
import json
s=open('index.html').read()
i=s.index('<script id="tide-data"'); j=s.rindex('</script>')+9
h27=json.load(open('data/tide2027.json'))['hourly']
hv=[x for k in sorted(h27) for x in h27[k]]
t26=json.load(open('data/tide2026.json')); t27=json.load(open('data/tide2027_events.json'))
ev={**t26['events'],**t27['events']}
tj=json.dumps({'years':[2026,2027],'est':{'2027':True},'hourly':{'start':'2027-01-01','v':hv},'events':ev},ensure_ascii=False,separators=(',',':'))
sun=open('src/sun.js').read().split("if (typeof module")[0]+'\n'+open('src/moon.js').read().split("if (typeof module")[0]
app=open('src/app.js').read()
open('index.html','w').write(s[:i]+'<script id="tide-data" type="application/json">'+tj+'</script>\n<script>\n'+sun+'\n</script>\n<script>\n'+app+'</script>'+s[j:])
