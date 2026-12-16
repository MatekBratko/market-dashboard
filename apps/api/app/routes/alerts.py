from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import Alert

router = APIRouter()


class AlertCreate(BaseModel):
    symbol: str
    asset_type: str
    condition: str  # above | below
    price: float
    exchange: str = "binance"


class AlertPatch(BaseModel):
    active: bool | None = None


@router.get("/alerts")
def list_alerts(session: Session = Depends(get_session)):
    return session.exec(select(Alert).order_by(Alert.id.desc())).all()


@router.post("/alerts")
def create_alert(body: AlertCreate, session: Session = Depends(get_session)):
    if body.condition not in ("above", "below"):
        raise HTTPException(400, "condition must be above|below")
    if body.asset_type not in ("crypto", "stock"):
        raise HTTPException(400, "asset_type must be crypto|stock")
    exchange = (body.exchange or "binance").lower()
    if exchange not in ("binance", "mexc"):
        raise HTTPException(400, "exchange must be binance|mexc")
    a = Alert(
        symbol=body.symbol.upper(),
        asset_type=body.asset_type,
        exchange=exchange,
        condition=body.condition,
        price=body.price,
    )
    session.add(a)
    session.commit()
    session.refresh(a)
    return a


@router.patch("/alerts/{aid}")
def patch_alert(
    aid: int, body: AlertPatch, session: Session = Depends(get_session)
):
    a = session.get(Alert, aid)
    if not a:
        raise HTTPException(404, "not found")
    if body.active is not None:
        a.active = body.active
    session.add(a)
    session.commit()
    session.refresh(a)
    return a


@router.delete("/alerts/{aid}")
def delete_alert(aid: int, session: Session = Depends(get_session)):
    a = session.get(Alert, aid)
    if not a:
        raise HTTPException(404, "not found")
    session.delete(a)
    session.commit()
    return {"ok": True}
