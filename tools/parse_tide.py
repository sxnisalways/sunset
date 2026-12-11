#!/usr/bin/env python3
"""Parse Royal Thai Navy Hydrographic Dept 'tide event' PDF (Ko Si Chang, high/low times)
into JSON. Usage: parse_tide.py in.pdf out.json YEAR
Position-based (pdfplumber); validates and exits non-zero on any anomaly."""
import sys, re, json, calendar, pdfplumber
pdf, out, year = sys.argv[1], sys.argv[2], int(sys.argv[3])
TIME=re.compile(r'^\d{4}$'); HT=re.compile(r'^\d\.\d\d$'); DAY=re.compile(r'^\d{1,2}$')
months={}  # m -> day -> [(hhmm,h)]
problems=[]
with pdfplumber.open(pdf) as P:
    for pi,page in enumerate(P.pages):
        W=page.extract_words(keep_blank_chars=False,use_text_flow=False)
        # header words: เวลา appear 6 times on header row -> group x anchors
        # find 'TIME' tokens (English header) : 6 per page
        T=sorted([w for w in W if w['text']=='TIME'],key=lambda w:w['x0'])
        if len(T)!=6: problems.append(f'page{pi+1}: TIME headers={len(T)}'); continue
        # month labels: English names on the header row
        names=[m.upper() for m in calendar.month_name if m]
        ML=sorted([w for w in W if w['text'].upper() in names],key=lambda w:w['x0'])
        if len(ML)!=3: problems.append(f'page{pi+1}: month labels={len(ML)}'); continue
        mons=[names.index(w['text'].upper())+1 for w in ML]
        top0=T[0]['bottom']
        body=[w for w in W if w['top']>top0+1 and w['top']<800]
        xs=[t['x0'] for t in T]
        # group boundaries: midpoints between TIME anchors
        bounds=[(xs[i]+xs[i+1])/2 for i in range(5)]
        def grp(x):
            return sum(x>b for b in bounds)
        # day-number tokens: leftmost token in each group region within ~35pt left of the TIME x
        days=[]  # (group, top, dayno)
        for w in body:
            g=grp(w['x0'])
            if DAY.match(w['text']) and w['x0']<xs[g]-8 and 1<=int(w['text'])<=31:
                days.append((g,w['top'],int(w['text'])))
        # events
        ev=[]
        for i,w in enumerate(body):
            if TIME.match(w['text']):
                g=grp(w['x0'])
                if w['x0']<xs[g]-8: continue
                h=[v for v in body if HT.match(v['text']) and abs(v['top']-w['top'])<2 and 0<v['x0']-w['x0']<70 and grp(v['x0'])==g]
                if len(h)!=1: problems.append(f'p{pi+1} g{g} time {w["text"]} top {w["top"]:.0f}: heights={len(h)}'); continue
                ev.append((g,w['top'],w['text'],float(h[0]['text'])))
        nev=0
        for g,top,t,h in ev:
            cands=[d for d in days if d[0]==g and d[1]<=top+2]
            if not cands: problems.append(f'p{pi+1} g{g} event {t} no day'); continue
            d=max(cands,key=lambda d:d[1])
            m=mons[g//2]
            months.setdefault(m,{}).setdefault(d[2],[]).append((t,h)); nev+=1
        print(f'page{pi+1}: months={mons} days={len(days)} events={nev}',file=sys.stderr)
# validation
res={}
for m in range(1,13):
    nd=calendar.monthrange(year,m)[1]
    md=months.get(m,{})
    for d in range(1,nd+1):
        evs=sorted(md.get(d,[]))
        if not evs: problems.append(f'{year}-{m:02d}-{d:02d}: no events'); continue
        if len(evs)>4: problems.append(f'{year}-{m:02d}-{d:02d}: {len(evs)} events')
        for t,h in evs:
            if int(t[:2])>23 or int(t[2:])>59: problems.append(f'bad time {m}/{d} {t}')
            if not 0<=h<=5: problems.append(f'bad ht {m}/{d} {t} {h}')
        res[f'{year}-{m:02d}-{d:02d}']=[[f'{t[:2]}:{t[2:]}',h] for t,h in evs]
    extra=[d for d in md if d>nd]
    if extra: problems.append(f'month {m} extra days {extra}')
json.dump({'station':'Ko Si Chang','year':year,'tz':'Asia/Bangkok','unit':'m above lowest low water','source':'Hydrographic Dept, Royal Thai Navy','events':res},open(out,'w'),ensure_ascii=False,separators=(',',':'))
print('days',len(res),'events',sum(len(v) for v in res.values()),file=sys.stderr)
print('PROBLEMS',len(problems),file=sys.stderr)
for p in problems[:40]: print(' ',p,file=sys.stderr)
sys.exit(1 if problems else 0)
