"""Import the 100-point NEON XI 27 snapshot; use supplied teams first.
Only exact, unique normalized name matches; preserve existing stable IDs.
Missing or goalkeeper/outfield conflicts retain the previous ratings."""
import argparse,csv,json,pathlib,re,unicodedata
from collections import Counter
from openpyxl import load_workbook

ROOT=pathlib.Path(__file__).resolve().parents[1]
BOOK=ROOT/'draft-xi/data/eren-oyuncu-havuzu.xlsx'
SRC=ROOT/'draft-xi/data/ozellik-kaynak/neonxi27.csv'
RAW=['Finishing','Long Shots','Heading','Jumping Reach','Off The Ball','Anticipation','Dribbling','Agility','First Touch','Passing','Technique','Vision','Decisions','Crossing','Tackling','Marking','Positioning','Pace','Acceleration','Strength','Reflexes','Concentration','Aerial Reach','Command of Area','Handling','One on Ones','Rushing Out','Kicking']
KEYS=['fin','lon','hed','posn','dri','ft','sp','lp','cro','vis','tac','mar','pac','str','ref','gpos','ghd','one']
LABEL=dict(zip(KEYS,['Bitiricilik','Uzaktan Şut','Kafa','Pozisyon Alma','Çalım','İlk Dokunuş','Kısa Pas','Uzun Pas','Orta','Vizyon','Top Kapma','Markaj','Hız','Güç','Refleks','Kaleci Pozisyonu','Hava Hakimiyeti','Bire Bir']))
ROLES=dict(zip(['GK','DL','DC','DR','WBL','DM','WBR','ML','MC','MR','AML','AMC','AMR','ST'],['GK','LB','CB','RB','LWB','DM','RWB','LM','CM','RM','LW','AM','RW','ST']))
COLS=['NeonXI_ID','Oyuncu_Adi',*RAW,*KEYS,*['NeonXI27_'+k for k in ROLES],'Ana_Pozisyon','Kaleci_Mi','Pozisyon','Aktif_Takim','Eski_A_Takimlar']
MIN_SECONDARY=85
GROUP={'GK':'Kaleci','CB':'Defans','LB':'Defans','RB':'Defans','LWB':'Defans','RWB':'Defans',
       'DM':'Orta saha','CM':'Orta saha','AM':'Orta saha','LM':'Orta saha','RM':'Orta saha','LW':'Forvet','RW':'Forvet','ST':'Forvet'}
ALIASES=json.loads((ROOT/'draft-xi/data/kulup-adlari.json').read_text())['adlar']
ALIASES['AO FK Zenit Sankt-Peterburg']='Zenit'
ALIASES['Zenit St. Petersburg']='Zenit'
ALIASES['SK Sigma Olomouc, a.s.']='Sigma Olomouc'
ALIASES['SK Sigma Olomouc']='Sigma Olomouc'
IGNORED={'unknown','without club','retired','bilinmiyor','kulüpsüz'}
def club_name(s):
    s=re.sub(r'\s*\((?:\d{4})?(?:\s*-\s*\d{4})?\)\s*$', '', s.strip()).strip()
    if not s or s.lower() in IGNORED: return None
    # Do not silently conflate academy/reserve teams with a senior team.
    if re.search(r'\b(?:U[- ]?\d{2}|Youth|Yth|Reserves|Acad(?:emy)?|II|B)\b$',s,re.I):return None
    return ALIASES.get(s,s)
def club_identity(s):
    s=norm(club_name(s or '') or '')
    s=re.sub(r'[.,]','',s)
    return re.sub(r'^(?:fc|afc|sc) +| +(?:fc|afc|sc)$','',s)
