from pathlib import Path
import sys
import unittest
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/"02_Analysis"))
from driver_analysis import prepare_lap, align_laps, segment_table, sector_table, region_metrics, previous_sample
from data_sources import reference_pair


def synthetic(duration, speed=120):
    t = np.linspace(0,duration,401)
    car = pd.DataFrame({"time_s":t,"speed_kmh":speed,"throttle_pct":100,
                        "brake_applied":0,"gear":5})
    return {"lap_time":duration,"car":car,"position":pd.DataFrame(),"sectors":[duration/3]*3}


class DriverTests(unittest.TestCase):
    def test_constant_speed_distance(self):
        x=prepare_lap(synthetic(90))
        self.assertAlmostEqual(x.distance_m.iloc[-1],3000,places=6)
        self.assertAlmostEqual(x.progress_pct.iloc[-1],100,places=6)

    def test_same_lap_delta(self):
        x=prepare_lap(synthetic(90))
        _,delta=align_laps(x,x)
        np.testing.assert_allclose(delta,0,atol=1e-12)

    def test_known_time_loss(self):
        a=prepare_lap(synthetic(90))
        b=prepare_lap(synthetic(91))
        frames,delta=align_laps(a,b)
        np.testing.assert_allclose(delta,frames[0].progress_pct/100,atol=1e-10)

    def test_segments_telescope(self):
        a=prepare_lap(synthetic(90))
        b=prepare_lap(synthetic(91))
        frames,delta=align_laps(a,b)
        out=segment_table(frames[0].progress_pct,delta,10)
        self.assertAlmostEqual(out["B − A [s]"].sum(),1)
        np.testing.assert_allclose(out["B − A [s]"],.1,atol=1e-10)

    def test_discrete_state(self):
        np.testing.assert_array_equal(previous_sample(np.array([0,1,2]),np.array([0,1,0]),np.array([.5,1.5])),[0,1])

    def test_metrics(self):
        x=prepare_lap(synthetic(90))
        m=region_metrics(x,(0,100))
        self.assertAlmostEqual(m["Mean speed [km/h]"],120)
        self.assertAlmostEqual(m["Full throttle [%]"],100)
        self.assertEqual(m["Brake applied time [s]"],0)

    def test_gap_rejected(self):
        lap=synthetic(90)
        lap["car"]=lap["car"][~lap["car"].time_s.between(30,35)]
        with self.assertRaises(ValueError):
            prepare_lap(lap)

    def test_missing_boundary_rejected(self):
        lap=synthetic(90)
        lap["car"]=lap["car"][lap["car"].time_s>5]
        with self.assertRaises(ValueError):
            prepare_lap(lap)

    def test_reference_lap_and_sectors(self):
        a,b=reference_pair()
        self.assertAlmostEqual(a["lap_time"],85.819)
        self.assertAlmostEqual(b["lap_time"],85.990)
        out=sector_table(a,b)
        np.testing.assert_allclose(out["B − A [s]"],[-.026,.110,.087,.171],atol=1e-9)
        frames,delta=align_laps(prepare_lap(a),prepare_lap(b))
        self.assertAlmostEqual(delta[-1],.171)
        self.assertTrue(all("pos_x" in d for d in frames))


if __name__=="__main__":
    unittest.main()
