"""Release invariants: fail closed on absent approval, version drift and fixture data."""
import json
import tempfile
import unittest
from pathlib import Path

from package_release import validate_approval, validate_candidate, archive_tree


class ReleaseChecks(unittest.TestCase):
    def test_missing_approval_is_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(ValueError):
                validate_approval(Path(d))

    def test_candidate_must_have_matching_version_and_real_lists(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "rules").mkdir()
            (root / "manifest.json").write_text(json.dumps({"manifest_version": 3, "version": "0.1.0",
                "declarative_net_request": {"rule_resources": [{"id": "ads-core", "path": "rules/ads-core.json", "enabled": True}]}}))
            (root / "rules/source-registry.json").write_text(json.dumps({"mode": "fixture", "sources": []}))
            with self.assertRaises(ValueError):
                validate_candidate(root, "0.1.0")
            with self.assertRaises(ValueError):
                validate_candidate(root, "0.2.0")

    def test_zip_is_deterministic_and_rejects_symlink(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d) / "src"
            root.mkdir()
            (root / "manifest.json").write_text("{}")
            a, b = Path(d) / "a.zip", Path(d) / "b.zip"
            archive_tree(root, a)
            archive_tree(root, b)
            self.assertEqual(a.read_bytes(), b.read_bytes())
            (root / "alias").symlink_to(root / "manifest.json")
            with self.assertRaises(ValueError):
                archive_tree(root, Path(d) / "c.zip")


if __name__ == "__main__":
    unittest.main()
