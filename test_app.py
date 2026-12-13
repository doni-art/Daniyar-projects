import json
import unittest
from unittest.mock import patch

import app
import mentor_backend as mentor


def batch(start, stop):
    return json.dumps([
        dict(question=f"Question {i}", options=list("ABCD"), answer=i % 4)
        for i in range(start, stop)
    ])


class StudyTests(unittest.TestCase):
    def test_private_routes_require_login(self):
        for path in ("/api/gpa", "/api/history", "/api/plan"):
            status = []
            app.app({"PATH_INFO": path, "REQUEST_METHOD": "GET"},
                    lambda code, headers: status.append(code))
            self.assertEqual(status, ["401 Unauthorized"])

    def test_quiz_limit(self):
        with patch.object(mentor, "llm", return_value=batch(0, 40)):
            quiz = mentor.do_quiz({"text": "Example notes. " * 10, "count": 40})
        self.assertEqual(len(quiz["questions"]), 30)

    def test_quiz_fills_short_response(self):
        with patch.object(mentor, "llm", side_effect=[batch(0, 20), batch(20, 30)]):
            quiz = mentor.do_quiz({"text": "Example notes. " * 10, "count": 30})
        self.assertEqual(len({q["question"] for q in quiz["questions"]}), 30)

    def test_weighted_statistics(self):
        results = [{"score": 4, "total": 5, "ts": 0},
                   {"score": 2, "total": 3, "ts": 0}]
        stats = mentor.compute_stats({"messages": [], "results": results})
        self.assertEqual(stats["avg"], 75)
