import csv
import json
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory

from reconcile_career import FIELDS, ORDER, SCOPE, resolve, run

DAY = date(2026, 12, 28)


class Rules(unittest.TestCase):
    def check(self, values, field='Mac', cutoff=DAY):
        rows = {s: {field: n, 'date': DAY} for s, n in zip(ORDER, values)}
        return resolve(rows, field, cutoff)

    def test_conflict_not_average(self):
        self.assertEqual(self.check([724,399,729,629]), (724,'A','celiski'))
        self.assertEqual(self.check([1118,1089,1118,974]), (1118,'A','celiski'))

    def test_d_not_club_total(self):
        self.assertEqual(self.check([None,None,None,99]), (None,'','yalniz_D'))
        self.assertEqual(self.check([10,10,10,5]), (10,'A','uyumlu'))

    def test_priority_and_missing(self):
        self.assertEqual(self.check([None,0,4]), (0,'B','celiski'))
        self.assertEqual(self.check([None,None,8]), (8,'C','tek_kaynak'))
        self.assertEqual(self.check([None,4,4])[2], 'A_eksik')
        self.assertEqual(self.check([None,None])[2], 'eksik')
        self.assertEqual(self.check([0,0]), (0,'A','uyumlu'))

    def test_date_and_category(self):
        self.assertEqual(self.check([0,0], 'Milli_Mac')[2], 'milli_kategori_belirsiz')
        self.assertEqual(self.check([8,8], cutoff=date(2027,1,1))[2], 'eski_kayit')
        rows = {'A': {'Mac':8,'date':DAY}, 'B':{'Mac':8,'date':date(2025,1,1)}}
        self.assertEqual(resolve(rows,'Mac',DAY)[2], 'tarih_farki')


class Import(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.pool = self.root/'pool.csv'
        self.raw = self.root/'raw.csv'
        self.out = self.root/'out'
        stats = dict.fromkeys(FIELDS, '')
        self.p = dict(stats, Kaynak_ID='TM_1', Oyuncu_Adi='Örnek', Guncelleme_Tarihi=DAY,
                      Kaynak='A', Dogum_Tarihi='2000-01-02', Lig_veya_Donem='Kariyer Toplamı',
                      Eski_A_Takimlar='')
        self.a = dict(stats, Oyuncu_ID=1, Oyuncu_Adi='Örnek', Kaynak_Kodu='A',
                      Guven_Sirasi=1, Mac=0, Kaynak_Tarihi=DAY, Kapsam_Notu=SCOPE['A'])
        self.b = dict(self.a, Kaynak_Kodu='B', Guven_Sirasi=2, Kapsam_Notu=SCOPE['B'])
        self.save(self.pool, [self.p,dict(self.p,Kaynak_ID='TM_2')])

    def save(self, path, rows):
        with path.open('w', encoding='utf-8-sig', newline='') as f:
            w = csv.DictWriter(f,fieldnames=rows[0])
            w.writeheader()
            w.writerows(rows)

    def test_separate_namesakes_and_order(self):
        original = self.pool.read_bytes()
        for rows in ([self.b,self.a], [self.a,self.b]):
            self.save(self.raw,rows)
            result = run(self.pool,self.raw,self.out)
            self.assertEqual(result['kaynaklar']['ham_kayit_yok'],1)
            self.assertEqual(json.loads((self.out/'soru_adaylari.json').read_bytes()),
                             [{'id':1,'name':'Örnek','Mac':0}])
        self.assertEqual(self.pool.read_bytes(),original)

    def test_reject_invalid_sources(self):
        for bad in [self.a, dict(self.b,Guven_Sirasi=4),dict(self.b,Mac=-1),
                    dict(self.b,Oyuncu_ID=777),dict(self.b,Oyuncu_Adi='Başka'),
                    dict(self.b,Kapsam_Notu='Değişti'),dict(self.b,Kaynak_Tarihi='x')]:
            self.save(self.raw,[self.a,bad])
            with self.assertRaises(ValueError):
                run(self.pool,self.raw,self.out)

    def test_identity_blocks_publication(self):
        self.save(self.raw,[self.a,self.b])
        game = self.root/'game.json'
        game.write_text('{"keys":["id","birth_date"],"rows":[[1,"1999-01-02"]]}')
        self.assertEqual(run(self.pool,self.raw,self.out,game)['soru_adayi_oyuncu'],0)


if __name__ == '__main__':
    unittest.main()
