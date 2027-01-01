"""Check the canonical CSV's exact values and the import's identity/fallback policy."""
import json,subprocess
from pathlib import Path
from import_draft_xi_neon27 import ROOT,SRC,KEYS,RAW,ROLES,MIN_SECONDARY,norm,load,status,role_ratings,club_name,team_name_conflict
from openpyxl import load_workbook

def raw(s): return json.loads(s.split('const RAW = ',1)[1].split('\n];',1)[0]+']')
source=load(SRC)
players=raw((ROOT/'draft-xi/data/havuz-neon.mjs').read_text())
assert len(players)==len(source)==len({p[0] for p in players})
old=raw(subprocess.check_output(['git','show','HEAD:draft-xi/data/havuz-neon.mjs'],cwd=ROOT).decode())
old={p[0]:p for p in old}
counts={}
master_by_name={}
for q in json.loads((ROOT/'side-games/data/master/transfermarkt-players.json').read_text()):
    master_by_name.setdefault(norm(q['name']),[]).append(q)
for p in players:
    r=source[norm(p[1])]
    gk=p[2]==['GK']
    st=status(r,gk)
    assert p[0]==r['NeonXI_ID'] and p[15]==r['NeonXI_ID'] and p[1]==r['Oyuncu_Adi'] and p[16]==st
    old_id=p[19] if p[19] in old else p[0]
    counts[st]=counts.get(st,0)+1
    if st=='neon27':
        assert p[11]==[int(r[k]) for k in KEYS[:14]],p[1]
        if gk:assert p[12]==[int(r[k]) for k in KEYS[14:]],p[1]
        assert p[17]==[int(r[k]) if r[k] else None for k in RAW] and p[20]==[int(r[k]) for k in KEYS],p[1]
        if not gk and r['Ana_Pozisyon']:
            ratings=role_ratings(r);primary=ROLES[r['Ana_Pozisyon']]
            secondary=sorted((q for q in ratings if q!=primary and q!='GK' and ratings[q]>=MIN_SECONDARY),key=lambda q:(-ratings[q],q))
            assert p[2]==[primary,*secondary] and p[18]==ratings,p[1]
    else:
        assert p[17] is None and p[18]=={} and p[20] is None,p[1]
        if old_id in old:assert p[11:13]==old[old_id][11:13],p[1]
    if old_id in old:
        assert p[3:7]==old[old_id][3:7] and p[10]==old[old_id][10],p[1]
    conflict=(r['Kaleci_Mi'] in ('Evet','Hayır') and (r['Kaleci_Mi']=='Evet')!=gk) or (r['Pozisyon'] and (r['Pozisyon']=='Goalkeeper')!=gk)
    if old_id in old and team_name_conflict(r,old[old_id][7],old_id,master_by_name):conflict=True
    cur=r['Aktif_Takim'].strip()
    desired=club_name(cur) if cur and ',' not in cur and ';' not in cur and not conflict else None
    if desired:assert p[7]==desired,p[1]
    elif old_id in old:assert p[7]==old[old_id][7],p[1]
    former=list(dict.fromkeys(x for x in (club_name(x) for x in r['Eski_A_Takimlar'].split(';')) if x and x!=p[7])) if not conflict else []
    if former:assert p[9]==former,p[1]
    elif old_id in old:assert p[9]==old[old_id][9],p[1]
print('NEON27 exact source and fallback checks:',counts)
