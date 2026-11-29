"""Bounded retries for Riot reads, including rate-limit backoff."""
import asyncio
import aiohttp


async def get_json(session, url, headers):
    for attempt in range(6):
        try:
            async with session.get(url, headers=headers) as response:
                if response.status == 200:
                    return await response.json()
                if response.status in (401, 403):
                    raise PermissionError("Riot API key is invalid or expired.")
                if response.status != 429 and response.status < 500:
                    raise RuntimeError(f"Riot API error: {response.status}")
                try:
                    delay = max(1.0, float(response.headers.get("Retry-After", 2 ** attempt)))
                except ValueError:
                    delay = 2 ** attempt
        except (aiohttp.ClientError, asyncio.TimeoutError):
            delay = 2 ** attempt
        if attempt < 5:
            await asyncio.sleep(delay)
    raise RuntimeError("Riot API unavailable after retries; try again later.")
