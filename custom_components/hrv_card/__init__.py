"""HRV Card (heat recovery ventilation).

This integration has no entities of its own. It only serves a dashboard card
and loads it in the frontend; the card shows the ventilation unit entities you map
in its configuration.

It can be added from the UI, or with a single line in configuration.yaml:

    hrv_card:
"""
from __future__ import annotations

from pathlib import Path

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from .card_loader import async_register_card, async_remove_card
from .const import CARD_FILE, CARD_URL, DOMAIN

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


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
    """Set up from the UI."""
    await _async_register_card(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Nothing to tear down; the card stays loaded until Home Assistant restarts."""
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Drop the card's dashboard resource when the last entry is deleted."""
    others = [e for e in hass.config_entries.async_entries(DOMAIN) if e.entry_id != entry.entry_id]
    if not others:
        await async_remove_card(hass, CARD_URL)