def team_name_conflict(r,oldclub,pid,master_by_name):
    new=club_identity(r['Aktif_Takim'])
    old=club_identity(oldclub)
    if not new or new==old or ',' in r['Aktif_Takim'] or ';' in r['Aktif_Takim']:return False
    candidates=master_by_name.get(norm(r['Oyuncu_Adi']),[])
    def clubs(p):return {club_identity(x) for x in [p.get('current_club') or '',*(p.get('career_clubs') or []),*(p.get('clubs') or [])]}
    # Existing stable TM ID or unique current-club identity must point to a
    # different namesake from the one whose actual career contains the CSV club.
    known=[p for p in candidates if 'tm'+str(p['id'])==pid or club_identity(p.get('current_club'))==old]
    if len(known)!=1:return False
    if new in clubs(known[0]):return False
    return any(p['id']!=known[0]['id'] and p.get('birth_date')!=known[0].get('birth_date') and new in clubs(p) for p in candidates)
def club_leagues(wb,master):
    leagues={}
    for sheet in ('Saha Oyuncuları','Kaleciler'):
        ws=wb[sheet];heads={c.value:i+1 for i,c in enumerate(ws[2]) if c.value is not None}
        for i in range(3,ws.max_row+1):
            c=ws.cell(i,heads['Kulüp']).value;l=ws.cell(i,heads['Lig']).value
            if c and l: leagues.setdefault(c,Counter())[l]+=1
    result={c:vals.most_common(1)[0][0] for c,vals in leagues.items()}
    result['Zenit']='Premier Liga'
    # Resolve leagues of NEW clubs from the project's existing master source;
    # never carry the player's old league over to a different club.
    by_club={}; labels={}
    for p in master:
        c=club_name(p.get('current_club') or '');l=p.get('current_league')
        if c and l:
            by_club.setdefault(c,Counter())[l]+=1
            if c in result:labels.setdefault(l,Counter())[result[c]]+=1
    for c,ls in by_club.items():
        if c in result:continue
        l=ls.most_common(1)[0][0]
        result[c]=labels[l].most_common(1)[0][0] if l in labels else l.replace('-',' ').title()
    return result
def apply_teams(r,is_gk,ws,i,head,leagues,counts,master_by_name):
    # A current club must be one unambiguous team. A comma-list looks like
    # career history, not a date-stamped current assignment.
    conflict=(r['Kaleci_Mi'] in ('Evet','Hayır') and (r['Kaleci_Mi']=='Evet')!=is_gk)
    if r['Pozisyon'] and (r['Pozisyon']=='Goalkeeper')!=is_gk:conflict=True
    current=r['Aktif_Takim'].strip()
    oldclub=ws.cell(i,head['Kulüp']).value
    if team_name_conflict(r,oldclub,str(ws.cell(i,head['ID']).value),master_by_name):conflict=True
    newclub=club_name(current) if current and ',' not in current and ';' not in current and not conflict else None
    if newclub:
        ws.cell(i,head['Kulüp'],newclub)
        ws.cell(i,head['Lig'],leagues.get(newclub,'Diğer'))
        if newclub not in leagues:counts['league_review']+=1
        counts['new_current']+=1
        if newclub!=oldclub:counts['current_changed']+=1
    else:
        counts['old_current_fallback']+=1
        if conflict:counts['club_identity_review']+=1
        elif current:counts['club_ambiguous_review']+=1
    cur=ws.cell(i,head['Kulüp']).value
    former=[club_name(x) for x in r['Eski_A_Takimlar'].split(';')] if not conflict else []
    former=list(dict.fromkeys(x for x in former if x and x!=cur))
    if former:
        oldformer=ws.cell(i,head['Eski Kulüpler']).value
        val=', '.join(former)
        ws.cell(i,head['Eski Kulüpler'],val)
        counts['new_former']+=1
        if val!=str(oldformer or ''):counts['former_changed']+=1
    else:counts['old_former_fallback']+=1

def norm(s): return unicodedata.normalize('NFC',str(s).strip()).casefold()
def value(v,field):
    if v=='':return None
    n=int(v)
    if not 1<=n<=99:raise ValueError((field,v))
    return n

