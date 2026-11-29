from __future__ import annotations

import hashlib
import tempfile
import unittest
from pathlib import Path

from catalog_sources import catalog_files


class CatalogSourcesTest(unittest.TestCase):
    def test_referenced_local_audio_stays_in_inventory_with_integrity_fields(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            fixtures = {
                "cambridge12-test8/Test 8 Section 1.mp3": "src-dee93734959f9049",
                "cambridge12-test8/Test 8 Section 2.mp3": "src-0a0b75aa3e23f649",
                "cambridge12-test8/Test 8 Section 3.mp3": "src-30c188a168c04d59",
                "cambridge12-test8/Test 8 Section 4.mp3": "src-80d094b493483afb",
                "cambridge3-listening/test1-section1.mp3": "src-3dcbe70c850c2e13",
            }
            expected = {}
            for relative, source_id in fixtures.items():
                data = f"synthetic fixture for {relative}".encode()
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
                expected[source_id] = (relative, len(data), hashlib.sha256(data).hexdigest())

            catalog = {entry["sourceId"]: entry for entry in catalog_files({"ieos-data-audio": root})}
            references = {
                "audioSourceIds": list(fixtures.values()),
                "audioRefs": list(fixtures.keys()),
            }
            self.assertEqual(set(references["audioSourceIds"]), set(catalog))
            for source_id, (relative, size, digest) in expected.items():
                self.assertEqual(catalog[source_id]["relativePath"], relative)
                self.assertEqual(catalog[source_id]["bytes"], size)
                self.assertEqual(catalog[source_id]["sha256"], digest)
                self.assertEqual(catalog[source_id]["copyrightRisk"], "likely-third-party")
                self.assertNotIn("rightsStatus", catalog[source_id])
                self.assertNotIn("storagePolicy", catalog[source_id])
            self.assertEqual(references["audioRefs"], [catalog[source_id]["relativePath"] for source_id in references["audioSourceIds"]])


if __name__ == "__main__":
    unittest.main()
