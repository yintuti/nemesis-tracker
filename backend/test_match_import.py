import unittest
from unittest.mock import AsyncMock, patch

from app.services.match_service import fetch_match_ids, three_months_ago
from datetime import datetime, timezone
from app.services.riot_client import get_json


class MatchImportTests(unittest.IsolatedAsyncioTestCase):
    def test_three_calendar_months_handles_month_end(self):
        now = datetime(2026, 5, 31, 12, tzinfo=timezone.utc)
        expected = datetime(2026, 2, 28, 12, tzinfo=timezone.utc)
        self.assertEqual(three_months_ago(now), int(expected.timestamp()))

    async def test_two_pages_of_solo_duo_matches(self):
        pages = [[f"match-{i}" for i in range(100)], [f"match-{i}" for i in range(100, 200)]]
        with patch("app.services.match_service.get_json", new_callable=AsyncMock, side_effect=pages) as request:
            result = await fetch_match_ids("player")
        self.assertEqual(len(result), 200)
        self.assertIn("queue=420&start=0&count=100", request.call_args_list[0].args[1])
        self.assertIn("queue=420&start=100&count=100", request.call_args_list[1].args[1])
        from urllib.parse import urlparse, parse_qs
        first = parse_qs(urlparse(request.call_args_list[0].args[1]).query)
        second = parse_qs(urlparse(request.call_args_list[1].args[1]).query)
        self.assertEqual(first['startTime'], second['startTime'])
        self.assertEqual(first['endTime'], second['endTime'])
        self.assertAlmostEqual(int(first['startTime'][0]), three_months_ago(), delta=2)

    async def test_short_history_stops_pagination(self):
        with patch("app.services.match_service.get_json", new_callable=AsyncMock, return_value=["one"]) as request:
            self.assertEqual(await fetch_match_ids("player"), ["one"])
            self.assertEqual(request.await_count, 1)

    async def test_rate_limit_retries_after_required_delay(self):
        from unittest.mock import MagicMock
        limited = MagicMock(status=429, headers={"Retry-After": "120"})
        success = MagicMock(status=200)
        success.json = AsyncMock(return_value=["ok"])
        contexts = []
        for response in (limited, success):
            context = AsyncMock()
            context.__aenter__.return_value = response
            contexts.append(context)
        session = MagicMock()
        session.get.side_effect = contexts
        with patch("app.services.riot_client.asyncio.sleep", new_callable=AsyncMock) as sleep:
            self.assertEqual(await get_json(session, "url", {}), ["ok"])
            sleep.assert_awaited_once_with(120)


if __name__ == "__main__":
    unittest.main()
