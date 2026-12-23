from unittest import TestCase
from unittest.mock import patch

from server.services import language

OPTIONS = {"color": ["Black", "Brown"], "shape": ["Round"], "size": ["Medium"]}


class InterpretationTests(TestCase):
    @patch.object(language, "available", return_value=True)
    @patch.object(language, "infer")
    def test_suggestions_require_matching_source(self, infer, _):
        infer.return_value = language.Suggestions(
            color="Brown", shape="Round", budget=9999, size="Large",
            evidence={"color": "bhura", "budget": "imaginary", "size": "large"},
        )
        result = language.interpret("bhura frame large", OPTIONS, True)
        self.assertEqual(result["needs"].color, "Brown")
        self.assertEqual(result["needs"].shape, "")
        self.assertEqual(result["needs"].size, "")
        self.assertIsNone(result["needs"].budget)
        self.assertEqual(result["needs"].rx, "Unknown")

    @patch.object(language, "available", return_value=True)
    @patch.object(language, "infer", side_effect=TimeoutError)
    def test_fallback(self, *_):
        result = language.interpret("black frame", OPTIONS, True)
        self.assertEqual(result["needs"].color, "Black")
        self.assertEqual(result["engine"], "Rules")
        self.assertTrue(result["warnings"])
