import datetime as dt
import unittest
from staff_release import decide


class ReleaseTest(unittest.TestCase):
    def run_case(self, when="2026-12-22T16:59:00Z", manual=False, reason="", same=False, status="ahead"):
        def get(path):
            if path.startswith("/deployments?"):
                return [{"id": 2}, {"id": 1, "sha": "old"}]
            if "/statuses" in path:
                if "/2/" in path:
                    return [{"state": "pending"}]
                return [{"state": "inactive"}, {"state": "success", "created_at": when}]
            if "/git/commits/" in path:
                return {"tree": {"sha": path.split("/")[-1]}}
            if "/git/trees/" in path:
                return {"tree": [{"path": "staff", "type": "tree",
                                  "sha": "same" if same else path.split("/")[-1]}]}
            if "/compare/" in path:
                return {"status": status}
            raise AssertionError(path)
        return decide(get, "new", dt.date(2026, 12, 23), manual, reason)[0]

    def test_schedule(self):
        self.assertTrue(self.run_case())
        self.assertFalse(self.run_case(when="2026-12-22T17:00:00Z"))
        self.assertFalse(self.run_case(same=True))
        self.assertFalse(self.run_case(status="behind"))

    def test_emergency(self):
        with self.assertRaises(ValueError):
            self.run_case(manual=True, reason="  ")
        self.assertTrue(self.run_case("2026-12-23T08:00:00Z", True, "urgent"))
        self.assertFalse(self.run_case(manual=True, reason="urgent", same=True))
