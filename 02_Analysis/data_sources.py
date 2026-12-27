from pathlib import Path
from datetime import datetime, timedelta
import json
import time
import requests
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
API = "https://api.openf1.org/v1"
REFERENCE = ROOT / "01_Inputs" / "Reference"


def get_json(endpoint, params):
    response = requests.get(f"{API}/{endpoint}", params=params, timeout=30)
    time.sleep(0.4)
    if response.status_code == 404:
        return []
    response.raise_for_status()
    return response.json()


def openf1_sessions(year, session_name):
    data = get_json("sessions", {"year": year, "session_name": session_name})
    return [s for s in data if not s.get("is_cancelled")]


def openf1_drivers(session_key):
    return get_json("drivers", {"session_key": session_key})


def openf1_laps(session_key, number):
    data = get_json("laps", {"session_key": session_key, "driver_number": number})
    laps = []
    for row in data:
        sectors = [row.get(f"duration_sector_{i}") for i in (1, 2, 3)]
        total = row.get("lap_duration")
        if not row.get("date_start") or not total or row.get("is_pit_out_lap"):
            continue
        if any(s is None or s <= 0 for s in sectors):
            continue
        if abs(sum(sectors) - total) > 0.05:
            continue
        laps.append(row)
    return sorted(laps, key=lambda x: x["lap_duration"])


def openf1_raw_lap(meta):
    start = datetime.fromisoformat(meta["date_start"])
    end = start + timedelta(seconds=meta["lap_duration"])
    params = {
        "session_key": meta["session_key"],
        "driver_number": meta["driver_number"],
        "date>": (start - timedelta(seconds=1)).isoformat(),
        "date<": (end + timedelta(seconds=1)).isoformat()
    }
    return {
        "meta": meta,
        "car": get_json("car_data", params),
        "position": get_json("location", params)
    }


def openf1_lap(raw, label):
    meta = raw["meta"]
    start = pd.Timestamp(meta["date_start"])
    car = pd.DataFrame(raw["car"])
    pos = pd.DataFrame(raw["position"])
    if car.empty:
        raise ValueError("No car telemetry returned for this lap.")
    car["time_s"] = (pd.to_datetime(car["date"], utc=True, format="mixed") - start).dt.total_seconds()
    car = car.rename(columns={"speed": "speed_kmh", "throttle": "throttle_pct",
                              "n_gear": "gear", "brake": "brake_applied", "drs": "drs_code"})
    car["brake_applied"] = (car["brake_applied"] > 0).astype(int)
    if not pos.empty:
        pos["time_s"] = (pd.to_datetime(pos["date"], utc=True, format="mixed") - start).dt.total_seconds()
        pos = pos.rename(columns={"x": "pos_x", "y": "pos_y"})
    return {
        "label": f"{label} · Lap {meta['lap_number']}",
        "lap_time": float(meta["lap_duration"]),
        "sectors": [float(meta[f"duration_sector_{i}"]) for i in (1, 2, 3)],
        "car": car, "position": pos, "source": "OpenF1",
        "lap_number": int(meta["lap_number"])
    }


def reference_pair():
    results = []
    for number, name in [(63, "RUS"), (44, "HAM")]:
        path = REFERENCE / f"lap_{number}.json"
        if not path.exists():
            raise FileNotFoundError("Run python 02_Analysis/download_reference.py to restore the reference files.")
        results.append(openf1_lap(json.loads(path.read_text()), name))
    return results


