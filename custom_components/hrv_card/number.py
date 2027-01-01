"""Settings of the auto mode and the auto bypass."""
from __future__ import annotations

from homeassistant.components.number import NumberDeviceClass, NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import PERCENTAGE, UnitOfTemperature, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import SETTINGS
from .entity import ControlEntity

KINDS = {
    "vent_interval": ("mdi:timer-sync-outline", UnitOfTime.MINUTES, None),
    "vent_duration": ("mdi:timer-outline", UnitOfTime.MINUTES, None),
    "humidity_rise": ("mdi:water-percent-alert", PERCENTAGE, None),
    "bypass_indoor": ("mdi:home-thermometer-outline", UnitOfTemperature.CELSIUS, NumberDeviceClass.TEMPERATURE),
    "bypass_outdoor": ("mdi:thermometer", UnitOfTemperature.CELSIUS, NumberDeviceClass.TEMPERATURE),
}


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([SettingNumber(entry.runtime_data, key) for key in SETTINGS])


class SettingNumber(ControlEntity, NumberEntity):
    _attr_mode = NumberMode.BOX

    def __init__(self, ctl, key: str) -> None:
        super().__init__(ctl, key)
        self._key = key
        _d, lo, hi, step = SETTINGS[key]
        icon, unit, dc = KINDS[key]
        self._attr_native_min_value = lo
        self._attr_native_max_value = hi
        self._attr_native_step = step
        self._attr_icon = icon
        self._attr_native_unit_of_measurement = unit
        self._attr_device_class = dc

    @property
    def native_value(self) -> float:
        return self.ctl.setting(self._key)

    async def async_set_native_value(self, value: float) -> None:
        await self.ctl.set_setting(self._key, value)
