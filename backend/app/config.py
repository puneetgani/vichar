from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="VICHAR_", extra="ignore")

    environment: Literal["development", "production"] = "development"
    database_url: str
    jwt_secret: str = Field(min_length=32)
    jwt_expire_days: int = 30
    # The API map stays private unless this is turned on for local development.
    enable_docs: bool = False
    # No SMS provider yet: this code signs anyone in, so it stays empty outside local development.
    dev_otp: str = ""

    anthropic_api_key: str | None = Field(default=None, validation_alias="ANTHROPIC_API_KEY")
    # With both of these set, Claude is reached through Microsoft Foundry instead.
    anthropic_foundry_api_key: str | None = Field(
        default=None, validation_alias="ANTHROPIC_FOUNDRY_API_KEY"
    )
    anthropic_foundry_resource: str | None = Field(
        default=None, validation_alias="ANTHROPIC_FOUNDRY_RESOURCE"
    )
    # On Foundry this is the deployment name.
    ai_model: str = "claude-opus-5-5"
    # Foundry deployments hosted on Azure only accept this basic version.
    research_search_tool: str = "web_search_20250305"
    research_cooldown_hours: int = 24
    upload_dir: str = "uploads"
    # The address people reach in a browser, used for join links and link previews.
    public_base_url: str = "http://127.0.0.1:8020"

    # Workers multiplied by (pool + overflow) must stay under Postgres max_connections.
    db_pool_size: int = 10
    db_max_overflow: int = 10
    db_pool_timeout_seconds: int = 10
    db_statement_timeout_ms: int = 15_000
    db_lock_timeout_ms: int = 5_000
    db_idle_transaction_timeout_ms: int = 30_000

    # Limits per person or address. See app/rate_limits.py.
    otp_failures_per_phone: int = 5
    otp_failures_per_ip: int = 30
    otp_failure_window_minutes: int = 15
    otp_requests_per_phone: int = 5
    otp_requests_per_ip: int = 30
    pools_per_day: int = 10
    reports_per_day: int = 3
    ai_mentions_per_hour: int = 20
    uploads_per_day: int = 100
    upload_mb_per_day: int = 300
    quote_checks_per_day: int = 10
    coach_per_day: int = 10
    shared_quotes_per_day: int = 20
    seller_offers_per_day: int = 30

    nudge_idle_hours: int = 24
    nudge_interval_seconds: int = 600
    run_nudger: bool = True
    run_report_worker: bool = True
    report_workers: int = 2

    @model_validator(mode="after")
    def refuse_unsafe_production(self) -> "Settings":
        if self.environment == "production" and self.dev_otp:
            raise ValueError("VICHAR_DEV_OTP signs in to any account, so it can't be set in production")
        if self.environment == "production" and self.enable_docs:
            raise ValueError("VICHAR_ENABLE_DOCS can't be on in production")
        return self


API_PREFIX = "/api/v1"

settings = Settings()
