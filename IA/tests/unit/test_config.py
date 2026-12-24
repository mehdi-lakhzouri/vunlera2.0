import pytest

from app.core.config import ConfigurationError, load_settings

PRODUCTION = {
    "app_env": "production",
    "database_url": "postgresql://vunlera_ai:S7rongPassw0rd@db:5432/vunlera",
    "redis_url": "rediss://:S7rongPassw0rd@cache:6379/2",
    "service_auth_secret": "k" * 48,
}


@pytest.mark.parametrize(
    ("app_env", "log_level", "log_format", "swagger"),
    [
        ("development", "DEBUG", "console", True),
        ("testing", "WARNING", "console", True),
        ("production", "INFO", "json", False),
    ],
)
def test_defaults_follow_the_environment(app_env, log_level, log_format, swagger):
    settings = load_settings(**PRODUCTION | {"app_env": app_env})
    assert settings.log_level == log_level
    assert settings.log_format == log_format
    assert settings.swagger_enabled is swagger
    assert (settings.app_host, settings.app_port) == ("127.0.0.1", 8000)


def test_variables_override_the_defaults(monkeypatch):
    monkeypatch.setenv("APP_PORT", "9100")
    monkeypatch.setenv("SWAGGER_ENABLED", "false")
    settings = load_settings()
    assert settings.app_port == 9100
    assert settings.swagger_enabled is False


def test_an_unknown_environment_is_refused(monkeypatch):
    monkeypatch.setenv("APP_ENV", "staging")
    with pytest.raises(ConfigurationError, match="APP_ENV"):
        load_settings()


def test_an_empty_value_is_a_missing_value(monkeypatch):
    monkeypatch.setenv("QDRANT_URL", "")
    assert load_settings().qdrant_url is None
    monkeypatch.setenv("REDIS_URL", "")
    with pytest.raises(ConfigurationError, match="REDIS_URL"):
        load_settings()


def test_every_problem_is_listed_at_once(monkeypatch):
    names = ("DATABASE_URL", "REDIS_URL", "SERVICE_AUTH_SECRET")
    for name in names:
        monkeypatch.delenv(name)
    with pytest.raises(ConfigurationError) as error:
        load_settings()
    assert all(name in str(error.value) for name in names)


def test_an_error_never_repeats_a_value():
    with pytest.raises(ConfigurationError) as error:
        load_settings(service_auth_secret="short-secret", database_url="mysql://u:hunter2@db/x")
    message = str(error.value)
    assert "SERVICE_AUTH_SECRET" in message
    assert "DATABASE_URL" in message
    assert "short-secret" not in message
    assert "hunter2" not in message


def test_origins_are_normalised():
    settings = load_settings(trusted_origins="http://localhost:3000/, https://app.vunlera.io")
    assert settings.trusted_origins == ("http://localhost:3000", "https://app.vunlera.io")


@pytest.mark.parametrize("origins", ["*", "localhost:3000", "https://app.vunlera.io/path"])
def test_unsafe_origins_are_refused(origins):
    with pytest.raises(ConfigurationError, match="TRUSTED_ORIGINS"):
        load_settings(trusted_origins=origins)


def test_no_zap_address_is_approved_by_default():
    assert load_settings().zap_allowed_origins == ()


@pytest.mark.parametrize("origins", ["*", "http://zap:8080/path", "http://user:pass@zap:8080"])
def test_unsafe_zap_addresses_are_refused(origins):
    with pytest.raises(ConfigurationError, match="ZAP_ALLOWED_ORIGINS"):
        load_settings(zap_allowed_origins=origins)


def test_authentication_tests_are_closed_by_default():
    settings = load_settings()
    assert settings.zap_ca_file is None
    assert settings.auth_test_allowed_origins == ()
    assert not settings.zap_egress_restricted
    assert not settings.zap_script_transfer_enabled


def test_the_certificate_of_zap_is_read_at_startup(tmp_path):
    (tmp_path / "ca.pem").write_text("not a certificate")
    for name in ("ca.pem", "missing.pem"):
        with pytest.raises(ConfigurationError, match="ZAP_CA_FILE"):
            load_settings(zap_ca_file=tmp_path / name)


def test_the_soft_limit_comes_before_the_hard_one():
    with pytest.raises(ConfigurationError, match="WORKER_SOFT_TIME_LIMIT_SECONDS"):
        load_settings(worker_soft_time_limit_seconds=300, worker_time_limit_seconds=300)


def test_a_safe_production_setup_is_accepted():
    assert load_settings(**PRODUCTION).is_production


@pytest.mark.parametrize(
    ("variable", "value"),
    [
        ("database_url", "postgresql://vunlera_ai@db:5432/vunlera"),
        ("database_url", "postgresql://vunlera_ai:change-me@db:5432/vunlera"),
        ("redis_url", "redis://cache:6379/2"),
        ("service_auth_secret", "change-me-" + "x" * 40),
        ("trusted_origins", "http://app.vunlera.io"),
        ("log_format", "console"),
        ("app_reload", True),
    ],
)
def test_an_unsafe_production_setup_is_refused(variable, value):
    with pytest.raises(ConfigurationError, match=variable.upper()):
        load_settings(**PRODUCTION | {variable: value})


def test_production_needs_a_qdrant_key():
    with pytest.raises(ConfigurationError, match="QDRANT_API_KEY"):
        load_settings(**PRODUCTION | {"qdrant_url": "https://qdrant:6333"})
