from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings, loaded from environment or backend/.env."""

    app_name: str = "FoodBridge API"
    environment: str = "development"
    # SQLite is the zero-setup default. Set DATABASE_URL to a PostgreSQL DSN in production:
    # postgresql+psycopg://foodbridge:password@localhost:5432/foodbridge
    database_url: str = "sqlite:///./foodbridge.db"

    # Clerk authentication. CLERK_SECRET_KEY verifies session tokens via Clerk's JWKS and
    # fetches user emails/names. CLERK_JWT_KEY is optional (PEM public key) for networkless checks.
    clerk_secret_key: str = ""
    clerk_jwt_key: str = ""
    clerk_authorized_parties: str = ""

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    osrm_base_url: str = "https://router.project-osrm.org"
    osrm_timeout_seconds: float = 3.0
    routing_mode: str = "osrm"  # "osrm" tries OSRM then falls back; "fallback" uses local haversine heuristic
    seed_demo_data: bool = True

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def clerk_authorized_party_list(self) -> list[str]:
        configured = [origin.strip() for origin in self.clerk_authorized_parties.split(",") if origin.strip()]
        return configured or self.cors_origin_list

    @property
    def clerk_configured(self) -> bool:
        return bool(self.clerk_secret_key.strip() or self.clerk_jwt_key.strip())

    @property
    def is_production(self) -> bool:
        return self.environment.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
