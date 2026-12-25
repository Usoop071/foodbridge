from datetime import datetime, timezone

# Authentication is handled by Clerk. Local User rows keep a non-null placeholder in the legacy
# password_hash column so older SQLite databases (where the column is NOT NULL) keep working.
UNUSED_PASSWORD_HASH = "!clerk-managed"


def utcnow() -> datetime:
    """Naive UTC timestamp used consistently across SQLite and PostgreSQL."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
