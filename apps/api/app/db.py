from sqlmodel import SQLModel, Session, create_engine

from .config import settings

engine = create_engine(
    settings.database_url,
    echo=False,
    connect_args={"check_same_thread": False},
)


def _ensure_column(conn, table: str, column: str, ddl: str) -> None:
    rows = conn.exec_driver_sql(f"PRAGMA table_info({table})").fetchall()
    cols = {r[1] for r in rows}
    if column not in cols:
        conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {ddl}")


def init_db() -> None:
    from . import models  # noqa: F401  ensure tables register
    SQLModel.metadata.create_all(engine)
    # Lightweight migrations for added columns on existing dbs.
    with engine.begin() as conn:
        _ensure_column(conn, "watchlistitem", "exchange", "exchange TEXT NOT NULL DEFAULT 'binance'")
        _ensure_column(conn, "alert", "exchange", "exchange TEXT NOT NULL DEFAULT 'binance'")
        # Discover snapshot — multi-timerange + country/currency/index source.
        _ensure_column(conn, "stocksnapshot", "country", "country TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "stocksnapshot", "currency", "currency TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "stocksnapshot", "index_source", "index_source TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "stocksnapshot", "change_1h", "change_1h REAL")
        _ensure_column(conn, "stocksnapshot", "change_4h", "change_4h REAL")
        _ensure_column(conn, "stocksnapshot", "change_3d", "change_3d REAL")
        _ensure_column(conn, "stocksnapshot", "change_1w", "change_1w REAL")
        _ensure_column(conn, "stocksnapshot", "change_1m", "change_1m REAL")
        _ensure_column(conn, "stocksnapshot", "intraday_updated_at", "intraday_updated_at TIMESTAMP")
        _ensure_column(conn, "stocksnapshot", "next_earnings_date", "next_earnings_date TIMESTAMP")
        _ensure_column(conn, "stocksnapshot", "earnings_updated_at", "earnings_updated_at TIMESTAMP")


def get_session():
    with Session(engine) as session:
        yield session
