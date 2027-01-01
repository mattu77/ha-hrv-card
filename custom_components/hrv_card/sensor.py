"""What the auto mode is doing right now (details in the attributes)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import ControlEntity

STATES = ["manual", "idle", "ventilating", "sampling", "drying", "cooling", "offline", "no_unit"]
ICONS = {"drying": "mdi:water-percent-alert", "cooling": "mdi:snowflake-thermometer", "sampling": "mdi:water-search",
         "ventilating": "mdi:fan", "idle": "mdi:fan-clock", "offline": "mdi:lan-disconnect", "no_unit": "mdi:help-circle-outline"}


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([StatusSensor(entry.runtime_data, "status")])


class StatusSensor(ControlEntity, SensorEntity):
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = STATES
    # readings that change every few seconds stay out of the history
    _unrecorded_attributes = frozenset({
        "humidity_rise", "indoor_temperature", "outdoor_temperature", "phase_ends", "next_ventilation",
        "last_action_at", "last_sample_at", "entities", "target_speed",
    })

    @property
    def available(self) -> bool:
        return True

    @property
    def native_value(self) -> str:
        return self.ctl.status

    @property
    def icon(self) -> str:
        return ICONS.get(self.ctl.status, "mdi:hand-back-right-outline")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return self.ctl.attributes()
