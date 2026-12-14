"""Unit tests for official catalog sanitization and spec parsing."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cyri_source import infer_cyri_genres, parse_cyri_page
from sanitizer import canonical_key, clean_official_title, clean_summary_text, contains_forbidden_references
from spec_parser import parse_freetogame_requirements, parse_html_requirements_block, parse_steam_requirements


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
        self.assertEqual(contains_forbidden_references('{"sources":["Steam Store","SystemRequirementsLab"]}'), [])
        self.assertIn("gamedrive", contains_forbidden_references("gamedrive"))
        self.assertIn("oceanofgames", contains_forbidden_references("oceanofgames"))

    def test_cyri_html_and_spec_field_guards(self):
        sample_ul = """
        <ul>
          <li><strong>CPU</strong>: Intel Core i5-8400</li>
          <li><strong>CPU SPEED</strong>: Info</li>
          <li><strong>RAM</strong>: 12 GB</li>
          <li><strong>VIDEO CARD</strong>: NVIDIA GeForce GTX 1060 3GB</li>
          <li><strong>DEDICATED VIDEO RAM</strong>: 3072 MB</li>
          <li><strong>OS</strong>: Windows 10</li>
          <li><strong>FREE DISK SPACE</strong>: 60 GB</li>
        </ul>
        """
        parsed_block = parse_html_requirements_block(sample_ul)
        self.assertEqual(parsed_block["cpu"], "Intel Core i5-8400")
        self.assertEqual(parsed_block["ramGB"], 12)
        self.assertEqual(parsed_block["storageGB"], 60)
        self.assertEqual(parsed_block["gpu"], "NVIDIA GeForce GTX 1060 3GB")

        cyri_html = f"""
        <html>
          <head>
            <meta property="og:image" content="https://s3.amazonaws.com/content.systemrequirementslab.com/global/assets/images/boxshots/ref_default/elden-ring-system-requirements.jpg" />
          </head>
          <body>
            <h1><strong>Elden Ring System Requirements</strong></h1>
            <p>Check the Elden Ring system requirements. Can I Run it? System requirements Lab runs millions of PC requirements tests on over 19,000 games a month.</p>
            <p>Explore the Lands Between in this fantasy action RPG released in 2022.</p>
            <div id="cyri-original-analysis">
              <h2>Here are the Elden Ring System Requirements (Minimum)</h2>
              {sample_ul}
              <h2>Elden Ring Recommended Requirements</h2>
              <ul>
                <li><strong>CPU</strong>: Intel Core i7-8700K</li>
                <li><strong>RAM</strong>: 16 GB</li>
                <li><strong>VIDEO CARD</strong>: NVIDIA GeForce GTX 1070 8GB</li>
                <li><strong>DEDICATED VIDEO RAM</strong>: 8 GB</li>
                <li><strong>OS</strong>: Windows 10/11</li>
                <li><strong>FREE DISK SPACE</strong>: 60 GB</li>
              </ul>
            </div>
          </body>
        </html>
        """
        parsed_page = parse_cyri_page(cyri_html, 18888, "elden-ring")
        self.assertIsNotNone(parsed_page)
        assert parsed_page is not None
        self.assertEqual(parsed_page["title"], "Elden Ring")
        self.assertEqual(parsed_page["year"], 2022)
        self.assertEqual(parsed_page["requirements"]["minimum"]["ramGB"], 12)
        self.assertEqual(parsed_page["requirements"]["recommended"]["ramGB"], 16)
        self.assertIn("boxshots", parsed_page["coverImage"])
        self.assertIn("Lands Between", parsed_page["description"])

        genres = infer_cyri_genres("VALORANT", "tactical shooter game", [])
        self.assertIn("Shooter", genres)


if __name__ == "__main__":
    unittest.main()
