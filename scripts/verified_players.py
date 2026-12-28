"""Apply dated roster and senior-team evidence after the weekly source merge."""
import json
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "side-games/data/master"


def reconcile(player, fact, checked, cutoff):
    if (player["id"], player.get("birth_date")) != (fact["id"], fact["birth_date"]):
        raise ValueError(f"Kimlik uyuşmuyor: {fact['id']}")
    if max(cutoff, player.get("last_appearance") or "") > checked:
        return
    # A squad listing does not prove a first-team appearance, loan or signing date.
    if ("club" in fact and player.get("current_club") == fact["previous_club"]
            and (player.get("current_club_since") or "") <= checked):
        player.update(current_club=fact["club"], current_league="super-lig",
                      current_club_source="verified-players.json", current_club_checked=checked)
        for key in ("current_club_since", "current_club_loan"):
            player.pop(key, None)
    pair = [player.get("international_caps"), player.get("international_goals")]
    if "senior" in fact and pair == fact["previous_senior"]:
        player["international_caps"], player["international_goals"] = fact["senior"]
        player["international_checked"] = checked


def main():
    path = DATA / "transfermarkt-players.json"
    players = json.loads(path.read_text(encoding="utf8"))
    cutoff = json.loads((DATA / "transfermarkt-meta.json").read_text())["dataset_last_appearance"]
    doc = json.loads((DATA / "verified-players.json").read_text(encoding="utf8"))
    checked = doc["checked"]
    age = (date.today() - date.fromisoformat(checked)).days
    if age > 30 or cutoff > checked:
        print("::warning::Resmî kadro ve millî maç kayıtlarını yeniden doğrulayın.")
    index = {p["id"]: p for p in players}
    clubs = stats = 0
    for fact in doc["players"]:
        player = index.get(fact["id"])
        if not player:
            print(f"::warning::Havuzda bulunamadı: {fact['id']}")
            continue
        old = player.copy()
        reconcile(player, fact, checked, cutoff)
        clubs += old.get("current_club") != player.get("current_club")
        stats += old.get("international_caps") != player.get("international_caps")
        if "club" in fact and player.get("current_club") != fact["club"]:
            print(f"::warning::Kulüp değişti, kaydı inceleyin: {fact['id']}")
        if "senior" in fact and [player.get("international_caps"), player.get("international_goals")] != fact["senior"]:
            print(f"::warning::Millî istatistik değişti, kaydı inceleyin: {fact['id']}")
    path.write_text(json.dumps(players, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(f"Güncellenen kulüp: {clubs}, millî istatistik: {stats}")


if __name__ == "__main__":
    main()
