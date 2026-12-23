import sys
from pathlib import Path
import unittest
import tempfile
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "connect/apps"))
import wwise_review as w

PROJECT = "{00000000-0000-0000-0000-000000000001}"
EVENT = "{00000000-0000-0000-0000-000000000002}"


class Fake:
    def __init__(self):
        self.calls = []
        self.event = dict(id=EVENT, name="Hit", path="Events/Hit", type="Event", notes="Existing")

    def call(self, method, args, options):
        self.calls.append((method, args))
        if method.endswith("getSelectedObjects"):
            return {"objects": [self.event]}
        if method.endswith("getProjectInfo"):
            return {"id": PROJECT}
        if method.endswith("object.get"):
            assert args["from"]["id"] == [EVENT]
            return {"return": [self.event]}
        if method.endswith("object.setNotes"):
            self.event["notes"] = args["value"]
        return {}


class WwiseReview(unittest.TestCase):
    def setUp(self):
        self.client = Fake()
        self.binding = w.selection(self.client, 10000)
        self.row = dict(review="test", round=1, option="a", ref="a#2", reviewer="Alex",
                        note="Too quiet", seconds=1.25)

    def test_project_and_clock(self):
        m = {"cues": [dict(review="test", round=1, options={"a": {"wwise": self.binding}})]}
        target, row = w.locate(m, [self.row], 1)
        w.follow(self.client, target, row, "jump")
        self.assertEqual(self.client.calls[-1], ("ak.wwise.core.profiler.setCursorTime", {"time": 11250}))
        w.follow(self.client, target, row, "inspect", voice=84)
        self.assertEqual(self.client.calls[-1][1], {"time": 11250, "voicePipelineID": 84})
        self.assertRaises(ValueError, w.follow, self.client, dict(target, project=EVENT), row, "note", True)
        self.assertRaises(ValueError, w.locate, m, [self.row], 0)
        self.assertRaises(ValueError, w.locate, m, [dict(row, round=2)], 1)
        self.assertIsNone(w.cursor({}, row))

    def test_notes_preview_and_deduplication(self):
        self.assertFalse(w.follow(self.client, self.binding, self.row, "note")["applied"])
        self.assertEqual(self.client.event["notes"], "Existing")
        self.assertTrue(w.follow(self.client, self.binding, self.row, "note", True)["applied"])
        self.assertTrue(w.follow(self.client, self.binding, self.row, "note", True)["duplicate"])
        self.assertTrue(self.client.event["notes"].startswith("Existing\n[BetterArtifacts]"))

    def test_game_syncs(self):
        calls = w.game_syncs(dict(states={"Mode": "Fight"}, switches={"Floor": "Wood"}, rtpcs={"Speed": 12}), 7)
        self.assertEqual(calls[0][1], {"stateGroup": "Mode", "state": "Fight"})
        self.assertEqual(calls[1][1]["switchState"], "Wood")
        self.assertEqual(calls[2][1]["gameObject"], 7)
        self.assertRaises(ValueError, w.game_syncs, dict(rtpcs={"Speed": float("inf")}), 7)

    def test_capture_refuses_to_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            dest = Path(folder, "existing.wav")
            dest.write_bytes(b"preserve")
            self.assertRaises(ValueError, w.run, self.client, SimpleNamespace(action="capture", out=str(dest)))
            self.assertEqual(dest.read_bytes(), b"preserve")


if __name__ == "__main__":
    unittest.main()
