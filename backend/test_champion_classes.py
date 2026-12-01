import copy
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from app.data import champion_loader as catalog
from app.services.nemesis_service import get_nemesis_data


class ChampionClassTests(unittest.TestCase):
    def test_regressions_use_first_official_tag(self):
        for name, expected in {
            "Ambessa": "Fighter", "Locke": "Assassin", "Zaahen": "Fighter",
            "Garen": "Fighter", "Nasus": "Fighter",
        }.items():
            with self.subTest(champion=name):
                self.assertEqual(catalog.get_champion_class(name), expected)

    def test_ids_display_names_and_punctuation_resolve(self):
        for champion in catalog._snapshot["champions"]:
            for name in (champion["id"], champion["name"]):
                with self.subTest(champion=name):
                    self.assertEqual(
                        catalog.get_champion_class(name.upper()), champion["tags"][0],
                    )
        self.assertEqual(catalog.get_champion_class("Wukong"), "Fighter")
        self.assertEqual(catalog.get_champion_class("FiddleSticks"), "Mage")

    def test_unknown_invalid_and_empty_names_are_not_guessed(self):
        for name in ("FutureChampion", "Ambess", "", None):
            with self.subTest(champion=name):
                with self.assertRaises(catalog.UnknownChampionError):
                    catalog.get_champion_class(name)

    def test_empty_or_invalid_catalog_is_rejected(self):
        for entries in ([], [{"id": "Test", "name": "Test", "tags": []}],
                        [{"id": "Test", "name": "Test", "tags": ["Unknown"]}]):
            with self.assertRaises(ValueError):
                catalog._build_index(entries)


class ChampionCatalogRefreshTests(unittest.IsolatedAsyncioTestCase):
    def session(self, payload):
        session = MagicMock()
        contexts = []
        for body in ([catalog._catalog_version], payload):
            response = MagicMock()
            response.json = AsyncMock(return_value=body)
            context = AsyncMock()
            context.__aenter__.return_value = response
            contexts.append(context)
        session.get.side_effect = contexts
        factory = MagicMock()
        factory.return_value.__aenter__ = AsyncMock(return_value=session)
        factory.return_value.__aexit__ = AsyncMock(return_value=False)
        return factory

    async def test_refresh_adds_new_champion_without_changing_existing_entries(self):
        entries = copy.deepcopy(catalog._snapshot["champions"])
        entries.append({"id": "FutureChampion", "name": "Future Champion", "tags": ["Mage"]})
        payload = {"version": catalog._catalog_version, "data": {c["id"]: c for c in entries}}
        with patch.object(catalog, "_class_index", catalog._class_index.copy()), \
             patch.object(catalog, "_last_refresh_attempt", float("-inf")), \
             patch.object(catalog.aiohttp, "ClientSession", self.session(payload)):
            await catalog.ensure_champion_classes(["FutureChampion"])
            self.assertEqual(catalog.get_champion_class("Future Champion"), "Mage")
            self.assertEqual(catalog.get_champion_class("Ambessa"), "Fighter")

    async def test_incomplete_response_keeps_verified_catalog(self):
        payload = {"version": catalog._catalog_version, "data": {}}
        original = catalog._class_index.copy()
        with patch.object(catalog, "_last_refresh_attempt", float("-inf")), \
             patch.object(catalog.aiohttp, "ClientSession", self.session(payload)), \
             self.assertLogs(catalog.logger, level="WARNING"):
            self.assertFalse(await catalog.refresh_champion_catalog())
        self.assertEqual(catalog._class_index, original)

    async def test_network_failure_uses_local_copy_and_limits_retries(self):
        with patch.object(catalog, "_last_refresh_attempt", float("-inf")), \
             patch.object(catalog.aiohttp, "ClientSession", side_effect=catalog.aiohttp.ClientError) as request, \
             self.assertLogs(catalog.logger, level="WARNING"):
            self.assertFalse(await catalog.refresh_champion_catalog())
            self.assertEqual(catalog.get_champion_class("Locke"), "Assassin")
            with self.assertRaises(catalog.UnknownChampionError):
                await catalog.ensure_champion_classes(["FutureChampion"])
            self.assertEqual(request.call_count, 1)

    async def test_known_champions_do_not_require_network(self):
        with patch.object(catalog, "refresh_champion_catalog", new_callable=AsyncMock) as refresh:
            await catalog.ensure_champion_classes(["Ambessa", "Locke"])
            refresh.assert_not_awaited()

    async def test_screenshot_matchups_are_split_into_correct_classes(self):
        cursor = AsyncMock()
        cursor.fetchall.return_value = [
            {"opponent_champion": "Ambessa", "wins": 1, "losses": 4,
             "winrate": 20.0, "is_lane_opponent": 1},
            {"opponent_champion": "Locke", "wins": 1, "losses": 3,
             "winrate": 25.0, "is_lane_opponent": 1},
        ]
        pool = MagicMock()
        connection = MagicMock()
        pool.acquire.return_value.__aenter__.return_value = connection
        connection.cursor.return_value.__aenter__.return_value = cursor
        result = await get_nemesis_data("player", pool)
        self.assertEqual(result["class_stats"], [
            {"class": "Fighter", "wins": 1, "losses": 4, "total": 5, "winrate": 20.0},
            {"class": "Assassin", "wins": 1, "losses": 3, "total": 4, "winrate": 25.0},
        ])
        self.assertEqual(sum(c["total"] for c in result["class_stats"]), 9)


if __name__ == "__main__":
    unittest.main()
