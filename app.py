from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from functools import lru_cache
import json
import sys
import uuid
import webbrowser
import argparse

import numpy as np
import plotly
from plotly.offline import get_plotlyjs

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "02_Analysis"))
from data_sources import (reference_pair, openf1_sessions, openf1_drivers,
                          openf1_laps, openf1_raw_lap, openf1_lap)
from driver_analysis import (prepare_lap, align_laps, segment_table,
                             sector_table, region_metrics, CHANNELS)

PAIRS = {}


def compare(pair, event):
    prepared = [prepare_lap(lap) for lap in pair]
    frames, delta = align_laps(*prepared)
    key = uuid.uuid4().hex
    if len(PAIRS) >= 20:
        PAIRS.pop(next(iter(PAIRS)))
    PAIRS[key] = (frames, delta)
    return {
        "key": key, "event": event, "labels": [lap["label"] for lap in pair],
        "times": [lap["lap_time"] for lap in pair],
        "sectors": sector_table(*pair).to_dict("records"),
        "sector_positions": np.interp(np.cumsum(pair[0]["sectors"])[:2],
                                      frames[0].time_s, frames[0].progress_pct).tolist(),
        "distance": float(prepared[0].distance_m.iloc[-1]),
        "frames": [frame.to_dict("list") for frame in frames],
        "delta": delta.tolist(), "channels": CHANNELS
    }


@lru_cache(maxsize=32)
def sessions(year, name):
    return openf1_sessions(year, name)


@lru_cache(maxsize=64)
def drivers(key):
    rows = openf1_drivers(key)
    return sorted({row["driver_number"]: row for row in rows}.values(),
                  key=lambda row: row["driver_number"])


@lru_cache(maxsize=128)
def laps(key, driver):
    return openf1_laps(key, driver)


def select_lap(key, driver, number):
    meta = next((row for row in laps(key, driver) if row["lap_number"] == number), None)
    if meta is None:
        raise ValueError("Selected timed lap not found.")
    name = next((row.get("name_acronym", str(driver)) for row in drivers(key)
                 if row["driver_number"] == driver), str(driver))
    return openf1_lap(openf1_raw_lap(meta), name)


class App(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web"), **kwargs)

    def send_json(self, data, status=200):
        content = json.dumps(data, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        url = urlparse(self.path)
        q = {key: values[0] for key, values in parse_qs(url.query).items()}
        if url.path == "/plotly.js":
            content = get_plotlyjs().encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)
            return
        if not url.path.startswith("/api/"):
            return super().do_GET()
        try:
            if url.path == "/api/reference":
                result = compare(reference_pair(), "2024 British GP · Qualifying")
            elif url.path == "/api/sessions":
                result = sessions(int(q["year"]), q["name"])
            elif url.path == "/api/drivers":
                result = drivers(int(q["session"]))
            elif url.path == "/api/laps":
                result = laps(int(q["session"]), int(q["driver"]))
            elif url.path == "/api/refresh":
                sessions.cache_clear()
                drivers.cache_clear()
                laps.cache_clear()
                result = {"ok": True}
            else:
                return self.send_json({"error": "Unknown endpoint"}, 404)
            self.send_json(result)
        except Exception as exc:
            self.send_json({"error": str(exc)}, 400)

    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path == "/api/compare":
                key = int(body["session"])
                pair = [select_lap(key, int(item["driver"]), int(item["lap"]))
                        for item in body["selection"]]
                if len(pair) != 2:
                    raise ValueError("Select two laps.")
                result = compare(pair, str(body["event"]))
            elif self.path == "/api/metrics":
                frames, delta = PAIRS[body["key"]]
                lo, hi = map(float, body["region"])
                if not 0 <= lo < hi <= 100 or hi - lo < 0.2:
                    raise ValueError("Select a region of at least 0.2%.")
                grid = frames[0].progress_pct
                a, b = [region_metrics(frame, (lo, hi)) for frame in frames]
                result = {
                    "metrics": [{"Metric": k, "A": a[k], "B": b[k], "B − A": b[k] - a[k]}
                                for k in a if k in b],
                    "segments": segment_table(grid, delta, int(body["bins"]),
                                              (lo, hi)).to_dict("records")
                }
            else:
                return self.send_json({"error": "Unknown endpoint"}, 404)
            self.send_json(result)
        except Exception as exc:
            self.send_json({"error": str(exc)}, 400)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8501)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), App)
    url = f"http://127.0.0.1:{args.port}"
    print(f"Driver Performance Analysis: {url}", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
