"""Environment contract for the data-server-only GMS client."""

from __future__ import annotations

from pathlib import Path

from pydantic import Field, HttpUrl
from pydantic_settings import BaseSettings, SettingsConfigDict


AI_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
DEFAULT_GMS_MODEL = "gpt-5-nano"


class GMSSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=AI_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    api_key: str = Field(alias="GMS_API_KEY", min_length=1)
    base_url: HttpUrl = Field(
        default="https://gms.ssafy.io/gmsapi/api.openai.com/v1",
        alias="GMS_BASE_URL",
    )
    model: str = Field(default=DEFAULT_GMS_MODEL, alias="GMS_MODEL", min_length=1)

    @property
    def chat_completions_url(self) -> str:
        return f"{str(self.base_url).rstrip('/')}/chat/completions"
