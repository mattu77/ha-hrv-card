# HRV Card for Home Assistant

A dashboard card for a heat recovery ventilation unit (HRV / MVHR, Polish
*rekuperator*). In the same style as the heat pump, inverter and battery cards,
it shows how the air moves:
- outdoor air goes through the heat exchanger, or past it through the bypass,
  into the house;
- extract air from the house goes through the exchanger and out.

Each node is coloured by its air temperature. When the outdoor, supply and
extract temperatures are known, the exchanger shows its heat-recovery
efficiency. Below the diagram are fan-speed and bypass buttons, and detail tiles
with humidity, dew point, absolute humidity and the moisture removed.

This repository is a small Home Assistant integration whose only job is to
serve the card and register it as a dashboard resource itself, so nothing has
to be added by hand. It works with any ventilation unit whose values are in
Home Assistant, for example ESPHome, Modbus or Tuya.

## Install

1. Copy `custom_components/hrv_card` into your Home Assistant
   `config/custom_components/` folder (or add this repository to HACS as a
   custom repository) and restart Home Assistant.
2. *Settings → Devices & services → Add integration → HRV Card*. There is
   nothing to configure. Alternatively add this line to `configuration.yaml`
   and restart:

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

`custom:hrv-card-light` is the same card without the detail tiles.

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

## License

GPL-3.0-only.
