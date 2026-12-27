# Driver Performance Analysis — Version 2

A local Python telemetry analysis tool using historical OpenF1 data, with a dedicated HTML/CSS/JavaScript workspace and interactive Plotly charts. No Streamlit or FastF1 is required.

## Run

Python 3.11 or 3.12 is recommended.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py
```

The browser opens at http://127.0.0.1:8501. Stop the local server with Ctrl+C. If a previous app occupies the port, use `python app.py --port 8502`. On Windows activate using `.venv\Scripts\activate`.

The bundled case is 2024 British GP qualifying: Russell lap 25 (1:25.819) vs Hamilton lap 24 (1:25.990). It works offline after dependencies are installed. If the raw reference files are absent, regenerate them with `python 02_Analysis/download_reference.py`. The raw JSON is ignored by Git; source access does not automatically grant redistribution rights.

## Workspace

- Select laps: choose a historical season, session type, event, drivers and timed laps.
- Toolbar: play or step the shared distance cursor, select an analysis region, choose A/B/Dual, annotate and export.
- Lap viewer: telemetry overlay and time delta. Zoom a distance-based chart horizontally to change the common region.
- Time loss: cumulative and incremental delta, recorded sector times and time-delta map.
- Driver line: both recorded position traces on one coordinate system; speed gradient maps for A and B using the same colour scale; reference-position delta map. Select an individual map's settings to change driver scope.
- Performance metrics: region table, histograms and XY scatter.
- Custom: add, remove and configure plots.

Drag a panel by its six-dot handle to reorder it. Drag the lower-right corner to resize its width and height, or use its gear menu to select exact grid width and height. Plot types include telemetry lines, scatter, histograms, delta, segment bars, three track visualisations and tables. Save layout downloads a JSON configuration; import restores it. The saved layout does not include telemetry or session selection. Theme is retained in the same browser.

## Circuit annotations and limits

Sector boundaries are approximate positions on the reference lap inferred from recorded cumulative sector times. Manual corner markers can be added at a selected progress value; they are not automatically sourced or verified. Corner entry, apex and exit classification is future development. Speed and time-delta gradients are colour-coded channel values on the trace, not physical road-gradient estimates. The source position resolution is limited; there is no claim of centimetre-level racing-line accuracy. Histograms count interpolated distance samples rather than elapsed time or independent observations. The play control moves through lap distance, not real-time video.

See 05_Documentation/Methodology.md for distance normalisation, estimated delta, numerical verification and other limitations. The reference distance axis is speed-integrated, not an official circuit measure.

## Repository

- 01_Inputs/Reference — local raw reference samples
- 02_Analysis — Python data loading and engineering calculations
- 03_Tests — numerical checks
- 04_Results — benchmark CSVs and demonstration screenshots
- 05_Documentation — methodology and data provenance
- app.py — local HTTP server and API
- web/index.html, style.css, app.js — interface, styling and Plotly rendering

```bash
python -m unittest discover -s 03_Tests -v
python 02_Analysis/export_results.py
```

AI assistance was used for software and interface development. This is an independent educational project; not associated with Formula 1, its teams or OpenF1. Keep raw source data local and verify relevant data usage terms before publishing derived data or screenshots.
