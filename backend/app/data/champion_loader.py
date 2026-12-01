import asyncio
import json
import logging
import re
import time
from pathlib import Path

import aiohttp

DATA_DRAGON_URL = "https://ddragon.leagueoflegends.com"
VALID_CLASSES = {"Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank"}
_REFRESH_RETRY_SECONDS = 60
_refresh_lock = asyncio.Lock()
_last_refresh_attempt = float("-inf")
logger = logging.getLogger(__name__)


class UnknownChampionError(ValueError):
    pass


def _normalize(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.casefold())


def _build_index(champions: list[dict]) -> dict[str, str]:
    if not isinstance(champions, list) or not champions:
        raise ValueError("Champion catalog is empty")
    index = {}
    ids = set()
    for champion in champions:
        if not isinstance(champion, dict):
            raise ValueError("Invalid champion catalog entry")
        champion_id = champion["id"]
        name = champion["name"]
        tags = champion["tags"]
        if (
            not isinstance(champion_id, str) or not champion_id.strip()
            or not isinstance(name, str) or not name.strip()
            or not isinstance(tags, list) or not tags
            or any(not isinstance(tag, str) or tag not in VALID_CLASSES for tag in tags)
            or champion_id in ids
        ):
            raise ValueError("Invalid champion catalog entry")
        ids.add(champion_id)
        for alias in (champion_id, name):
            key = _normalize(alias)
            if not key or (key in index and index[key] != tags[0]):
                raise ValueError("Conflicting champion aliases")
            # Use the first official tag to avoid counting a matchup twice.
            index[key] = tags[0]
    return index


with Path(__file__).with_name("champion_classes.json").open(encoding="utf-8") as file:
    _snapshot = json.load(file)

_class_index = _build_index(_snapshot["champions"])
_catalog_version = _snapshot["version"]


def get_champion_class(champion_name: str) -> str:
    key = _normalize(champion_name) if isinstance(champion_name, str) else ""
    if key not in _class_index:
        raise UnknownChampionError(
            f"Champion {champion_name!r} is missing from the official class catalog "
            f"({_catalog_version}). Statistics cannot be classified reliably."
        )
    return _class_index[key]


async def refresh_champion_catalog() -> bool:
    global _class_index, _catalog_version, _last_refresh_attempt
    async with _refresh_lock:
        if time.monotonic() - _last_refresh_attempt < _REFRESH_RETRY_SECONDS:
            return False
        _last_refresh_attempt = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as session:
                async with session.get(f"{DATA_DRAGON_URL}/api/versions.json") as response:
                    response.raise_for_status()
                    versions = await response.json()
                if not isinstance(versions, list) or not versions:
                    raise ValueError("Invalid Data Dragon versions")
                version = versions[0]
                if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
                    raise ValueError("Invalid Data Dragon version")
                url = f"{DATA_DRAGON_URL}/cdn/{version}/data/en_US/champion.json"
                async with session.get(url) as response:
                    response.raise_for_status()
                    payload = await response.json()
                if not isinstance(payload, dict) or not isinstance(payload.get("data"), dict):
                    raise ValueError("Invalid Data Dragon champion catalog")
                if payload["version"] != version:
                    raise ValueError("Champion catalog version mismatch")
                index = _build_index(list(payload["data"].values()))
                if not _class_index.keys() <= index.keys():
                    raise ValueError("Champion catalog is missing existing champions or aliases")
            # Publish only a completely validated catalog; preserve the local copy on failure.
            _class_index = index
            _catalog_version = version
            return True
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, KeyError, TypeError, IndexError):
            logger.warning(
                "Could not refresh champion classes; keeping verified catalog %s",
                _catalog_version, exc_info=True,
            )
            return False


async def ensure_champion_classes(champion_names: list[str]) -> None:
    try:
        for name in champion_names:
            get_champion_class(name)
    except UnknownChampionError:
        await refresh_champion_catalog()
        for name in champion_names:
            get_champion_class(name)
