# HRV Card for Home Assistant

A dashboard card for a heat recovery ventilation unit (HRV / MVHR, Polish
*rekuperator*). In the same style as the heat pump, inverter and battery cards,
it shows how the air moves:
- outdoor air goes through the heat exchanger, or past it through the bypass,
  into the house;
- extract air from the house goes through the exchanger and out.

![HRV card in auto mode, drying after a shower, with the settings open](docs/card.png)

*Rendered from made-up demo values.*

Each node is coloured by its air temperature. When the outdoor, supply and
extract temperatures are known, the exchanger shows its heat-recovery
efficiency. Below the diagram are fan-speed and bypass buttons, and detail tiles
with humidity, dew point, absolute humidity and the moisture removed.

This repository is a small Home Assistant integration. It serves the card and
registers it as a dashboard resource itself, so nothing has to be added by hand.
It works with any ventilation unit whose values are in Home Assistant, for
example ESPHome, Modbus or Tuya.

Added from the UI, it also gives the unit an **auto mode** and an **auto
bypass** for summer cooling (see below).

## Install

1. Copy `custom_components/hrv_card` into your Home Assistant
   `config/custom_components/` folder (or add this repository to HACS as a
   custom repository) and restart Home Assistant.
2. *Settings → Devices & services → Add integration → HRV Card*. The unit's
   entities are found by their usual ESPHome names; anything else (and the
   outdoor temperature the auto bypass needs) is set in the integration's
   *Configure* dialog. If you only want the card, without the auto mode, add
   this line to `configuration.yaml` instead and restart:

   ```yaml
   hrv_card:
   ```

3. Reload the browser page, then add the card as a *Manual* card with a
   configuration like the one below.

## Card configuration

```yaml
type: custom:hrv-card
title: Ventilation          # optional
scale: 1.1                  # optional, size of text and graphics
details: true               # optional, false hides the detail tiles
controls: true              # optional, false hides the speed / bypass buttons
min_width: 360              # optional, pixels; narrower than this the card scrolls sideways
max_width: 800              # optional, pixels or e.g. "60%"; the card stops growing and is centred
language: en                # optional: en or pl; default is Home Assistant's language
airflow: [0, 90, 150, 220]  # optional, m³/h at each fan speed (0, 1, 2, 3)
max_speed: 3                # optional; default: the speed entity's maximum, else 3
entities:                   # every key is optional
  fan_speed: number.hrv_fan_speed           # number, input_number or select (0 = off)
  bypass: switch.hrv_bypass                 # switch / input_boolean / binary_sensor
  supply_temp: sensor.hrv_supply_air_temperature
  supply_humidity: sensor.hrv_supply_air_humidity
  extract_temp: sensor.hrv_return_air_temperature
  extract_humidity: sensor.hrv_return_air_humidity
  outdoor_temp: sensor.outdoor_temperature
  outdoor_humidity: sensor.outdoor_humidity
  exhaust_temp: sensor.hrv_exhaust_air_temperature
  exhaust_humidity: sensor.hrv_exhaust_air_humidity
  power: sensor.hrv_power                   # W or kW
  filter: binary_sensor.hrv_filter          # on = replace; or a sensor with days / % left
  wifi_signal: sensor.hrv_wifi_signal
```

`custom:hrv-card-light` is the same card without the detail tiles and
without the auto mode settings panel.

- **Air names:** *supply* is the fresh air blown into the rooms, *extract*
  the stale air taken from them (some units call it *return*). *Outdoor* is
  the intake and *exhaust* the air thrown out.
- **Heat recovery:** shown as `(supply − outdoor) / (extract − outdoor)`.
  It needs the fan running, the bypass closed and at least 4 K between indoor
  and outdoor air.
- **Exhaust without a sensor:** while the fan runs, the card estimates the
  exhaust temperature from the exchanger: `extract − (supply − outdoor)`
  (balanced flows; with the bypass open it equals the extract air). Estimated
  values are marked with `≈`; when the fan is off nothing is shown.
- **With `airflow`:** the card also shows the air flow, the recovered heat
  (0.335 W per m³/h and kelvin of warming) and the water removed from the
  house.
- **Alarm chip:** it warns when the unit is offline, when the exhaust air is
  below 1 °C (frost risk in the exchanger), and when the filter needs
  replacing.

Clicking a node or a detail row opens that entity's history.

## Auto mode

With the integration added from the UI, the card shows a *Manual / Auto*
switch, an *Auto bypass* toggle and a gear button with the settings, plus a
status line and an *Automation* tile. The same controls are Home Assistant
entities (a mode select, an auto bypass switch, five setting numbers and a
status sensor whose attributes hold the details), so automations can use them.

In **Auto** the integration drives the fan speed (the speed buttons are locked
until you go back to *Manual*):

- **Ventilation:** the fan runs at the ventilation speed for *run time*
  minutes every *ventilation every* minutes (default 5 every 30).
- **Humidity samples:** the extract-air sensor of a typical unit sits inside
  it, so while the fan stands still it reads the stale air in the unit, not
  the house. Each run of the fan therefore gives one sample: the extract
  humidity after the fan has run for 3 minutes. Between ventilation runs the
  fan is started for a short sample whenever it has stood still for 10 minutes,
  and at once when the stale reading climbs fast (someone takes a shower).
- **Drying:** the usual humidity follows the samples, slowly upwards and
  faster downwards. When the humidity is *rise* percentage points above it
  (default 8), the fan keeps running one speed above ventilation, and at the
  top speed from 1.75 times the rise (or 85 %RH). Drying stops when the
  humidity is back near the usual level, after at least 10 minutes. After
  90 minutes it gives up and takes the current level as the usual one.

**Auto bypass** works in both modes. It opens the bypass for free cooling
while indoors is warmer than the indoor threshold (default 25 °C) and outdoors
is cooler than indoors but not below the outdoor threshold (default 20 °C), and
closes it otherwise. While it is on, it controls the bypass (the bypass button
is locked). In *Auto* the fan also runs at the cooling speed (default 2) while
the bypass is open; in *Manual* only the bypass is switched. The indoor
temperature is the extract air temperature read while the fan runs, unless you
set an indoor sensor in the options.

The integration's *Configure* dialog sets the unit's entities, the outdoor and
optional indoor temperature, the ventilation and cooling speeds, the run time
before a humidity reading (180 s) and the standstill before a sample (10 min).

If you already run the unit from an automation, turn that automation off
before switching to *Auto*, or both will fight over the fan.

## License

GPL-3.0-only.
