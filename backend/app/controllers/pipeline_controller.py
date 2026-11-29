from fastapi import HTTPException
import asyncio
from aiomysql import Pool
from app.services.pipeline_service import run_pipeline


async def handle_run_pipeline(
    game_name: str,
    tag_line: str,
    pool: Pool,
    match_count: int = 200,
) -> dict:
    try:
        return await asyncio.wait_for(run_pipeline(game_name, tag_line, pool, match_count), timeout=240)
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Import timed out. Saved matches are retained; retry to continue.")
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")
