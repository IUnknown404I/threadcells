import shutil

import pytest
from pydantic import ValidationError

from cli_agent_orchestrator.models.disk_policy import DiskPolicy
from cli_agent_orchestrator.services.operations_service import _root_disk_status

GIB = 1024**3


@pytest.mark.parametrize(
    "mode,values",
    [
        ("used_percent", (70, 70, 92)),
        ("used_percent", (70, 85, 101)),
        ("free_gib", (1, 2, 3)),
        ("free_gib", (10, 5, 0)),
        ("free_gib", (32, 3, True)),
        ("free_gib", (32, 3.2, 1)),
    ],
)
def test_disk_invalid_order_or_units(mode, values):
    with pytest.raises(ValidationError):
        DiskPolicy(mode=mode, warning=values[0], danger=values[1], critical=values[2])


@pytest.mark.parametrize(
    "free,expected",
    [
        (200 * GIB, "GREEN"),
        (30 * GIB + 1, "GREEN"),
        (30 * GIB, "YELLOW"),
        (8 * GIB, "YELLOW"),
        (7 * GIB, "RED"),
        (3 * GIB, "CRITICAL"),
    ],
)
def test_exact_free_space_is_independent_of_used_percentage(free, expected):
    total = 5000 * GIB
    result = _root_disk_status(
        {"disk_policy": {"mode": "free_gib", "warning": 30, "danger": 7, "critical": 3}},
        disk_usage=shutil._ntuple_diskusage(total, total - free, free),
    )
    assert result["state"] == expected


def test_small_disk_and_custom_percent():
    disk = shutil._ntuple_diskusage(20 * GIB, 11 * GIB, 9 * GIB)
    assert _root_disk_status({}, disk_usage=disk)["state"] == "YELLOW"
    disk = shutil._ntuple_diskusage(100 * GIB, 88 * GIB, 12 * GIB)
    assert _root_disk_status({}, disk_usage=disk)["state"] == "RED"
    assert (
        _root_disk_status(
            {"disk_policy": {"mode": "used_percent", "warning": 80, "danger": 90, "critical": 95}},
            disk_usage=disk,
        )["state"]
        == "YELLOW"
    )
