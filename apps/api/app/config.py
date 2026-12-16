from typing import Optional

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../../.env", extra="ignore")

    telegram_bot_token: str = ""
    telegram_chat_id: Optional[int] = None
    database_url: str = "sqlite:///./stock_dash.db"
    cors_origins: str = "http://localhost:3000"
    # Optional. Free signup at https://fred.stlouisfed.org/docs/api/api_key.html
    # When unset, US housing widget will skip Case-Shiller + 30y mortgage.
    fred_api_key: str = ""

    @field_validator("telegram_chat_id", mode="before")
    @classmethod
    def _empty_to_none(cls, v):
        if v in ("", None):
            return None
        return v


settings = Settings()
