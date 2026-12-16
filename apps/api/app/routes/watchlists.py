from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..db import get_session
from ..models import Watchlist, WatchlistItem

router = APIRouter()


class WatchlistCreate(BaseModel):
    name: str


class WatchlistUpdate(BaseModel):
    name: str


class ItemCreate(BaseModel):
    symbol: str
    asset_type: str
    exchange: str = "binance"


class ItemMove(BaseModel):
    # Target watchlist (may equal the current one for in-list reorder) and the
    # desired index *among the other items* of that target list.
    target_watchlist_id: int
    new_index: int


@router.get("/watchlists")
def list_watchlists(session: Session = Depends(get_session)):
    wls = session.exec(
        select(Watchlist).order_by(Watchlist.sort_order, Watchlist.id)
    ).all()
    out = []
    for wl in wls:
        items = session.exec(
            select(WatchlistItem)
            .where(WatchlistItem.watchlist_id == wl.id)
            .order_by(WatchlistItem.sort_order, WatchlistItem.id)
        ).all()
        out.append(
            {
                "id": wl.id,
                "name": wl.name,
                "sort_order": wl.sort_order,
                "items": items,
            }
        )
    return out


@router.post("/watchlists")
def create_watchlist(body: WatchlistCreate, session: Session = Depends(get_session)):
    wl = Watchlist(name=body.name)
    session.add(wl)
    session.commit()
    session.refresh(wl)
    return wl


@router.patch("/watchlists/{wid}")
def rename_watchlist(
    wid: int, body: WatchlistUpdate, session: Session = Depends(get_session)
):
    wl = session.get(Watchlist, wid)
    if not wl:
        raise HTTPException(404, "not found")
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "name required")
    wl.name = name
    session.add(wl)
    session.commit()
    session.refresh(wl)
    return wl


@router.delete("/watchlists/{wid}")
def delete_watchlist(wid: int, session: Session = Depends(get_session)):
    wl = session.get(Watchlist, wid)
    if not wl:
        raise HTTPException(404, "not found")
    items = session.exec(
        select(WatchlistItem).where(WatchlistItem.watchlist_id == wid)
    ).all()
    for it in items:
        session.delete(it)
    session.delete(wl)
    session.commit()
    return {"ok": True}


@router.post("/watchlists/{wid}/items")
def add_item(
    wid: int, body: ItemCreate, session: Session = Depends(get_session)
):
    wl = session.get(Watchlist, wid)
    if not wl:
        raise HTTPException(404, "watchlist not found")
    if body.asset_type not in ("crypto", "stock"):
        raise HTTPException(400, "asset_type must be crypto|stock")
    # Stocks have a placeholder exchange; the real listing exchange
    # ("NASDAQ", "Vienna"...) that comes back from Yahoo search is irrelevant
    # for our data path (yfinance handles routing by symbol suffix).
    if body.asset_type == "stock":
        exchange = "binance"
    else:
        exchange = (body.exchange or "binance").lower()
        if exchange not in ("binance", "mexc"):
            raise HTTPException(400, "exchange must be binance|mexc")
    item = WatchlistItem(
        watchlist_id=wid,
        symbol=body.symbol.upper(),
        asset_type=body.asset_type,
        exchange=exchange,
    )
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.delete("/watchlists/{wid}/items/{iid}")
def remove_item(wid: int, iid: int, session: Session = Depends(get_session)):
    item = session.get(WatchlistItem, iid)
    if not item or item.watchlist_id != wid:
        raise HTTPException(404, "not found")
    session.delete(item)
    session.commit()
    return {"ok": True}


def _ordered_items(session: Session, wid: int) -> list[WatchlistItem]:
    return list(
        session.exec(
            select(WatchlistItem)
            .where(WatchlistItem.watchlist_id == wid)
            .order_by(WatchlistItem.sort_order, WatchlistItem.id)
        ).all()
    )


@router.patch("/watchlists/{wid}/items/{iid}/move")
def move_item(
    wid: int, iid: int, body: ItemMove, session: Session = Depends(get_session)
):
    """Move an item within or across watchlists, then renumber sort_order
    contiguously (0..n) in both the source and target lists."""
    item = session.get(WatchlistItem, iid)
    if not item or item.watchlist_id != wid:
        raise HTTPException(404, "item not found")
    target = session.get(Watchlist, body.target_watchlist_id)
    if not target:
        raise HTTPException(404, "target watchlist not found")

    src_wid = item.watchlist_id
    item.watchlist_id = body.target_watchlist_id

    # Target order: every item already in the target list except the one being
    # moved, with `item` spliced in at the clamped requested index.
    others = [
        it for it in _ordered_items(session, body.target_watchlist_id) if it.id != iid
    ]
    idx = max(0, min(body.new_index, len(others)))
    ordered = others[:idx] + [item] + others[idx:]
    for i, it in enumerate(ordered):
        it.sort_order = i
        session.add(it)

    # Renumber the source list too — removing an item leaves a gap otherwise.
    if src_wid != body.target_watchlist_id:
        for i, it in enumerate(_ordered_items(session, src_wid)):
            it.sort_order = i
            session.add(it)

    session.commit()
    return {"ok": True}
