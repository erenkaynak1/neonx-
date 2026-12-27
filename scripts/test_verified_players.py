import json
import unittest
from datetime import date

from apply_current_club_updates import eligible
from verified_players import DATA, reconcile


class EvidenceTests(unittest.TestCase):
    def test_sources_and_identity(self):
        doc = json.loads((DATA / "verified-players.json").read_text(encoding="utf8"))
        checked = doc["checked"]
        date.fromisoformat(checked)
        ids = set()
        for f in doc["players"]:
            self.assertNotIn(f["id"], ids)
            ids.add(f["id"])
            for key in ("club", "country"):
                if key in f:
                    self.assertTrue(all(url.startswith("https://") for url in doc["sources"][f[key]]))
            p = dict(id=f["id"], birth_date=f["birth_date"], current_club=f.get("previous_club"),
                     clubs=["A"], club_ids=[1])
            if "senior" in f:
                p["international_caps"], p["international_goals"] = f["previous_senior"]
            old = p.copy()
            reconcile(p, f, checked, "2099-01-01")
            self.assertEqual(p, old)
            reconcile(p, f, checked, "")
            if "club" in f:
                self.assertEqual(p["current_club"], f["club"])
                self.assertEqual(p["clubs"], ["A"])
                self.assertEqual(p["club_ids"], [1])
            if "senior" in f:
                self.assertEqual([p["international_caps"], p["international_goals"]], f["senior"])
            saved = p.copy()
            reconcile(p, f, checked, "")
            self.assertEqual(p, saved)
            with self.assertRaises(ValueError):
                reconcile(dict(p, birth_date=None), f, checked, "")
            changed = dict(old, current_club="B", international_caps=100)
            reconcile(changed, f, checked, "")
            self.assertEqual(changed["current_club"], "B")
            self.assertEqual(changed["international_caps"], 100)

    def test_transfer_dates(self):
        move = dict(start="2027-01-01")
        day = date(2027, 1, 1)
        self.assertTrue(eligible(dict(last_appearance="2026-06-09"), dict(start="2026-06-01"),
                                 "2026-06-28", day, "2026-12-20"))
        self.assertFalse(eligible({}, move, "", date(2026, 12, 31)))
        self.assertTrue(eligible({}, move, "", day))
        self.assertFalse(eligible({}, move, "2027-01-02", day))
        self.assertFalse(eligible(dict(current_club_since="2027-01-02"), move, "", day))


if __name__ == "__main__":
    unittest.main()
