from fastapi import APIRouter, HTTPException

from ..data import discover_crypto

router = APIRouter(prefix="/discover/crypto", tags=["discover"])


@router.get("/meta")
def meta():
    try:
        return discover_crypto.get_meta()
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("")
def snapshot():
    try:
        return {"asset_type": "crypto", **discover_crypto.get_snapshot()}
    except Exception as e:
        raise HTTPException(500, str(e))
