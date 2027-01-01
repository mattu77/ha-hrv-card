"""What the auto mode is doing right now (details in the attributes)."""
from __future__ import annotations

import time
from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import ControlEntity

# Live readings that are copied into the attributes. On their own they are
# written at most this often, so a running fan does not add a history row on
# every 10 s check; any other change is written at once.
LIVE = ("humidity_rise", "indoor_temperature", "outdoor_temperature")
LIVE_WRITE_EVERY = 300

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

    _last_key: tuple | None = None
    _last_write = 0.0

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(self.ctl.add_listener(self._changed))

    def _changed(self) -> None:
        attrs = self.ctl.attributes()
        key = (self.ctl.status, tuple((k, repr(v)) for k, v in attrs.items() if k not in LIVE))
        now = time.monotonic()
        if key == self._last_key and now - self._last_write < LIVE_WRITE_EVERY:
            return
        self._last_key, self._last_write = key, now
        self.async_write_ha_state()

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
