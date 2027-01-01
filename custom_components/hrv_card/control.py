"""Automatic ventilation for the heat recovery unit.

Auto mode (the `mode` select set to auto) drives the fan speed:

* Ventilation - the fan runs at the ventilation speed for `vent_duration` minutes every
  `vent_interval` minutes.
* Humidity samples - the extract-air sensor sits inside the unit, so while the fan stands still
  it reads the stale air there, not the house. Every run of the fan therefore gives one sample:
  the extract humidity once the fan has run for `sample_time` seconds. Between ventilation runs
  the fan is started for a short sample whenever it has stood still for `sample_gap` minutes, or
  at once when the stale reading climbs fast (a shower nearby).
* Drying - the usual humidity (baseline) follows the samples, slowly upwards and faster
  downwards. A reading `humidity_rise` %RH above it keeps the fan running one speed above
  ventilation, at the top speed from 1.75 times the rise (or 85 %RH). Drying ends when the
  humidity is back within a quarter of the rise, or within half of it and no longer falling
  (after 10 minutes at the least); after 90 minutes it gives up and takes the current level as
  the new baseline.

Auto bypass (the `auto_bypass` switch, in either mode) opens the bypass for free cooling while
indoors is warmer than `bypass_indoor` and outdoors is cooler than indoors but at least
`bypass_outdoor`, and closes it otherwise. In auto mode the fan then runs at the cooling speed.
The indoor temperature is the extract air temperature after `sample_time` seconds of running,
unless an indoor sensor is configured.

The decisions are made by `AutoLogic`, which knows nothing about Home Assistant (it is fed
readings and a monotonic clock), so it can be tested on its own. `HrvController` reads the
entities, runs it every few seconds and sends the commands.
"""
from __future__ import annotations

import logging
import math
import time
from collections import deque
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, Callable

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_call_later, async_track_state_change_event, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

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
    MODES,
    SETTINGS,
)

_LOGGER = logging.getLogger(__name__)

TICK = timedelta(seconds=10)
BAD = ("unknown", "unavailable", "", None)

# drying
TOP_FACTOR = 1.75  # rise (times the threshold) that asks for the top speed
TOP_HUMIDITY = 85.0  # %RH that asks for the top speed (with at least half the rise)
DRY_MIN = 600  # s, shortest drying
DRY_MAX = 5400  # s, longest drying; then the baseline is raised
DRY_END_HOLD = 120  # s the humidity must stay low before drying ends
PLATEAU_STEP = 0.5  # %RH the humidity must fall to count as still falling
PLATEAU_TIME = 600  # s without falling that ends drying near the baseline
DOWNSHIFT_HOLD = 180  # s a lower speed must be enough before it is used
BASE_TAU_UP = 3 * 3600  # s, how slowly the baseline follows a higher humidity
BASE_TAU_DOWN = 1800  # s, and a lower one
STALE_WINDOW = 300  # s; a rise of the threshold within this time while the fan stands still samples at once
STALE_SETTLE = 300  # s after the fan stops before the stale reading is watched
# free cooling
COOL_MARGIN_ON = 1.0  # K outdoors must be below indoors to start
COOL_MARGIN_OFF = 0.5  # K; hysteresis on every limit when stopping
COOL_HOLD = 600  # s between cooling on/off changes
INDOOR_MAX_AGE = 2700  # s an indoor reading from the extract sensor stays valid
# commands
SPEED_GAP = 20  # s between fan speed commands
BYPASS_GAP = 60  # s between bypass commands


@dataclass
class Inputs:
    """One set of readings for AutoLogic."""

    speed: int | None  # current fan speed; None = unit offline
    bypass: bool | None
    rh: float | None  # extract air humidity (any time)
    t_extract: float | None
    t_outdoor: float | None
    t_indoor: float | None  # a real indoor sensor, if configured


