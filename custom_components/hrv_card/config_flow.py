"""Config flow: one click; the options say which entities the auto mode uses."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import selector

from .const import (
    CONF_BYPASS,
    CONF_COOL_SPEED,
    CONF_EXTRACT_HUMIDITY,
    CONF_EXTRACT_TEMP,
    CONF_FAN_SPEED,
    CONF_INDOOR_TEMP,
    CONF_OUTDOOR_TEMP,
    CONF_SAMPLE_GAP,
    CONF_SAMPLE_TIME,
    CONF_VENT_SPEED,
    DEFAULT_COOL_SPEED,
    DEFAULT_SAMPLE_GAP,
    DEFAULT_SAMPLE_TIME,
    DEFAULT_VENT_SPEED,
    DOMAIN,
)


class HrvCardConfigFlow(ConfigFlow, domain=DOMAIN):
    """Add the card provider."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(title="HRV Card", data={})
        return self.async_show_form(step_id="user")

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return HrvOptionsFlow()


class HrvOptionsFlow(OptionsFlow):
    """The unit's entities (empty = found by their ESPHome names) and the auto mode speeds."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        opts = self.config_entry.options

        def sugg(key: str) -> dict[str, Any]:
            return {"suggested_value": opts[key]} if opts.get(key) else {}

        def ent(domains: list[str], device_class: str | None = None) -> selector.EntitySelector:
            cfg = selector.EntitySelectorConfig(domain=domains, device_class=device_class) if device_class \
                else selector.EntitySelectorConfig(domain=domains)
            return selector.EntitySelector(cfg)

        def num(lo: int, hi: int, unit: str) -> selector.NumberSelector:
            cfg: dict[str, Any] = {"min": lo, "max": hi, "step": 1, "mode": selector.NumberSelectorMode.BOX}
            if unit:
                cfg["unit_of_measurement"] = unit
            return selector.NumberSelector(selector.NumberSelectorConfig(**cfg))

        temp = ["sensor", "input_number"]
        schema = vol.Schema({
            vol.Optional(CONF_FAN_SPEED, description=sugg(CONF_FAN_SPEED)): ent(["number", "input_number", "select", "input_select"]),
            vol.Optional(CONF_BYPASS, description=sugg(CONF_BYPASS)): ent(["switch", "input_boolean"]),
            vol.Optional(CONF_EXTRACT_HUMIDITY, description=sugg(CONF_EXTRACT_HUMIDITY)): ent(["sensor", "input_number"]),
            vol.Optional(CONF_EXTRACT_TEMP, description=sugg(CONF_EXTRACT_TEMP)): ent(temp),
            vol.Optional(CONF_OUTDOOR_TEMP, description=sugg(CONF_OUTDOOR_TEMP)): ent(temp),
            vol.Optional(CONF_INDOOR_TEMP, description=sugg(CONF_INDOOR_TEMP)): ent(temp),
            vol.Optional(CONF_VENT_SPEED, default=opts.get(CONF_VENT_SPEED, DEFAULT_VENT_SPEED)): num(1, 10, ""),
            vol.Optional(CONF_COOL_SPEED, default=opts.get(CONF_COOL_SPEED, DEFAULT_COOL_SPEED)): num(1, 10, ""),
            vol.Optional(CONF_SAMPLE_TIME, default=opts.get(CONF_SAMPLE_TIME, DEFAULT_SAMPLE_TIME)): num(30, 900, "s"),
            vol.Optional(CONF_SAMPLE_GAP, default=opts.get(CONF_SAMPLE_GAP, DEFAULT_SAMPLE_GAP)): num(3, 120, "min"),
        })
        return self.async_show_form(step_id="init", data_schema=schema)
