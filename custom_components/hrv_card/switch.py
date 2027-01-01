"""Auto bypass: free cooling in summer."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .entity import ControlEntity


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([AutoBypassSwitch(entry.runtime_data, "auto_bypass")])


class AutoBypassSwitch(ControlEntity, SwitchEntity):
    _attr_icon = "mdi:snowflake-thermometer"

    @property
    def is_on(self) -> bool:
        return self.ctl.auto_bypass

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.ctl.set_auto_bypass(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.ctl.set_auto_bypass(False)
