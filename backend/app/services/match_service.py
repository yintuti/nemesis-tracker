import os
import calendar
from datetime import datetime, timezone
import aiohttp
from app.services.riot_client import get_json
from dotenv import load_dotenv
 
load_dotenv()
 
RIOT_API_KEY = os.getenv("RIOT_API_KEY")
MATCH_REGION = "americas"


def three_months_ago(now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    month_index = now.year * 12 + now.month - 1 - 3
    year, month = divmod(month_index, 12)
    month += 1
    day = min(now.day, calendar.monthrange(year, month)[1])
    return int(now.replace(year=year, month=month, day=day).timestamp())
 
 
async def fetch_match_ids(puuid: str, count: int = 200) -> list[str]:
    """
    Fetch the latest ranked solo/duo match IDs
    for the player from the Riot API.
 
    - queue=420: Ranked Solo/Duo
    - count: number of matches, up to 100 per request
    """
    if not 1 <= count <= 200:
        raise ValueError("count must be between 1 and 200")
    url = (
        f"https://{MATCH_REGION}.api.riotgames.com"
        f"/lol/match/v5/matches/by-puuid/{puuid}/ids"
    )
    headers = {"X-Riot-Token": RIOT_API_KEY}
 
    match_ids = []
    start_time = three_months_ago()
    end_time = int(datetime.now(timezone.utc).timestamp())
    start = 0
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as session:
        while start < count:
            page_size = min(100, count - start)
            page = await get_json(session, f"{url}?queue=420&start={start}&count={page_size}&startTime={start_time}&endTime={end_time}", headers)
            match_ids.extend(page)
            start += len(page)
            if len(page) < page_size:
                break
    return list(dict.fromkeys(match_ids))
