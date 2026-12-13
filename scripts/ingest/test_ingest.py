"""Unit tests for official catalog sanitization and spec parsing."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from sanitizer import canonical_key, clean_official_title, clean_summary_text, contains_forbidden_references
from spec_parser import parse_freetogame_requirements, parse_steam_requirements


class OfficialCatalogTests(unittest.TestCase):
    def test_title_and_summary_cleaning(self):
        self.assertEqual(clean_official_title("Marvel&#39;s Spider-Man: Miles Morales"), "Marvel's Spider-Man: Miles Morales")
        self.assertEqual(canonical_key("Marvel's Spider-Man 2"), "marvelsspiderman2")
        summary = clean_summary_text("<p>Swing through <strong>NYC</strong>.</p>", "Spider-Man")
        self.assertEqual(summary, "Swing through NYC.")

    def test_steam_and_freetogame_parsers(self):
        steam_reqs = {
            "minimum": "<strong>Minimum:</strong><br><ul class=\"bb_ul\"><li><strong>OS:</strong> Windows 10 64-bit</li><li><strong>Processor:</strong> Intel Core i3-4160</li><li><strong>Memory:</strong> 8 GB RAM</li><li><strong>Graphics:</strong> NVIDIA GTX 950</li><li><strong>Storage:</strong> 75 GB available space</li></ul>",
            "recommended": "<strong>Recommended:</strong><br><ul class=\"bb_ul\"><li><strong>OS:</strong> Windows 10 64-bit</li><li><strong>Processor:</strong> Intel Core i5-4670</li><li><strong>Memory:</strong> 16 GB RAM</li><li><strong>Graphics:</strong> NVIDIA GTX 1060 6GB</li><li><strong>Storage:</strong> 75 GB available space</li></ul>",
        }
        parsed = parse_steam_requirements(steam_reqs)
        self.assertEqual(parsed["minimum"]["ramGB"], 8)
        self.assertEqual(parsed["minimum"]["storageGB"], 75)
        self.assertEqual(parsed["recommended"]["ramGB"], 16)
        self.assertIn("GTX 1060", parsed["recommended"]["gpu"])

        ftg = parse_freetogame_requirements({
            "os": "Windows 10 64-bit",
            "processor": "Intel Core i3",
            "memory": "6 GB RAM",
            "graphics": "GTX 660",
            "storage": "50 GB",
        })
        self.assertEqual(ftg["minimum"]["ramGB"], 6)
        self.assertEqual(ftg["minimum"]["storageGB"], 50)

    def test_forbidden_source_audit(self):
        self.assertEqual(contains_forbidden_references('{"sources":["Steam Store"]}'), [])
        self.assertIn("gamedrive", contains_forbidden_references("gamedrive"))
        self.assertIn("oceanofgames", contains_forbidden_references("oceanofgames"))


if __name__ == "__main__":
    unittest.main()