class AutoLogic:
    """The decisions of auto mode and auto bypass (no Home Assistant inside)."""

    def __init__(self) -> None:
        self.mode = "manual"
        self.auto_bypass = False
        self.settings: dict[str, float] = {k: float(v[0]) for k, v in SETTINGS.items()}
        self.vent_speed = DEFAULT_VENT_SPEED
        self.cool_speed = DEFAULT_COOL_SPEED
        self.max_speed = 3
        self.sample_time = DEFAULT_SAMPLE_TIME
        self.sample_gap = DEFAULT_SAMPLE_GAP * 60
        # humidity
        self.baseline: float | None = None
        self._base_at: float | None = None
        self.last_sample: float | None = None
        self.last_sample_t: float | None = None
        self.rise: float | None = None
        self.dry = 0  # drying speed, 0 = not drying
        self._dry_since = 0.0
        self._dry_low_since: float | None = None
        self._lower_since: float | None = None
        self._dry_min: float | None = None
        self._dry_min_at = 0.0
        self._stale: deque[tuple[float, float]] = deque()
        # fan run tracking
        self._run_since: float | None = None
        self._off_since: float | None = None
        self._sampled = False
        self._vent_start: float | None = None
        self.sample_until = 0.0
        self.sample_reason: str | None = None
        # cooling
        self.cooling = False
        self._cool_changed = -1e9
        self.indoor: float | None = None
        self._indoor_at: float | None = None
        self.outdoor: float | None = None
        # results
        self.status = "manual"
        self.target_speed: int | None = None

    # ---- settings ---------------------------------------------------------
    def set_mode(self, mode: str, now: float) -> None:
        if mode == "auto" and self.mode != "auto":
            self._vent_start = None  # start with a ventilation run (it also gives a sample)
            self.dry = 0
            self.sample_until = 0.0
        self.mode = mode

    def set_auto_bypass(self, on: bool) -> None:
        self.auto_bypass = on
        if not on:
            self.cooling = False
            self._cool_changed = -1e9

    def vent_next(self) -> float | None:
        if self._vent_start is None:
            return None
        return self._vent_start + self.settings["vent_interval"] * 60

    def vent_until(self) -> float:
        return 0.0 if self._vent_start is None else self._vent_start + self.settings["vent_duration"] * 60

    # ---- one decision -----------------------------------------------------
    def evaluate(self, now: float, inp: Inputs) -> tuple[int | None, bool | None]:
        """Return (wanted fan speed, wanted bypass); None leaves it as it is."""
        self.target_speed = None
        if inp.speed is None:
            self.status = "offline"
            return None, None
        thr = self.settings["humidity_rise"]

        # is the fan running, and for how long
        running = inp.speed > 0
        if running:
            if self._run_since is None:
                self._run_since = now
                self._sampled = False
            self._off_since = None
            self._stale.clear()
        else:
            if self._off_since is None:
                self._off_since = now
            self._run_since = None
        settled = running and now - self._run_since >= self.sample_time
        live_rh = inp.rh if settled else None

        # indoor and outdoor temperature
        if inp.t_indoor is not None:
            self.indoor, self._indoor_at = inp.t_indoor, now
        elif settled and inp.t_extract is not None:
            self.indoor, self._indoor_at = inp.t_extract, now
        elif self._indoor_at is not None and now - self._indoor_at > INDOOR_MAX_AGE:
            self.indoor = None
        self.outdoor = inp.t_outdoor

        # a humidity sample once per run
        if settled and not self._sampled and inp.rh is not None:
            self._sampled = True
            self.sample_until = 0.0
            self._take_sample(now, inp.rh, thr)

        # drying (auto mode only)
        if self.mode == "auto":
            if live_rh is not None and self.baseline is not None:
                self.rise = live_rh - self.baseline
                self._drying(now, live_rh, thr)
            if not running:
                self._watch_stale(now, inp.rh, thr)
        else:
            self.dry = 0

        # free cooling through the bypass
        self._cooling(now)

        want_bypass = self.cooling if self.auto_bypass else None
        if self.mode != "auto":
            self.status = "manual"
            return None, want_bypass

        # ventilation schedule
        nxt = self.vent_next()
        if nxt is None or now >= nxt:
            self._vent_start = now
        # a sample while the fan has stood still long enough, unless ventilation comes soon
        if (not running and self.sample_until <= now and self._off_since is not None
                and now - self._off_since >= self.sample_gap
                and (self.vent_next() or now) - now > self.sample_time + 120):
            self._start_sample(now, "interval")

        want = 0
        status = "idle"
        if now < self.sample_until:
            want, status = self.vent_speed, "sampling"
        if now < self.vent_until():
            want, status = self.vent_speed, "ventilating"
        if self.dry:
            want, status = max(want, self.dry), "drying"
        if self.cooling:
            want, status = max(want, self.cool_speed), "cooling" if not self.dry or self.cool_speed >= self.dry else "drying"
        self.status = status
        self.target_speed = min(want, self.max_speed)
        return self.target_speed, want_bypass

    def _start_sample(self, now: float, reason: str) -> None:
        self.sample_until = now + self.sample_time + 60
        self.sample_reason = reason

    def _take_sample(self, now: float, rh: float, thr: float) -> None:
        self.last_sample, self.last_sample_t = rh, now
        if self.baseline is None:
            self.baseline, self._base_at = rh, now
            return
        self.rise = rh - self.baseline
        if self.dry or self.rise >= thr:
            self._base_at = now  # a raised level does not count as usual
            return
        dt = max(0.0, now - (self._base_at or now))
        tau = BASE_TAU_UP if rh > self.baseline else BASE_TAU_DOWN
        self.baseline += (rh - self.baseline) * (1 - math.exp(-dt / tau))
        self._base_at = now

    def _level(self, rise: float, rh: float, thr: float) -> int:
        if rise >= TOP_FACTOR * thr or (rh >= TOP_HUMIDITY and rise >= thr / 2):
            return self.max_speed
        if rise >= thr:
            return min(self.max_speed, self.vent_speed + 1)
        return 0

    def _drying(self, now: float, rh: float, thr: float) -> None:
        rise = rh - self.baseline
        level = self._level(rise, rh, thr)
        if not self.dry:
            if level:
                self.dry, self._dry_since = level, now
                self._dry_low_since = self._lower_since = None
                self._dry_min, self._dry_min_at = rh, now
            return
        if now - self._dry_since >= DRY_MAX:
            self.baseline = max(self.baseline, rh)  # cannot dry further: this is the usual level now
            self._base_at = now
            self.dry = 0
            return
        # The reading keeps falling for a while after the sample point even in a dry house, so the
        # end needs the humidity close to the baseline, or no longer falling once it is near.
        if self._dry_min is None or rh < self._dry_min - PLATEAU_STEP:
            self._dry_min, self._dry_min_at = rh, now
        near = rise < thr / 4 or (rise < thr / 2 and now - self._dry_min_at >= PLATEAU_TIME)
        if near:
            self._dry_low_since = self._dry_low_since or now
            if now - self._dry_low_since >= DRY_END_HOLD and now - self._dry_since >= DRY_MIN:
                self.dry = 0
                return
        else:
            self._dry_low_since = None
        if level > self.dry:
            self.dry, self._lower_since = level, None
        elif level < self.dry:
            self._lower_since = self._lower_since or now
            if now - self._lower_since >= DOWNSHIFT_HOLD:
                self.dry = max(level, min(self.max_speed, self.vent_speed + 1))
                self._lower_since = None
        else:
            self._lower_since = None

    def _watch_stale(self, now: float, rh: float | None, thr: float) -> None:
        if rh is None or self._off_since is None or now - self._off_since < STALE_SETTLE:
            return
        self._stale.append((now, rh))
        while self._stale and now - self._stale[0][0] > STALE_WINDOW:
            self._stale.popleft()
        low = min(v for _, v in self._stale)
        if rh - low >= thr and self.sample_until <= now:
            self._start_sample(now, "humidity_jump")
            self._stale.clear()

    def _cooling(self, now: float) -> None:
        if not self.auto_bypass:
            self.cooling = False
            return
        tin, tout = self.indoor, self.outdoor
        if tin is None or tout is None:
            if tout is None and self.cooling and now - self._cool_changed >= COOL_HOLD:
                self.cooling, self._cool_changed = False, now
            return  # no fresh indoor reading: keep what was decided
        lim_in, lim_out = self.settings["bypass_indoor"], self.settings["bypass_outdoor"]
        if self.cooling:
            want = tin >= lim_in - COOL_MARGIN_OFF and tout >= lim_out - COOL_MARGIN_OFF and tout <= tin - COOL_MARGIN_OFF
        else:
            want = tin > lim_in and tout >= lim_out and tout <= tin - COOL_MARGIN_ON
        if want != self.cooling and now - self._cool_changed >= COOL_HOLD:
            self.cooling, self._cool_changed = want, now


