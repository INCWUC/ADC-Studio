"""Generate a compact local data file from the public ADC Survey workbook."""
from pathlib import Path
import sys, json, re
from openpyxl import load_workbook

def clean(x):
    return " ".join(str(x or "").split())
def num(x):
    return float("%.8g"%x) if isinstance(x,(float,int)) else None

rows=[]
w=load_workbook(sys.argv[1], data_only=True, read_only=True)
for venue in ["ISSCC","VLSI"]:
    for r in list(w[venue].values)[1:]:
        if not (num(r[0]) and clean(r[5])): continue
        doi=clean(r[8]).strip()
        if not re.fullmatch(r'10\.\d+/.+',doi): doi=""
        rows.append(dict(venue=venue,year=int(r[0]),id=clean(r[1]),arch=clean(r[3]),
                         title=clean(r[5]),authors=clean(r[7]),doi=doi,
                         sndr=num(r[18]),lf=num(r[16]),power=num(r[24]),fs=num(r[25]),osr=num(r[26]),
                         bw=(num(r[27])/2 if num(r[27]) else None),walden=None if r[31]==1e10 else num(r[31]),schreier=None if r[33]==1 else num(r[33])))
rows.sort(key=lambda r:-r['year'])
print(len(rows),sum(bool(r['doi']) for r in rows),"DOIs")
Path("data/survey.json").write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
