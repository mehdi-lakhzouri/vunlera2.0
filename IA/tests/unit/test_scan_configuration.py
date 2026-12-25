from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.exceptions import AppError
from app.modules.scans.configuration import (
    BALANCED,
    FAST,
    EffectiveConfiguration,
    ScanScope,
    ScanSettings,
    limits,
    resolve,
)
from app.modules.scans.enums import ScanPreset, ScanType
from app.modules.scans.schemas import ScanIn

SCOPE = ScanScope(
    revision=1,
    base_url="https://shop.example.com",
    allowed_origins=["https://shop.example.com"],
    include_paths=["/"],
    exclude_paths=[],
)


def custom(**sections):
    return ScanSettings.model_validate(sections)


def effective(settings=BALANCED, **fields):
    known = {
        "type": ScanType.BASELINE,
        "preset": ScanPreset.CUSTOM,
        "scope": SCOPE,
        "active_policy": None,
        "authentication": None,
        "zap_version": "2.17.1",
    }
    sections = {name: getattr(settings, name) for name in ScanSettings.model_fields}
    return EffectiveConfiguration.model_validate(known | sections | fields)


@pytest.mark.parametrize("scan_type", ScanType)
def test_each_preset_suits_each_type(scan_type):
    assert resolve(scan_type, ScanPreset.FAST, None) == FAST
    assert resolve(scan_type, ScanPreset.BALANCED, None) == BALANCED
    assert resolve(scan_type, ScanPreset.CUSTOM, None) == BALANCED


def test_only_balanced_opens_a_browser():
    assert not FAST.client_spider.enabled
    assert BALANCED.client_spider.enabled
    assert not FAST.ajax_spider.enabled
    assert not BALANCED.ajax_spider.enabled


def test_a_customization_keeps_the_rest_of_balanced():
    settings = resolve(
        ScanType.BASELINE, ScanPreset.CUSTOM, custom(traditionalSpider={"maxDepth": 9})
    )
    assert settings.traditional_spider.max_depth == 9
    assert settings.traditional_spider.thread_count == BALANCED.traditional_spider.thread_count
    assert settings.client_spider == BALANCED.client_spider


@pytest.mark.parametrize("preset", [ScanPreset.FAST, ScanPreset.BALANCED])
def test_a_named_preset_cannot_be_customized(preset):
    with pytest.raises(AppError):
        resolve(ScanType.BASELINE, preset, custom())


@pytest.mark.parametrize(
    ("scan_type", "sections", "field"),
    [
        (ScanType.DISCOVERY, {"passiveScan": {}}, "customization.passiveScan"),
        (ScanType.ACTIVE, {"passiveScan": {}}, "customization.passiveScan"),
        (ScanType.ACTIVE, {"clientSpider": {"enabled": True}}, "customization.clientSpider"),
        (ScanType.ACTIVE, {"ajaxSpider": {"enabled": True}}, "customization.ajaxSpider"),
        (ScanType.ACTIVE, {"traditionalSpider": {"enabled": False}}, "customization"),
        (
            ScanType.BASELINE,
            {"traditionalSpider": {"enabled": False}, "clientSpider": {"enabled": False}},
            "customization",
        ),
    ],
)
def test_refuses_choices_that_contradict_the_type(scan_type, sections, field):
    with pytest.raises(AppError) as refusal:
        resolve(scan_type, ScanPreset.CUSTOM, custom(**sections))
    assert refusal.value.details[0]["field"] == field


def test_every_limit_holds_and_nothing_is_unlimited():
    bounds = limits()
    assert len(bounds) == 21
    for field, minimum, maximum in bounds:
        section, name = field.split(".")
        assert minimum >= 1
        for value in (minimum, maximum):
            custom(**{section: {name: value}})
        for value in (0, minimum - 1, maximum + 1):
            with pytest.raises(ValidationError):
                custom(**{section: {name: value}})


@pytest.mark.parametrize(
    "sections",
    [
        {"safeguards": {"onlyInScope": False}},
        {"traditionalSpider": {"submitForms": True}},
        {"clientSpider": {"scopeCheck": "FLEXIBLE"}},
        {"clientSpider": {"browser": "chrome"}},
        {"ajaxSpider": {"allowedResources": [".*"]}},
        {"passiveScan": {"alertThreshold": "OFF"}},
        {"passiveScan": {"rules": [{"pluginId": 1, "alertThreshold": "DEFAULT"}]}},
        {"passiveScan": {"rules": [{"pluginId": 1, "alertThreshold": "OFF"}] * 2}},
        {"allowedOrigins": ["https://evil.example"]},
    ],
)
def test_no_customization_reaches_a_safeguard_or_an_unknown_setting(sections):
    with pytest.raises(ValidationError):
        custom(**sections)


def test_the_preset_deep_does_not_exist_yet():
    with pytest.raises(ValidationError):
        ScanIn.model_validate(
            {"id": str(uuid4()), "name": "x", "type": "BASELINE", "preset": "DEEP"}
        )


def test_an_effective_configuration_is_frozen_and_reproducible():
    one = effective()
    assert one.digest() == effective().digest()
    assert EffectiveConfiguration.model_validate(one.model_dump(mode="json")).digest() == (
        one.digest()
    )
    assert effective(FAST).digest() != one.digest()
    assert effective(scope=SCOPE.model_copy(update={"revision": 2})).digest() != one.digest()
    with pytest.raises(ValidationError):
        one.type = ScanType.FULL
    with pytest.raises(ValidationError):
        effective(safeguards={"onlyInScope": False})
