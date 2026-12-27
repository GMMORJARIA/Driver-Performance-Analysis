import numpy as np
import pandas as pd

CHANNELS = {
    "speed_kmh": ("Speed", "km/h"),
    "throttle_pct": ("Throttle", "%"),
    "brake_applied": ("Brake applied", "[-]"),
    "gear": ("Gear", "[-]"),
    "rpm": ("Engine speed", "rpm"),
    "drs_code": ("DRS raw code", "[-]"),
    "accel_ms2": ("Estimated longitudinal acceleration", "m/s²"),
}
DISCRETE = {"gear", "brake_applied", "drs_code"}


def previous_sample(t, x, target):
    index = np.searchsorted(t, target, side="right") - 1
    return x[np.clip(index, 0, len(x) - 1)]


def prepare_lap(lap):
    car = lap["car"].sort_values("time_s").drop_duplicates("time_s").copy()
    end = lap["lap_time"]
    car = car[(car.time_s >= -2) & (car.time_s <= end + 2)]
    time = car.time_s.to_numpy(float)
    if len(time) < 20 or not np.isfinite(time).all():
        raise ValueError("Not enough valid telemetry for a full lap.")
    if time[0] > 0.6 or time[-1] < end - 0.6:
        raise ValueError("Telemetry does not cover the full timed lap.")
    if np.max(np.diff(time)) > 2:
        raise ValueError("A telemetry gap exceeds two seconds.")
    t = np.r_[0.0, time[(time > 0) & (time < end)], end]
    result = pd.DataFrame({"time_s": t})
    for name in CHANNELS:
        if name == "accel_ms2" or name not in car:
            continue
        x = pd.to_numeric(car[name], errors="coerce").to_numpy(float)
        if not np.isfinite(x).all():
            raise ValueError(f"Invalid values in {name}.")
        result[name] = previous_sample(time, x, t) if name in DISCRETE else np.interp(t, time, x)
    if "speed_kmh" not in result or (result.speed_kmh <= 0).any():
        raise ValueError("A complete moving lap with positive speed is required.")
    v = result.speed_kmh.to_numpy() / 3.6
    ds = (v[:-1] + v[1:]) / 2 * np.diff(t)
    distance = np.r_[0.0, np.cumsum(ds)]
    result["distance_m"] = distance
    result["progress_pct"] = 100 * distance / distance[-1]
    result["accel_ms2"] = np.gradient(v, t)
    pos = lap["position"]
    if not pos.empty and {"time_s", "pos_x", "pos_y"}.issubset(pos):
        pos = pos.sort_values("time_s").drop_duplicates("time_s")
        pt = pos.time_s.to_numpy(float)
        if len(pt) > 5 and pt[0] <= 0.6 and pt[-1] >= end - 0.6 and np.max(np.diff(pt)) <= 2:
            for c in ("pos_x", "pos_y"):
                x = pos[c].to_numpy(float)
                if np.isfinite(x).all():
                    result[c] = np.interp(t, pt, x)
    return result


def align_laps(a, b, points=1001):
    grid = np.linspace(0, 100, points)
    aligned = []
    for lap in (a, b):
        p = lap.progress_pct.to_numpy()
        out = pd.DataFrame({"progress_pct": grid})
        for c in lap.columns:
            if c == "progress_pct":
                continue
            x = lap[c].to_numpy()
            out[c] = previous_sample(p, x, grid) if c in DISCRETE else np.interp(grid, p, x)
        aligned.append(out)
    delta = aligned[1].time_s - aligned[0].time_s
    return aligned, delta.to_numpy()


def segment_table(grid, delta, count, region=(0, 100)):
    edges = np.linspace(region[0], region[1], count + 1)
    values = np.interp(edges, grid, delta)
    return pd.DataFrame({
        "Region": [f"{a:.1f}–{b:.1f}%" for a, b in zip(edges[:-1], edges[1:])],
        "Start [%]": edges[:-1],
        "End [%]": edges[1:],
        "B − A [s]": np.diff(values)
    })


def sector_table(a, b):
    rows = []
    for i in range(3):
        x, y = a["sectors"][i], b["sectors"][i]
        rows.append({"Sector": f"S{i+1}", "A [s]": x, "B [s]": y, "B − A [s]": y - x})
    x, y = a["lap_time"], b["lap_time"]
    rows.append({"Sector": "Lap", "A [s]": x, "B [s]": y, "B − A [s]": y - x})
    return pd.DataFrame(rows)


def region_metrics(d, region):
    part = d[d.progress_pct.between(*region)]
    if len(part) < 2:
        raise ValueError("Choose a longer analysis region.")
    t = part.time_s.to_numpy()
    v = part.speed_kmh.to_numpy()
    dt = np.diff(t)
    duration = float(t[-1] - t[0])
    metrics = {"Elapsed time [s]": duration, "Minimum speed [km/h]": v.min(),
               "Maximum speed [km/h]": v.max(),
               "Mean speed [km/h]": np.trapezoid(v, t) / duration,
               "Entry speed [km/h]": v[0], "Exit speed [km/h]": v[-1]}
    if "throttle_pct" in part:
        wot = np.sum(dt[part.throttle_pct.to_numpy()[:-1] >= 95])
        metrics["Full throttle time [s]"] = wot
        metrics["Full throttle [%]"] = 100 * wot / duration
    if "brake_applied" in part:
        metrics["Brake applied time [s]"] = np.sum(dt[part.brake_applied.to_numpy()[:-1] > 0])
    return metrics