def load(path):
    with open(path,encoding='utf-8-sig',newline='') as f:
        reader=csv.DictReader(f)
        if not set(COLS)<=set(reader.fieldnames or []):raise ValueError('Eksik CSV başlıkları')
        records={}
        ids=set()
        for r in reader:
            k=norm(r['Oyuncu_Adi'])
            if not k or k in records or not re.fullmatch(r'NX_\d{4}',r['NeonXI_ID']) or r['NeonXI_ID'] in ids:raise ValueError('Tekrarlanan kimlik: '+k)
            ids.add(r['NeonXI_ID'])
            for field in RAW+KEYS+['NeonXI27_'+k for k in ROLES]:value(r[field],field)
            records[k]={c:r[c] for c in COLS}
        return records

def status(r,is_gk):
    if any(not r[k] for k in KEYS):return 'legacy_missing'
    if r['Kaleci_Mi'] not in ('Evet','Hayır') or (r['Kaleci_Mi']=='Evet')!=is_gk:return 'legacy_identity_review'
    return 'neon27'

def role_ratings(r):
    return {role:value(r['NeonXI27_'+k],k) for k,role in ROLES.items() if r['NeonXI27_'+k]}

def apply(source,book=BOOK,out=SRC):
    records=load(source)
    wb=load_workbook(book)
    master=json.loads((ROOT/'side-games/data/master/transfermarkt-players.json').read_text())
    master_by_name={}
    for p in master:master_by_name.setdefault(norm(p['name']),[]).append(p)
    leagues=club_leagues(wb,master)
    seen=set();counts=Counter()
    for sheet,is_gk in [('Saha Oyuncuları',False),('Kaleciler',True)]:
        ws=wb[sheet];head={c.value:i+1 for i,c in enumerate(ws[2]) if c.value is not None}
        if 'Önceki ID' not in head:
            col=ws.max_column+1;ws.cell(2,col,'Önceki ID');head['Önceki ID']=col
            from openpyxl.utils import get_column_letter
            ws.column_dimensions[get_column_letter(col)].hidden=True
        for i in range(3,ws.max_row+1):
            name=ws.cell(i,head['Oyuncu']).value
            if not name:continue
            k=norm(name)
            if k in seen or k not in records:raise ValueError('Oyuncu eşleşmedi: '+name)
            seen.add(k);r=records[k];s=status(r,is_gk);counts[s]+=1
            apply_teams(r,is_gk,ws,i,head,leagues,counts,master_by_name)
            cell=ws.cell(i,head['ID'])
            if cell.value!=r['NeonXI_ID']:
                ws.cell(i,head['Önceki ID'],cell.value)
            cell.value=r['NeonXI_ID']
            if s!='neon27':continue
            for key in KEYS:
                if not is_gk and key in KEYS[-4:]:continue
                col=LABEL[key] if LABEL[key] in head else '_'+key
                ws.cell(i,head[col],value(r[key],key))
            if not is_gk:
                ratings=role_ratings(r);primary=ROLES.get(r['Ana_Pozisyon'])
                if primary and primary!='GK' and primary in ratings:
                    secondary=sorted((q for q in ratings if q!=primary and q!='GK' and ratings[q]>=MIN_SECONDARY),key=lambda q:(-ratings[q],q))
                    ws.cell(i,head['Mevki'],'/'.join([primary,*secondary]))
                    ws.cell(i,head['Mevki Grubu'],GROUP[primary])
            # Existing identity metadata remains; old estimated skill labels do not.
            cell=ws.cell(i,head['Tahmini Alanlar'])
            tags=str(cell.value or '').split()
            cell.value=' '.join(t for t in tags if t not in KEYS and t!='saha-ozellikleri-kaleci')
    if seen!=set(records):raise ValueError('CSV oyuncu kümesi farklı: '+str(set(records)-seen))
    wb.save(book)
    # Canonical source retains supplied team fields and omits unrelated nationality.
    with open(out,'w',encoding='utf-8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=COLS,lineterminator='\n');w.writeheader();w.writerows(records.values())
    print(json.dumps(dict(counts),ensure_ascii=False))

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('csv',type=pathlib.Path);args=ap.parse_args()
    apply(args.csv)
