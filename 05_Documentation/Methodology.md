# Analysis method

## Preparation

Convert source timestamps to seconds relative to recorded lap start. Remove duplicate timestamps and reject incomplete coverage (allow at most 0.6 s at the boundary), large gaps (>2 s), invalid fields and non-moving laps. Clip the usable data at 0 and recorded lap duration. Linear interpolation is used for continuous quantities; gear, brake and DRS are held at the preceding sample. If a boundary sample is slightly missing, the nearest value is held. The recording timestamps are not official timing-line measurements.

## Distance alignment and time loss

Convert speed to m/s, then integrate speed using the trapezoidal rule. Each accumulated distance series is independently normalised to 0–100% using its total estimated lap distance. Interpolate time and continuous channels onto a common 0.1%-spacing progress grid. Discrete channels use previous-sample hold. This finer grid is a display/comparison coordinate, not new measurements. Because different lines and integration errors change lap length, equal progress is only an approximate match of track position.

Cumulative time delta: delta(p) = t_B(p) - t_A(p). Positive delta indicates B lost time. Start and end are set by the recorded lap durations; equality at the final point therefore follows from construction, not independent validation of local time estimates. Incremental region delta equals the difference between cumulative deltas at its boundaries. Region sums telescope to the selected interval's delta. Equal-distance regions are not official timing sectors or actual corners.

Official-feed lap and sector times are reported separately and are the strongest timing evidence. The estimated local delta is intended to screen for where further investigation is needed. No millisecond precision is claimed for local telemetry-based timing.

## Driver line and metrics

Interpolate recorded horizontal position by time, then by the same progress coordinate; compare the lines on equal aspect-ratio axes and use a shared speed colour scale. The view is limited by position-sample frequency and accuracy; no centimetre-level line measurement or precise braking-location estimate is claimed.

Region metrics are calculated on aligned data: elapsed time, minimum and maximum speed, entry and exit speed, time-weighted mean speed, estimated time at throttle >=95%, and approximate brake-active duration. Entry and exit mean selected region boundaries, not automatically identified actual corner phases. Optional speed bands apply user-set thresholds to the selected region's reference minimum speed. They should only be interpreted as corner categories for manually selected corner windows.

Different cars, tyres, driving inputs, weather, fuel, traffic and setup all influence observed differences. Even teammates are not matched causal experiments. No proprietary fuel, aero balance, tyre temperature, ride height, brake pressure, power/grip-limit diagnosis, grounding or energy deployment metrics are inferred.

## Verification

Synthetic tests verify known constant-speed distance, identical laps, a prescribed one-second difference, incremental regions summing to the cumulative delta, discrete-state handling, region metrics, timestamp-gap/boundary checks and the reference timings. Tests verify the implementation, not physical sensor accuracy. Further validation would use a known distance reference, accurate timing markers, and independent measurements.

## Version 2 workspace

The reference-distance axis converts normalised progress back to metres using the integrated distance of reference A. All linked telemetry plots and cursor positions therefore share the same approximate comparison coordinate. Sector markers use reference A's cumulative sector times interpolated to this axis; manually entered corner markers are user annotations. No automatic corner-phase identification is implemented. Scatter and histogram plots use selected distance-grid samples; a histogram therefore represents percentage of selected distance samples, not time spent or original independent sample counts. Track gradient maps colour recorded position by speed (common scale across both laps) or estimated cumulative delta; no road elevation gradient is inferred.
