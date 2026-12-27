import json
from data_sources import REFERENCE, openf1_laps, openf1_raw_lap

REFERENCE.mkdir(exist_ok=True, parents=True)
for number, lap_number in [(63, 25), (44, 24)]:
    laps = openf1_laps(9554, number)
    lap = next(row for row in laps if row["lap_number"] == lap_number)
    raw = openf1_raw_lap(lap)
    path = REFERENCE / f"lap_{number}.json"
    path.write_text(json.dumps(raw, indent=2))
    print(f"Saved {path.name}: {len(raw['car'])} car samples")
