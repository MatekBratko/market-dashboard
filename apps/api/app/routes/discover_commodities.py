from fastapi import APIRouter, HTTPException

from ..data import discover_commodities

router = APIRouter(prefix="/discover/commodities", tags=["discover"])


@router.get("/meta")
def meta():
    try:
        return discover_commodities.get_meta()
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("")
def snapshot():
    try:
        return {"asset_type": "commodity", **discover_commodities.get_snapshot()}
    except Exception as e:
        raise HTTPException(500, str(e))
