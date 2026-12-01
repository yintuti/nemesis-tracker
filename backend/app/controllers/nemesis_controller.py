from fastapi import HTTPException
from aiomysql import Pool
from app.services.nemesis_service import get_nemesis_data
from app.data.champion_loader import UnknownChampionError


async def handle_get_nemesis(puuid: str, pool: Pool) -> dict:
    try:
        return await get_nemesis_data(puuid, pool)
    except UnknownChampionError:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")
