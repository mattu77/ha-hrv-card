"""HRV Card (heat recovery ventilation).

Serves a dashboard card for a ventilation unit and, when added from the UI, runs the auto
mode (ventilation runs, humidity sampling and drying) and the auto bypass for summer cooling;
see control.py. The card shows the unit's entities you map in its configuration.

With a single line in configuration.yaml it only serves the card, without the auto mode:

    hrv_card:
"""
from __future__ import annotations

from pathlib import Path

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from .card_loader import async_register_card, async_remove_card
from .const import CARD_FILE, CARD_URL, DOMAIN
from .control import HrvController

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
PLATFORMS = [Platform.SELECT, Platform.SWITCH, Platform.NUMBER, Platform.SENSOR]


async def _async_register_card(hass: HomeAssistant) -> None:
    """Serve the card and load it in the frontend (once)."""
    if hass.data.get(DOMAIN):
        return
    hass.data[DOMAIN] = True
    integration = await async_get_integration(hass, DOMAIN)
    await async_register_card(
        hass, DOMAIN, CARD_URL, Path(__file__).parent / "frontend" / CARD_FILE, str(integration.version)
    )


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up from configuration.yaml (the key alone is enough)."""
    if DOMAIN in config:
        await _async_register_card(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up from the UI: the card plus the auto mode entities."""
    await _async_register_card(hass)
    ctl = HrvController(hass, entry)
    await ctl.async_setup()
    entry.runtime_data = ctl
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    return True


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Stop the auto mode; the card stays loaded until Home Assistant restarts."""
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        await entry.runtime_data.async_unload()
    return ok


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Drop the card's dashboard resource when the last entry is deleted."""
    others = [e for e in hass.config_entries.async_entries(DOMAIN) if e.entry_id != entry.entry_id]
    if not others:
        await async_remove_card(hass, CARD_URL)
