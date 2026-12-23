"""Fictional boundary checks for the approved ASK JOB correction helper."""

import unittest

from ask_job_corrections import corrected_job, quadrant_from_scores


class JobCorrectionTests(unittest.TestCase):
    def setUp(self):
        self.rules = {"90000001": {
            "nik": "90000001", "name": "Contoh Fiktif", "start_date": "2026-04-15",
            "through_month": "2026-11", "expected_job_name": ["Frontliner_Reguler"],
            "from_job": "CS SAR", "to_job": "CS",
        }}

    def test_month_boundary(self):
        args = ("90000001", "Contoh Fiktif", "CS SAR", "Frontliner_Reguler", self.rules)
        self.assertEqual(corrected_job("2026-03", *args), ("CS SAR", False))
        self.assertEqual(corrected_job("2026-04", *args), ("CS", True))
        self.assertEqual(corrected_job("2026-11", *args), ("CS", True))
        self.assertEqual(corrected_job("2026-12", *args), ("CS SAR", False))

    def test_existing_cs_and_identity_guard(self):
        self.assertEqual(corrected_job("2026-05", "90000001", "Contoh Fiktif", "CS",
                                       "Frontliner_Reguler", self.rules), ("CS", False))
        with self.assertRaisesRegex(ValueError, "identity mismatch"):
            corrected_job("2026-05", "90000001", "Orang Lain", "CS SAR",
                          "Frontliner_Reguler", self.rules)

    def test_quadrant_from_scores(self):
        self.assertEqual(quadrant_from_scores("100", "100", "100"),
                         ("HAHAKO (HA)", "Dipertahankan"))
        self.assertEqual(quadrant_from_scores("70", "75", "90"),
                         ("LOHAKO (LA)", "++ Skill, Attitude"))
        self.assertIsNone(quadrant_from_scores("", "75", "90"))


if __name__ == "__main__":
    unittest.main()
