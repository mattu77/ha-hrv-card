"""Ventilation mode: manual or auto."""
from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import MODES
from .entity import ControlEntity

ICONS = {"manual": "mdi:hand-back-right-outline", "auto": "mdi:fan-auto"}


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([ModeSelect(entry.runtime_data, "mode")])


class ModeSelect(ControlEntity, SelectEntity):
    _attr_options = MODES

    @property
    def current_option(self) -> str:
        return self.ctl.mode

    @property
    def icon(self) -> str:
        return ICONS[self.ctl.mode]

    async def async_select_option(self, option: str) -> None:
        await self.ctl.set_mode(option)
