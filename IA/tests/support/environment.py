"""Disposable services only. See "Tests" in the README."""

import os

TEST_ADMIN_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://vunlera:vunlera@127.0.0.1:55432/vunlera_ai_test"
)
TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://127.0.0.1:56379/15")
# Its collections of knowledge are dropped. It has no key: that of docker/ refuses the tests.
TEST_QDRANT_URL = os.environ.get("TEST_QDRANT_URL", "http://127.0.0.1:56333")

RUNTIME_ROLE = "vunlera_ai_test_app"
MIGRATION_ROLE = "vunlera_ai_test_migrator"
SERVICE_SECRET = "test-only-service-secret-with-enough-characters"
# Not a secret: only ever encrypts the fake keys of the tests.
ENCRYPTION_KEY = "dGVzdC1vbmx5LWVuY3J5cHRpb24ta2V5LTMyLWJ5dGU="

_location = TEST_ADMIN_URL.rsplit("@", 1)[1]
RUNTIME_URL = f"postgresql://{RUNTIME_ROLE}:runtime-pass@{_location}"
MIGRATION_URL = f"postgresql://{MIGRATION_ROLE}:migration-pass@{_location}"

TEST_ENV = {
    "APP_ENV": "testing",
    "DATABASE_URL": RUNTIME_URL,
    "DATABASE_MIGRATION_URL": MIGRATION_URL,
    "REDIS_URL": TEST_REDIS_URL,
    "SERVICE_AUTH_SECRET": SERVICE_SECRET,
    "CREDENTIAL_ENCRYPTION_KEY": ENCRYPTION_KEY,
}
