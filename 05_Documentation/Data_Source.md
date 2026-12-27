# Data source

OpenF1 historical API: https://openf1.org/docs/

Reference: 2024 British Grand Prix Qualifying, Silverstone, OpenF1 session key 9554. Driver 63, lap 25 (85.819 s); driver 44, lap 24 (85.990 s). The raw source is the car_data and location API within the lap timing metadata interval, including one second padding before and after. Actual queries returned 327/340 car samples and 331/336 position samples (including padding), respectively. Timestamp frequency is irregular and roughly 3–4 Hz; numerical interpolation does not improve sensor resolution.

OpenF1 metadata uses time in UTC, car speed km/h, throttle percent, integer gear, RPM and DRS code, and binary brake state. Positions are source horizontal coordinates; they are used for relative visual comparison, not precise distance measurements. DRS codes remain raw, brake state is not a pressure channel. Estimated longitudinal acceleration is the derivative of recorded speed and may be noisy.

OpenF1 historical data starts in 2023 and is free without authentication for personal educational use; true live access requires subscription. This app downloads historical data on demand, caches requests and respects the distinction between live and historical access. Raw data is not included in the public Git repository: .gitignore excludes reference JSON. Verify source terms if using any material publicly.

Source timing for the two laps:

| Timing | RUS | HAM | HAM – RUS |
|---|---:|---:|---:|
| Sector 1 [s] | 28.016 | 27.990 | -0.026 |
| Sector 2 [s] | 34.508 | 34.618 | +0.110 |
| Sector 3 [s] | 23.295 | 23.382 | +0.087 |
| Lap [s] | 85.819 | 85.990 | +0.171 |

No assumption is made that the two cars have identical setup, traffic, tyres, fuel, or driver technique. The reference timings are complete and self-consistent; the OpenF1 loader does not independently verify deleted laps or conditions.
