"""Compile the user-supplied career snapshot into minimal, scoped runtime facts.
No raw CSV, photos, club paths or national-team guesses are published."""
import argparse
import json
from collections import Counter
from pathlib import Path
from reconcile_career import load, number, day

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'side-games/data/master/career-v1'
FIELDS = ('Mac','Gol','Asist','Sari_Kart','Kirmizi_Kart','Boy_cm','Kilo_kg')
KEYS = ('club_all_appearances','club_all_goals','club_all_assists',
        'club_all_yellow_cards','club_all_red_cards','height_cm','weight_kg')

def compile_rows(players, sources, master):
    index = {p['id']: p for p in master}
    counts = Counter()
    rows = []
    for pid, p in sorted(players.items()):
        m = index.get(pid)
        if not m or not p['Dogum_Tarihi'] or m.get('birth_date') != p['Dogum_Tarihi']:
            counts['identity_review'] += 1
            continue
        # A+B aggregate cannot be interpreted as a measured total. Recover raw A.
        raw = sources.get(pid, {})
        if raw:
            a = raw.get('A')
            if not a or day(p['Guncelleme_Tarihi']) != a['date']:
                counts['source_review'] += 1
                continue
            vals = [a.get(k) for k in FIELDS]
            # B may omit seasons; C is an older archive; D excludes cups. None
            # can replace or be averaged into A's full-competition measurement.
            counts['multi_source_compared'] += 1
        elif p['Kaynak'] == 'A (canli)':
            vals = [number(p[k], k) for k in FIELDS]
            counts['single_source'] += 1
        else:
            counts['source_review'] += 1
            continue
        # Zero total matches is ambiguous (no covered career vs genuine zero).
        # Exclude the five counting fields rather than invent a zero career.
        if not vals[0] or any(v is not None and v < 0 for v in vals[:5]):
            vals[:5] = [None]*5
            counts['no_covered_matches'] += 1
        if vals[5] is not None and not 140 <= vals[5] <= 220:
            vals[5] = None
        if vals[6] is not None and not 35 <= vals[6] <= 160:
            vals[6] = None
        if any(v is not None for v in vals):
            # Record per-field agreement, disagreement or missing comparison.
            # These are observations, NOT independent verification.
            quality = ''.join(
                'n' if v is None else
                'd' if any(code in 'BC' and data.get(k) not in (None,v) for code,data in raw.items()) else
                'a' if any(code in 'BC' and data.get(k)==v for code,data in raw.items()) else 's'
                for k,v in zip(FIELDS,vals))
            rows.append([pid,p['Dogum_Tarihi'],*vals,quality])
    return rows,dict(counts)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--pool',type=Path,required=True)
    ap.add_argument('--evidence',type=Path,required=True)
    ap.add_argument('--master',type=Path,default=ROOT/'side-games/data/master/transfermarkt-players.json')
    ap.add_argument('--out',type=Path,default=OUT)
    args=ap.parse_args()
    players,sources=load(args.pool,args.evidence)
    rows,counts=compile_rows(players,sources,json.loads(args.master.read_text()))
    args.out.mkdir(parents=True,exist_ok=True)
    parts=[]
    for i in range(0,len(rows),3000):
        name=f'part-{i//3000:02}.json'
        (args.out/name).write_text(json.dumps(rows[i:i+3000],separators=(',',':'))+'\n')
        parts.append(name)
    manifest=dict(version=1,as_of=max(p['Guncelleme_Tarihi'] for p in players.values()),
                  scope='all reported club competitions; national team excluded',
                  source='user-supplied A; B/C comparison, D partial only',keys=list(KEYS),
                  count=len(rows),counts=counts,parts=parts)
    (args.out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print(json.dumps(manifest,indent=2))
if __name__=='__main__':
    main()