class HrvController:
    """Reads the unit's entities, runs AutoLogic and sends the commands."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.opts = {**entry.data, **entry.options}
        self._store: Store = Store(hass, 1, f"{DOMAIN}.control")
        self.logic = AutoLogic()
        self.logic.vent_speed = int(self.opts.get(CONF_VENT_SPEED, DEFAULT_VENT_SPEED))
        self.logic.cool_speed = int(self.opts.get(CONF_COOL_SPEED, DEFAULT_COOL_SPEED))
        self.logic.sample_time = int(self.opts.get(CONF_SAMPLE_TIME, DEFAULT_SAMPLE_TIME))
        self.logic.sample_gap = int(self.opts.get(CONF_SAMPLE_GAP, DEFAULT_SAMPLE_GAP)) * 60
        self.ids: dict[str, str] = {}
        self.last_action: str | None = None
        self.last_action_at = None
        self.last_error: str | None = None
        self._last_speed_cmd = -1e9
        self._last_bypass_cmd = -1e9
        self._sample_wall = None
        self._listeners: list[Callable[[], None]] = []
        self._unsubs: list[CALLBACK_TYPE] = []
        self._soon: CALLBACK_TYPE | None = None
        self._busy = False
        self._again = False
        # fixed link between the monotonic clock and wall time, so the times shown do not jitter
        self._mono0 = time.monotonic()
        self._wall0 = dt_util.utcnow()

    # ---- setup -----------------------------------------------------------
    async def async_setup(self) -> None:
        data = await self._store.async_load() or {}
        now = time.monotonic()
        self.logic.set_mode(data.get("mode") if data.get("mode") in MODES else "manual", now)
        self.logic.set_auto_bypass(bool(data.get("auto_bypass", False)))
        for key, (_d, lo, hi, _s) in SETTINGS.items():
            if isinstance(data.get(key), (int, float)):
                self.logic.settings[key] = min(hi, max(lo, float(data[key])))
        if isinstance(data.get("baseline"), (int, float)):
            self.logic.baseline = float(data["baseline"])
            self.logic._base_at = now
        self._resolve()
        watch = [self.ids[k] for k in ("fan_speed", "bypass", "extract_humidity", "extract_temp", "outdoor_temp",
                                       "indoor_temp") if k in self.ids]
        if watch:
            self._unsubs.append(async_track_state_change_event(self.hass, watch, self._changed))
        self._unsubs.append(async_track_time_interval(self.hass, self._tick, TICK, name=f"{DOMAIN} control"))
        self._run_soon(5)

    async def async_unload(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self._soon:
            self._soon()
            self._soon = None
        await self._save()

    def _resolve(self) -> None:
        """Entities from the options, else the usual ESPHome names of the unit."""
        reg = er.async_get(self.hass)
        ents = [e for e in reg.entities.values() if not e.disabled_by]
        guesses = {
            CONF_FAN_SPEED: ("number", ("_fan_speed",)),
            CONF_BYPASS: ("switch", ("_bypass",)),
            CONF_EXTRACT_HUMIDITY: ("sensor", ("_return_air_humidity", "_extract_air_humidity")),
            CONF_EXTRACT_TEMP: ("sensor", ("_return_air_temperature", "_extract_air_temperature")),
        }
        for key in (CONF_FAN_SPEED, CONF_BYPASS, CONF_EXTRACT_HUMIDITY, CONF_EXTRACT_TEMP, CONF_OUTDOOR_TEMP,
                    CONF_INDOOR_TEMP):
            if self.opts.get(key):
                self.ids[key] = self.opts[key]
            elif key in guesses:
                domain, ends = guesses[key]
                hits = sorted(e.entity_id for e in ents if e.platform == "esphome" and e.domain == domain
                              and e.entity_id.endswith(ends))
                if hits:
                    self.ids[key] = hits[0]

    # ---- state for entities ----------------------------------------------
    @property
    def available(self) -> bool:
        return CONF_FAN_SPEED in self.ids

    @property
    def mode(self) -> str:
        return self.logic.mode

    @property
    def auto_bypass(self) -> bool:
        return self.logic.auto_bypass

    @property
    def status(self) -> str:
        return self.logic.status

    def setting(self, key: str) -> float:
        return self.logic.settings[key]

    def add_listener(self, fn: Callable[[], None]) -> Callable[[], None]:
        self._listeners.append(fn)
        return lambda: self._listeners.remove(fn)

    def _notify(self) -> None:
        for fn in list(self._listeners):
            fn()

    def _wall(self, mono: float | None) -> str | None:
        if mono is None:
            return None
        return (self._wall0 + timedelta(seconds=round(mono - self._mono0))).isoformat(timespec="seconds")

    def attributes(self) -> dict[str, Any]:
        lg = self.logic
        now = time.monotonic()
        auto = lg.mode == "auto"
        r1 = lambda v: None if v is None else round(v, 1)  # noqa: E731
        phase_end = None
        if auto and lg.status == "ventilating":
            phase_end = self._wall(lg.vent_until())
        elif auto and lg.status == "sampling":
            phase_end = self._wall(lg.sample_until)
        return {
            "mode": lg.mode,
            "auto_bypass": lg.auto_bypass,
            "target_speed": lg.target_speed,
            "drying_speed": lg.dry or None,
            "cooling": lg.cooling,
            "baseline_humidity": r1(lg.baseline),
            "humidity_rise": r1(lg.rise) if lg.rise is not None and auto else None,
            "last_sample": r1(lg.last_sample),
            "last_sample_at": self._sample_wall.isoformat(timespec="seconds") if self._sample_wall else None,
            "sample_reason": lg.sample_reason if lg.status == "sampling" else None,
            "indoor_temperature": r1(lg.indoor),
            "outdoor_temperature": r1(lg.outdoor),
            "phase_ends": phase_end,
            "next_ventilation": self._wall(lg.vent_next()) if auto and lg.vent_next() and lg.vent_next() > now else None,
            "entities": dict(self.ids),
            "last_action": self.last_action,
            "last_action_at": self.last_action_at.isoformat(timespec="seconds") if self.last_action_at else None,
            "last_error": self.last_error,
        }

    async def _save(self) -> None:
        lg = self.logic
        await self._store.async_save({
            "mode": lg.mode, "auto_bypass": lg.auto_bypass, "baseline": lg.baseline, **lg.settings,
        })

    async def set_mode(self, mode: str) -> None:
        if mode not in MODES:
            raise ValueError(mode)
        self.logic.set_mode(mode, time.monotonic())
        self.last_error = None
        await self._save()
        self._notify()
        self._run_soon(0.5)

    async def set_auto_bypass(self, on: bool) -> None:
        was_cooling = self.logic.cooling
        self.logic.set_auto_bypass(on)
        await self._save()
        if not on and was_cooling and self._bool(CONF_BYPASS):
            await self._call_bypass(False, "bypass closed: auto bypass off")
        self._notify()
        self._run_soon(0.5)

    async def set_setting(self, key: str, value: float) -> None:
        _d, lo, hi, _s = SETTINGS[key]
        self.logic.settings[key] = min(hi, max(lo, float(value)))
        await self._save()
        self._notify()
        self._run_soon(0.5)

    # ---- readings ---------------------------------------------------------
    def _state(self, key: str):
        eid = self.ids.get(key)
        st = self.hass.states.get(eid) if eid else None
        return None if st is None or st.state in BAD else st

    def _num(self, key: str) -> float | None:
        st = self._state(key)
        try:
            return float(st.state) if st is not None else None
        except ValueError:
            return None

    def _bool(self, key: str) -> bool | None:
        st = self._state(key)
        return None if st is None else st.state in ("on", "open", "true")

    def _max_speed(self) -> int:
        st = self._state(CONF_FAN_SPEED)
        if st is not None:
            opts = st.attributes.get("options")
            if opts:
                vals = [int(float(o)) for o in opts if str(o).replace(".", "", 1).isdigit()]
                if vals:
                    return max(vals)
            top = st.attributes.get("max")
            if isinstance(top, (int, float)) and 1 <= top <= 10:
                return int(top)
        return 3

    def _inputs(self) -> Inputs:
        speed = self._num(CONF_FAN_SPEED)
        return Inputs(
            speed=None if speed is None else int(round(speed)),
            bypass=self._bool(CONF_BYPASS),
            rh=self._num(CONF_EXTRACT_HUMIDITY),
            t_extract=self._num(CONF_EXTRACT_TEMP),
            t_outdoor=self._num(CONF_OUTDOOR_TEMP),
            t_indoor=self._num(CONF_INDOOR_TEMP),
        )

    # ---- control ------------------------------------------------------------
    @callback
    def _changed(self, event: Event) -> None:
        self._run_soon(2)

    @callback
    def _run_soon(self, delay: float) -> None:
        if self._soon:
            self._soon()

        @callback
        def _go(_now) -> None:
            self._soon = None
            self.hass.async_create_task(self._control())

        self._soon = async_call_later(self.hass, delay, _go)

    async def _tick(self, _now=None) -> None:
        await self._control()

    async def _control(self) -> None:
        if self._busy:
            self._again = True  # decide once more when the running decision ends
            return
        self._busy = True
        try:
            while True:
                self._again = False
                await self._decide()
                if not self._again:
                    break
        finally:
            self._busy = False
            self._notify()

    async def _decide(self) -> None:
        if not self.available:
            self.logic.status = "no_unit"
            return
        lg = self.logic
        lg.max_speed = self._max_speed()
        inp = self._inputs()
        sample_t = lg.last_sample_t
        base = lg.baseline
        want_speed, want_bypass = lg.evaluate(time.monotonic(), inp)
        if lg.last_sample_t != sample_t:
            self._sample_wall = dt_util.utcnow()
        if base is None and lg.baseline is not None:
            await self._save()
        now = time.monotonic()
        if want_bypass is not None and CONF_BYPASS in self.ids and inp.bypass is not None and want_bypass != inp.bypass:
            if now - self._last_bypass_cmd >= BYPASS_GAP:
                self._last_bypass_cmd = now
                await self._call_bypass(want_bypass, "bypass opened: free cooling" if want_bypass else "bypass closed")
        if want_speed is not None and inp.speed is not None and want_speed != inp.speed:
            if now - self._last_speed_cmd >= SPEED_GAP:
                self._last_speed_cmd = now
                await self._call_speed(want_speed, f"fan speed {want_speed} ({lg.status})")

    async def _call(self, domain: str, service: str, data: dict[str, Any], label: str) -> bool:
        try:
            await self.hass.services.async_call(domain, service, data, blocking=True)
        except Exception as err:  # noqa: BLE001 - report whatever the unit's integration raised
            self.last_error = f"{label}: {err}"
            _LOGGER.warning("HRV auto: %s failed: %s", label, err)
            return False
        self.last_action, self.last_action_at, self.last_error = label, dt_util.utcnow(), None
        _LOGGER.debug("HRV auto: %s", label)
        return True

    async def _call_speed(self, speed: int, label: str) -> None:
        eid = self.ids[CONF_FAN_SPEED]
        domain = eid.split(".")[0]
        if domain in ("number", "input_number"):
            await self._call(domain, "set_value", {"entity_id": eid, "value": speed}, label)
        elif domain in ("select", "input_select"):
            st = self.hass.states.get(eid)
            opts = (st.attributes.get("options") if st else None) or []
            option = next((o for o in opts if str(o).replace(".", "", 1).isdigit() and int(float(o)) == speed), None)
            if option is not None:
                await self._call(domain, "select_option", {"entity_id": eid, "option": option}, label)

    async def _call_bypass(self, on: bool, label: str) -> None:
        eid = self.ids.get(CONF_BYPASS)
        if not eid:
            return
        domain = eid.split(".")[0]
        if domain in ("switch", "input_boolean"):
            await self._call(domain, "turn_on" if on else "turn_off", {"entity_id": eid}, label)
