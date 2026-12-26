import datetime as dt
import unittest
from staff_release import decide, WIB


class ReleaseTest(unittest.TestCase):
    def run_case(self, when="2026-12-22T16:59:00Z", manual=False, reason="", same=False, status="ahead", minute=15):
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
        return decide(get, "new", dt.datetime(2026, 12, 23, 10, minute, tzinfo=WIB), manual, reason)[0]

    def test_schedule(self):
        self.assertTrue(self.run_case())
        self.assertTrue(self.run_case(when="2026-12-23T02:59:59Z"))
        self.assertFalse(self.run_case(when="2026-12-23T03:00:00Z"))
        self.assertFalse(self.run_case(when="2026-12-23T03:14:59Z"))
        self.assertFalse(self.run_case(same=True))
        self.assertFalse(self.run_case(status="behind"))

    def test_second_slot(self):
        self.assertTrue(self.run_case(when="2026-12-23T03:29:59Z", minute=45))
        self.assertFalse(self.run_case(when="2026-12-23T03:30:00Z", minute=45))
        self.assertFalse(self.run_case(same=True, minute=45))
        self.assertFalse(self.run_case(status="behind", minute=45))

    def test_emergency(self):
        with self.assertRaises(ValueError):
            self.run_case(manual=True, reason="  ")
        self.assertTrue(self.run_case("2026-12-23T03:00:00Z", True, "urgent"))
        self.assertFalse(self.run_case(manual=True, reason="urgent", same=True))

class RiskTest(unittest.TestCase):
    def test_packages(self):
        import base64
        from staff_release_policy import route
        ui = 'staff/finance-ui/project-cash.tsx'
        ocr = 'staff/src/pjum-evidence.mjs'
        def classify(paths, old, new):
            def get(path):
                if '/compare/' in path:
                    return dict(status='ahead', files=[dict(filename=p, status='modified') for p in paths])
                content = old if path.endswith('old') else new
                return dict(type='file', encoding='base64', content=base64.b64encode(content.encode()))
            return route(get, 'old', 'new')
        a, b = 'a{padding:3px}', 'a{padding:5px}'
        self.assertEqual(classify([ui], a, b), 'ui')
        for path in ['staff/src/finance-journal.mjs','staff/migrations/a.sql','staff/src/finance-access.mjs','.github/workflows/staff-deploy.yml']:
            self.assertEqual(classify([ui,path],a,b),'review')
        self.assertEqual(classify([ui],a,b+';save()'),'review')
        crop = 'export function datePanel(src){\n return src.width*.43;\n}'
        self.assertEqual(classify([ocr],crop,crop.replace('.43','.52')),'ocr')
        self.assertEqual(classify([ocr],crop,crop+'\nfetch(url)'),'review')
        self.assertEqual(classify([ocr],'amount=10','amount=20'),'review')
        self.assertEqual(classify([ui]*300,a,b),'review')
