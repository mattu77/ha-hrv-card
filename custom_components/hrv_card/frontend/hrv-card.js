/*
 * Heat recovery ventilation (HRV / MVHR) card for Home Assistant.
 * Air-flow diagram: outdoor air through the heat exchanger into the house, extract air through
 * the exchanger out of the house, with the bypass, fan speed controls and detail tiles below.
 *
 *   type: custom:hrv-card
 *   title: Ventilation        # optional
 *   scale: 1.1                # optional size factor (default 1.1)
 *   details: true             # optional, false hides the detail tiles
 *   controls: true            # optional, false hides the fan speed / bypass buttons
 *   language: en              # optional: en or pl (default: Home Assistant's language)
 *   airflow: [0, 90, 150, 220]  # optional m³/h for each fan speed (enables recovered heat)
 *   max_speed: 3              # optional (default: the speed entity's maximum, else 3)
 *   entities:                 # which entity is what; every key is optional
 *     fan_speed: number.hrv_fan_speed
 *     supply_temp: sensor.hrv_supply_air_temperature
 *     ...                     # full list: see ENTITY_KEYS below or the README
 *
 * With the integration added from the UI, the auto mode entities (mode, auto bypass, settings,
 * status) are found by themselves, and so are the unit entities the auto mode uses.
 *
 * Part of ha-hrv-card, GPL-3.0.
 */
const COLORS = {
  outdoor: "var(--cyan-color, #00bcd4)",
  supply: "var(--success-color, #43a047)",
  extract: "var(--deep-orange-color, #ff5722)",
  exhaust: "#8d6e63",
  bad: "var(--error-color, #db4437)",
  ok: "var(--success-color, #43a047)",
  neutral: "var(--primary-text-color)",
};
const BAD_STATES = new Set(["unavailable", "unknown", "none", ""]);
const STEP = 13; // px between dots on a flow line (times the scale)

// Same temperature colours as the thermometers card.
const TEMP_STOPS = [
  [-15, [126, 87, 194]], // purple
  [0, [3, 155, 229]], // blue
  [10, [0, 188, 212]], // cyan
  [18, [67, 160, 71]], // green
  [21, [139, 195, 74]], // light green
  [24, [255, 193, 7]], // amber
  [27, [255, 152, 0]], // orange
  [31, [255, 87, 34]], // deep orange
  [40, [219, 68, 55]], // red
];

// Keys accepted under `entities:`.
const ENTITY_KEYS = [
  "fan_speed", "bypass", "power", "filter", "wifi_signal",
  "supply_temp", "supply_humidity", "extract_temp", "extract_humidity",
  "outdoor_temp", "outdoor_humidity", "exhaust_temp", "exhaust_humidity",
];

// Entities of this integration's auto mode, found by platform and translation key.
const OWN = {
  mode: ["select", "mode"], auto_bypass: ["switch", "auto_bypass"], status: ["sensor", "status"],
  vent_interval: ["number", "vent_interval"], vent_duration: ["number", "vent_duration"],
  humidity_rise: ["number", "humidity_rise"], bypass_indoor: ["number", "bypass_indoor"],
  bypass_outdoor: ["number", "bypass_outdoor"],
};
// unit entities the auto mode reports in its status attributes, used when the card does not name them
const FROM_AUTO = ["fan_speed", "bypass", "extract_humidity", "extract_temp", "outdoor_temp"];
const SETTING_KEYS = ["vent_interval", "vent_duration", "humidity_rise", "bypass_indoor", "bypass_outdoor"];

const I18N = {
  en: {
    title: "Ventilation", outdoor: "Outdoor air", supply: "Supply", extract: "Extract", exhaust: "Exhaust",
    off: "Off", speed_n: "Speed {n}", bypass_on: "Bypass", ok: "No problems", offline: "Unit offline",
    frost: "Frost risk in the exchanger", filter_due: "Replace the filter",
    t_state: "Status", t_supply: "Supply air", t_extract: "Extract air", t_outside: "Outside",
    speed: "Fan speed", airflow: "Air flow", bypass: "Bypass", efficiency: "Heat recovery", recovered: "Recovered heat",
    power: "Power", filter: "Filter", wifi: "Wi-Fi signal", temp: "Temperature", humidity: "Humidity",
    dew: "Dew point", abs: "Absolute humidity", warmed: "Temperature rise", cooled: "Temperature drop",
    moisture: "Moisture removed", estimated: "Estimated from the exchanger efficiency (no exhaust sensor)",
    open: "open", closed: "closed", on: "on", is_off: "off", due: "replace", fine: "OK", days: "days",
    controls_speed: "Speed", controls_bypass: "Bypass",
    missing: "No entities configured. Add an <code>entities:</code> section to the card.",
    manual: "Manual", auto: "Auto", auto_bypass: "Auto bypass", settings: "Auto mode settings",
    t_auto: "Automation", mode: "Mode", a_status: "Doing", baseline: "Usual humidity", last_sample: "Last sample",
    next_vent: "Next ventilation", indoor: "Indoor (extract)", cooling: "cooling",
    s_vent_interval: "Ventilation every", s_vent_duration: "for", s_humidity_rise: "Dry when humidity rises by",
    s_bypass_indoor: "Bypass when indoors above", s_bypass_outdoor: "and outdoors at least",
    st_idle: "Auto: waiting{next}.", st_ventilating: "Auto: ventilating{until}.", st_sampling: "Auto: humidity sample{why}.",
    st_drying: "Auto: drying at speed {n} – humidity {rise} above the usual {base}.",
    st_cooling: "Auto bypass: cooling – indoors {tin}, outdoors {tout}.", st_offline: "Auto: the unit is offline.",
    st_no_unit: "Auto: no unit entities found (integration options).",
    next_at: " – next ventilation at {t}", until_t: " until {t}", jump: " – humidity jumped",
    hum_note: " Humidity {rh} (usual {base}).", locked_auto: "Auto mode sets the speed – choose Manual first",
    locked_bypass: "The auto bypass controls the bypass – turn it off first",
    w: { idle: "waiting", ventilating: "ventilating", sampling: "humidity sample", drying: "drying", cooling: "cooling",
         manual: "manual", offline: "unit offline", no_unit: "no unit" },
  },
  pl: {
    title: "Rekuperacja", outdoor: "Czerpnia", supply: "Nawiew", extract: "Wywiew", exhaust: "Wyrzutnia",
    off: "Wyłączona", speed_n: "Bieg {n}", bypass_on: "Bypass", ok: "Bez problemów", offline: "Centrala niedostępna",
    frost: "Ryzyko szronienia wymiennika", filter_due: "Wymień filtr",
    t_state: "Stan", t_supply: "Nawiew", t_extract: "Wywiew", t_outside: "Na zewnątrz",
    speed: "Bieg wentylatora", airflow: "Przepływ powietrza", bypass: "Bypass", efficiency: "Odzysk ciepła", recovered: "Odzyskana moc",
    power: "Pobór mocy", filter: "Filtr", wifi: "Sygnał Wi-Fi", temp: "Temperatura", humidity: "Wilgotność",
    dew: "Punkt rosy", abs: "Wilg. bezwzględna", warmed: "Przyrost temp.", cooled: "Spadek temp.",
    moisture: "Usuwana wilgoć", estimated: "Wyliczona ze sprawności wymiennika (brak czujnika wyrzutni)",
    open: "otwarty", closed: "zamknięty", on: "włączone", is_off: "wyłączone", due: "do wymiany", fine: "OK", days: "dni",
    controls_speed: "Bieg", controls_bypass: "Bypass",
    missing: "Nie skonfigurowano encji. Dodaj sekcję <code>entities:</code> w karcie.",
    manual: "Ręczny", auto: "Auto", auto_bypass: "Auto bypass", settings: "Ustawienia trybu auto",
    t_auto: "Automatyka", mode: "Tryb", a_status: "Teraz", baseline: "Zwykła wilgotność", last_sample: "Ostatnia próbka",
    next_vent: "Następne wietrzenie", indoor: "Wewnątrz (wywiew)", cooling: "chłodzi",
    s_vent_interval: "Wietrzenie co", s_vent_duration: "przez", s_humidity_rise: "Osuszanie przy wzroście wilgotności o",
    s_bypass_indoor: "Bypass, gdy wewnątrz powyżej", s_bypass_outdoor: "a na zewnątrz co najmniej",
    st_idle: "Auto: postój{next}.", st_ventilating: "Auto: wietrzenie{until}.", st_sampling: "Auto: próbka wilgotności{why}.",
    st_drying: "Auto: osuszanie na biegu {n} – wilgotność o {rise} powyżej zwykłej {base}.",
    st_cooling: "Auto bypass: chłodzenie – wewnątrz {tin}, na zewnątrz {tout}.", st_offline: "Auto: centrala niedostępna.",
    st_no_unit: "Auto: nie znaleziono encji centrali (opcje integracji).",
    next_at: " – wietrzenie o {t}", until_t: " do {t}", jump: " – skok wilgotności",
    hum_note: " Wilgotność {rh} (zwykle {base}).", locked_auto: "Bieg ustawia tryb auto – najpierw wybierz Ręczny",
    locked_bypass: "Bypassem steruje auto bypass – najpierw go wyłącz",
    w: { idle: "postój", ventilating: "wietrzenie", sampling: "próbka wilgotności", drying: "osuszanie", cooling: "chłodzenie",
         manual: "ręczny", offline: "centrala niedostępna", no_unit: "brak centrali" },
  },
};

const esc = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fix = (v, d) => Number(v).toFixed(d);
const power = (w) => (w === null ? "–" : Math.abs(w) >= 1000 ? `${fix(w / 1000, 2)} kW` : `${fix(w, 0)} W`);

function tempColor(celsius) {
  if (celsius <= TEMP_STOPS[0][0]) return `rgb(${TEMP_STOPS[0][1].join(",")})`;
  for (let i = 1; i < TEMP_STOPS.length; i++) {
    const [t1, c1] = TEMP_STOPS[i];
    if (celsius <= t1) {
      const [t0, c0] = TEMP_STOPS[i - 1];
      const f = (celsius - t0) / (t1 - t0);
      return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * f)).join(",")})`;
    }
  }
  return `rgb(${TEMP_STOPS[TEMP_STOPS.length - 1][1].join(",")})`;
}

// Magnus formula (over water), good from about -45 to 60 °C
const satPressure = (t) => 6.112 * Math.exp((17.62 * t) / (243.12 + t)); // hPa
function dewPoint(t, rh) {
  if (t === null || rh === null || rh <= 0) return null;
  const g = Math.log(rh / 100) + (17.62 * t) / (243.12 + t);
  return (243.12 * g) / (17.62 - g);
}
function absHumidity(t, rh) {
  if (t === null || rh === null) return null;
  return (216.7 * ((rh / 100) * satPressure(t))) / (273.15 + t); // g/m³
}

const STYLE = `
  :host { display: block; }
  ha-card { font-size: calc(100% * var(--k)); padding: calc(16px * var(--k)); }
  /* optional minimum width: below it the card scrolls sideways instead of squeezing its contents */
  :host([data-minw]) ha-card { overflow-x: auto; }
  /* optional maximum width: the card stops growing there and is centred in the space it was given */
  :host([data-maxw]) ha-card { box-sizing: border-box; max-width: var(--maxw); margin-left: auto; margin-right: auto; }
  .inner { min-width: var(--minw, 0); }
  .head { display: flex; align-items: center; gap: calc(8px * var(--k)); flex-wrap: wrap; margin-bottom: calc(8px * var(--k)); }
  .title { font-size: 1.25em; font-weight: 500; flex: 1 1 auto; min-width: 0; }
  .chip { display: inline-flex; align-items: center; gap: calc(4px * var(--k)); padding: 2px calc(10px * var(--k));
          border-radius: 999px; font-size: 0.85em; line-height: 1.8; white-space: nowrap;
          background: var(--secondary-background-color); color: var(--primary-text-color); }
  .chip ha-icon { --mdc-icon-size: calc(16px * var(--k)); }
  .chip.alarm { color: #fff; font-weight: 500; background: ${COLORS.bad}; }
  .chip[hidden] { display: none; }

  .flow { position: relative; height: calc(340px * var(--k)); max-width: calc(680px * var(--k));
          margin: 0 auto calc(24px * var(--k)); }
  .flow svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .line { fill: none; stroke-width: calc(4px * var(--k)); stroke-linecap: round; stroke-linejoin: round;
          vector-effect: non-scaling-stroke; stroke-dasharray: 0.1 calc(${STEP}px * var(--k)); opacity: 0.95; }
  .line.idle { stroke: var(--divider-color) !important; stroke-dasharray: none; stroke-width: 2px; opacity: 1; }
  .line.fwd { animation: flow-fwd var(--dur, 2s) linear infinite; }
  @keyframes flow-fwd { from { stroke-dashoffset: calc(${STEP + 0.1}px * var(--k)); } to { stroke-dashoffset: 0; } }
  @media (prefers-reduced-motion: reduce) { .line.fwd { animation: none; } }

  .node { position: absolute; transform: translate(-50%, -50%); width: calc(92px * var(--k)); height: calc(92px * var(--k));
          box-sizing: border-box; border: calc(3px * var(--k)) solid var(--c); border-radius: 50%;
          background: var(--card-background-color, var(--ha-card-background, #fff));
          display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
          line-height: 1.2; transition: border-color 0.6s; }
  .node ha-icon { --mdc-icon-size: calc(22px * var(--k)); color: var(--c); transition: color 0.6s; }
  .node .v { font-size: 1.05em; font-weight: 600; white-space: nowrap; }
  .node .s { font-size: 0.72em; color: var(--secondary-text-color); white-space: nowrap; max-width: 92%;
             overflow: hidden; text-overflow: ellipsis; }
  .node.hx { border-radius: calc(18px * var(--k)); --c: var(--primary-text-color);
             width: calc(112px * var(--k)); height: calc(128px * var(--k)); }
  /* the unit's fan turns while it runs, faster at a higher speed */
  .node.hx ha-icon { --mdc-icon-size: calc(42px * var(--k)); }
  .fanring { width: calc(60px * var(--k)); height: calc(60px * var(--k)); box-sizing: border-box; flex: none;
             border: calc(2px * var(--k)) solid var(--c); border-radius: 50%; margin-bottom: calc(2px * var(--k));
             display: flex; align-items: center; justify-content: center; }
  .node.hx ha-icon.spin { animation: fan-spin var(--spin, 1.5s) linear infinite; }
  @keyframes fan-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .node.hx ha-icon.spin { animation: none; } }
  /* dimmed contents, but the node stays opaque so the lines behind it do not show through */
  .node.off { border-color: color-mix(in srgb, var(--c) 50%, transparent); }
  .node.off > * { opacity: 0.55; }
  .valve { position: absolute; transform: translate(-50%, -50%); width: calc(26px * var(--k)); height: calc(26px * var(--k));
           border-radius: 50%; box-sizing: border-box; border: calc(2px * var(--k)) solid var(--primary-text-color);
           background: var(--card-background-color, var(--ha-card-background, #fff));
           display: flex; align-items: center; justify-content: center; color: var(--primary-text-color); }
  .valve ha-icon { --mdc-icon-size: calc(16px * var(--k)); transition: transform 0.4s; }
  .valve[hidden] { display: none; }
  .cap { position: absolute; transform: translate(-50%, 0); margin-top: calc(50px * var(--k)); font-size: 0.8em;
         color: var(--secondary-text-color); white-space: nowrap; }
  .cap.up { transform: translate(-50%, -100%); margin-top: calc(-50px * var(--k)); }
  .tag { position: absolute; transform: translate(-50%, -50%); font-size: 0.8em; font-weight: 600; white-space: nowrap;
         padding: 0 calc(4px * var(--k)); background: var(--card-background-color, var(--ha-card-background, #fff)); border-radius: 4px;
         color: var(--secondary-text-color); }
  .tag[hidden] { display: none; }

  .ctl { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: calc(6px * var(--k));
         margin: calc(-10px * var(--k)) 0 calc(6px * var(--k)); }
  .ctl[hidden] { display: none; }
  .ctl .lbl { font-size: 0.85em; color: var(--secondary-text-color); margin-right: calc(2px * var(--k)); }
  .ctl .sep { width: calc(14px * var(--k)); }
  .ctl button { font: inherit; font-size: 0.9em; min-width: calc(34px * var(--k)); height: calc(30px * var(--k));
                padding: 0 calc(10px * var(--k)); border-radius: 999px; cursor: pointer;
                border: 1px solid var(--divider-color); background: var(--card-background-color, var(--ha-card-background, #fff));
                color: var(--primary-text-color); display: inline-flex; align-items: center; justify-content: center; gap: calc(4px * var(--k)); }
  .ctl button ha-icon { --mdc-icon-size: calc(16px * var(--k)); }
  .ctl button:hover { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
  .ctl button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .ctl button.on { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .ctl button[hidden] { display: none; }

  .auto { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: calc(8px * var(--k));
          margin: calc(-10px * var(--k)) 0 calc(8px * var(--k)); font-size: 0.92em; }
  .auto:not([hidden]) + .ctl { margin-top: 0; }
  .auto[hidden], .auto [hidden] { display: none !important; }
  .seg { display: inline-flex; border: 1px solid var(--divider-color); border-radius: 999px; overflow: hidden; }
  .seg button, .tgl, .gear { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: calc(4px * var(--k));
                padding: calc(5px * var(--k)) calc(12px * var(--k)); white-space: nowrap; }
  .seg button + button { border-left: 1px solid var(--divider-color); }
  .seg button ha-icon, .tgl ha-icon, .gear ha-icon { --mdc-icon-size: calc(16px * var(--k)); }
  .seg button[aria-checked="true"] { background: var(--primary-color); color: var(--text-primary-color, #fff); font-weight: 500; }
  .tgl { border: 1px solid var(--divider-color); border-radius: 999px; }
  .tgl[aria-pressed="true"] { background: var(--cyan-color, #00bcd4); border-color: var(--cyan-color, #00bcd4); color: #fff; font-weight: 500; }
  .gear { padding: calc(5px * var(--k)); border-radius: 50%; color: var(--secondary-text-color); }
  .gear[aria-expanded="true"] { color: var(--primary-color); }
  .auto button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .seg button:disabled, .tgl:disabled { cursor: default; opacity: 0.45; }
  .sets { display: flex; flex-direction: column; align-items: center; gap: calc(6px * var(--k));
          margin: calc(4px * var(--k)) auto calc(10px * var(--k)); font-size: 0.88em; padding: calc(8px * var(--k)) calc(12px * var(--k));
          border: 1px solid var(--divider-color); border-radius: calc(10px * var(--k)); width: fit-content; max-width: 100%; box-sizing: border-box; }
  .sets .grp { display: flex; flex-wrap: wrap; justify-content: center; gap: calc(6px * var(--k)) calc(12px * var(--k)); }
  .sets[hidden], .sets [hidden] { display: none !important; }
  .step { display: inline-flex; align-items: center; gap: calc(4px * var(--k)); white-space: nowrap; }
  .step .k { color: var(--secondary-text-color); margin-right: calc(2px * var(--k)); }
  .step button { all: unset; cursor: pointer; width: calc(22px * var(--k)); height: calc(22px * var(--k)); text-align: center;
                 line-height: calc(22px * var(--k)); border-radius: 50%; background: var(--secondary-background-color); }
  .step button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .step .n { min-width: 3.4em; text-align: center; font-weight: 600; }
  .note { text-align: center; font-size: 0.88em; color: var(--secondary-text-color); margin: 0 0 calc(4px * var(--k)); }
  .note[hidden] { display: none; }
  .ctl button:disabled { cursor: default; opacity: 0.45; }

  .tiles { margin-top: calc(14px * var(--k)); display: grid; gap: calc(8px * var(--k));
           grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
  .tile { border: 1px solid var(--divider-color); border-left: calc(4px * var(--k)) solid var(--c); border-radius: calc(8px * var(--k));
          padding: calc(8px * var(--k)) calc(10px * var(--k)); }
  .tile[hidden] { display: none; }
  .tile h4 { margin: 0 0 calc(4px * var(--k)); font-size: 1em; font-weight: 600; display: flex; align-items: center; gap: calc(6px * var(--k)); }
  .tile h4 ha-icon { --mdc-icon-size: calc(18px * var(--k)); color: var(--c); }
  .row { display: flex; justify-content: space-between; gap: calc(10px * var(--k)); font-size: 0.88em; padding: 1px 0; }
  .row[hidden] { display: none; }
  /* labels are never cut; a value that is too long is shortened (full text in its tooltip) */
  .row .k { color: var(--secondary-text-color); white-space: nowrap; flex: none; }
  .row .val { font-weight: 500; text-align: right; white-space: nowrap; flex: 1 1 auto; min-width: 0;
              overflow: hidden; text-overflow: ellipsis; }
  .row .bad { color: ${COLORS.bad}; }
  .row[data-entity] { cursor: pointer; border-radius: 3px; }
  .row[data-entity]:hover { background: color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
  .row[data-entity]:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
  .flow [data-entity] { cursor: pointer; }
  .flow [data-entity]:hover { filter: brightness(1.15); }
  .flow [data-entity]:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  .missing { padding: calc(8px * var(--k)); color: var(--secondary-text-color); }
  .missing[hidden] { display: none; }
`;

// Detail tiles. A row is [label key, fn(card) -> text | {text, bad} | null, history keys]; null
// hides the row, and a tile with no visible rows is hidden. Clicking a row opens the more-info
// dialog (history) of the first of its keys that has an entity; computed rows have no keys.
const TILES = [
  {
    title: "t_state", icon: "mdi:list-status", color: COLORS.neutral,
    rows: [
      ["speed", (c) => c.speedRow(), ["fan_speed"]],
      ["airflow", (c) => (c.airflow() === null ? null : `${fix(c.airflow(), 0)} m³/h`), ["fan_speed"]],
      ["bypass", (c) => c.onoff("bypass", "open", "closed"), ["bypass"]],
      ["efficiency", (c) => (c.efficiency() === null ? null : `${fix(c.efficiency() * 100, 0)} %`)],
      ["recovered", (c) => (c.recovered() === null ? null : power(c.recovered()))],
      ["power", (c) => c.pfmt("power"), ["power"]],
      ["filter", (c) => c.filterRow(), ["filter"]],
      ["wifi", (c) => c.fmt("wifi_signal", 0, " dBm"), ["wifi_signal"]],
    ],
  },
  {
    title: "t_supply", icon: "mdi:home-import-outline", color: COLORS.supply,
    rows: [
      ["temp", (c) => c.fmt("supply_temp", 1, " °C"), ["supply_temp"]],
      ["humidity", (c) => c.fmt("supply_humidity", 0, " %"), ["supply_humidity"]],
      ["dew", (c) => c.dewRow("supply"), ["supply_humidity"]],
      ["abs", (c) => c.absRow("supply"), ["supply_humidity"]],
      ["warmed", (c) => c.diffRow("supply_temp", "outdoor_temp")],
    ],
  },
  {
    title: "t_extract", icon: "mdi:home-export-outline", color: COLORS.extract,
    rows: [
      ["temp", (c) => c.fmt("extract_temp", 1, " °C"), ["extract_temp"]],
      ["humidity", (c) => c.fmt("extract_humidity", 0, " %"), ["extract_humidity"]],
      ["dew", (c) => c.dewRow("extract"), ["extract_humidity"]],
      ["abs", (c) => c.absRow("extract"), ["extract_humidity"]],
      ["moisture", (c) => c.moistureRow()],
      ["cooled", (c) => c.cooledRow()],
    ],
  },
  {
    title: "t_outside", icon: "mdi:weather-partly-cloudy", color: COLORS.outdoor,
    rows: [
      ["outdoor", (c) => c.airRow("outdoor"), ["outdoor_temp", "outdoor_humidity"]],
      ["dew", (c) => c.dewRow("outdoor"), ["outdoor_humidity"]],
      ["abs", (c) => c.absRow("outdoor"), ["outdoor_humidity"]],
      ["exhaust", (c) => c.airRow("exhaust"), ["exhaust_temp", "exhaust_humidity"]],
    ],
  },
  {
    title: "t_auto", icon: "mdi:fan-auto", color: "var(--primary-color)",
    rows: [
      ["mode", (c) => c.modeRow(), ["mode"]],
      ["a_status", (c) => c.autoStatusRow(), ["status"]],
      ["baseline", (c) => c.attrFmt("baseline_humidity", 0, " %"), ["status"]],
      ["last_sample", (c) => c.sampleRow(), ["extract_humidity"]],
      ["next_vent", (c) => c.timeRow("next_ventilation"), ["status"]],
      ["auto_bypass", (c) => c.autoBypassRow(), ["auto_bypass"]],
      ["indoor", (c) => (c._ids.indoor_temp ? null : c.attrFmt("indoor_temperature", 1, " °C")), ["extract_temp"]],
    ],
  },
];

// Diagram items that open the history of an entity when clicked: [element, history keys].
const GRAPH = [
  [(el) => el.node.outdoor, ["outdoor_temp", "outdoor_humidity"]], [(el) => el.f["outdoor.cap"], ["outdoor_temp"]],
  [(el) => el.node.supply, ["supply_temp", "supply_humidity"]], [(el) => el.f["supply.cap"], ["supply_temp"]],
  [(el) => el.node.extract, ["extract_temp", "extract_humidity"]], [(el) => el.f["extract.cap"], ["extract_temp"]],
  [(el) => el.node.exhaust, ["exhaust_temp", "exhaust_humidity"]], [(el) => el.f["exhaust.cap"], ["exhaust_temp"]],
  [(el) => el.node.hx, ["fan_speed", "power"]],
  [(el) => el.valve, ["bypass"]],
];

// Air paths in the 100 x 100 diagram. Fresh air: outdoor (top left) to the bypass valve, then either
// through the exchanger (a V down to the centre and back up) or straight across, then to the
// supply (top right). Extract air: house (bottom right) through the exchanger to the exhaust
// (bottom left). The two V shapes cross in the exchanger, like the plates of a cross-flow core.
const PATHS = {
  intake: "M13 18 L36 18",
  core_in: "M36 18 L50 50 L64 18",
  bypass: "M36 18 L64 18",
  supply: "M64 18 L87 18",
  extract: "M87 82 L64 82",
  core_out: "M64 82 L50 50 L36 82",
  exhaust: "M36 82 L13 82",
};

// `min_width` / `max_width` card options: a number of pixels or any CSS length (e.g. "60%").
function applyWidths(card, min, max) {
  const css = (value) => (value === undefined || value === null || value === "" ? "" : /^[0-9.]+$/.test(String(value)) ? `${value}px` : String(value));
  for (const [name, attr, value] of [["--minw", "data-minw", css(min)], ["--maxw", "data-maxw", css(max)]]) {
    if (value) {
      card.style.setProperty(name, value);
      card.setAttribute(attr, "");
    } else {
      card.style.removeProperty(name);
      card.removeAttribute(attr);
    }
  }
}

class HrvCard extends HTMLElement {
  static getStubConfig() {
    return { entities: {} };
  }

  setConfig(config) {
    this._config = config || {};
    this._regCount = -1;
    this._built = false;
    this._resolve();
    if (this._hass) this._update();
  }

  // the card's own entity list, then the auto mode entities and the unit entities the auto mode uses
  _resolve() {
    const cfgIds = this._config.entities || {};
    const ids = {};
    const hass = this._hass;
    const reg = (hass && hass.entities) || {};
    this._regCount = Object.keys(reg).length;
    for (const [key, [domain, tk]] of Object.entries(OWN)) {
      const hit = Object.keys(reg).sort().find((e) => e.startsWith(domain + ".") && reg[e].platform === "hrv_card" && reg[e].translation_key === tk);
      if (hit) ids[key] = hit;
    }
    const st = ids.status && hass ? hass.states[ids.status] : undefined;
    const fromAuto = (st && st.attributes && st.attributes.entities) || {};
    this._autoEnts = JSON.stringify(fromAuto);
    for (const key of FROM_AUTO) if (typeof fromAuto[key] === "string") ids[key] = fromAuto[key];
    Object.assign(ids, cfgIds);
    this._ids = ids;
    this._unitKeys = Object.keys(ids).filter((k) => !(k in OWN));
    this._used = new Set(Object.values(ids).filter((v) => typeof v === "string"));
    this._seen = new Map();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._config) return;
    const status = this._ids.status && hass.states[this._ids.status];
    const autoEnts = JSON.stringify((status && status.attributes && status.attributes.entities) || {});
    if (first || this._regCount !== Object.keys(hass.entities || {}).length || (this._ids.status && autoEnts !== this._autoEnts)) {
      const had = !!this._ids.mode;
      this._resolve();
      if (had !== !!this._ids.mode) this._built = false;
    }
    let changed = first || !this._built;
    for (const id of this._used) {
      if (this._seen.get(id) !== hass.states[id]) {
        this._seen.set(id, hass.states[id]);
        changed = true;
      }
    }
    if (changed) this._update();
  }

  getCardSize() {
    return this._config && this._config.details === false ? 7 : 13;
  }

  // ---- values -----------------------------------------------------------
  t(key, n) {
    const s = (I18N[this._lang] || I18N.en)[key] || I18N.en[key] || key;
    return n === undefined ? s : s.replace("{n}", n);
  }

  _state(key) {
    const id = this._ids[key];
    return id && this._hass ? this._hass.states[id] : undefined;
  }

  num(key) {
    const st = this._state(key);
    if (!st || BAD_STATES.has(String(st.state).toLowerCase())) return null;
    const v = Number(st.state);
    return Number.isFinite(v) ? v : null;
  }

  watts(key) {
    const v = this.num(key);
    if (v === null) return null;
    const unit = String((this._state(key).attributes || {}).unit_of_measurement || "W").toLowerCase();
    return unit === "kw" ? v * 1000 : v;
  }

  text(key) {
    const st = this._state(key);
    return !st || BAD_STATES.has(String(st.state).toLowerCase()) ? null : String(st.state);
  }

  bool(key) {
    const s = this.text(key);
    return s === null ? null : ["on", "true", "1", "open"].includes(s.toLowerCase());
  }

  fmt(key, digits, unit = "") {
    const v = this.num(key);
    return v === null ? null : `${fix(v, digits)}${unit}`;
  }

  pfmt(key) {
    const w = this.watts(key);
    return w === null ? null : power(w);
  }

  onoff(key, onKey, offKey) {
    const b = this.bool(key);
    return b === null ? null : this.t(b ? onKey : offKey);
  }

  // ---- auto mode ----------------------------------------------------------
  attr(name) {
    const st = this._state("status");
    const v = st && st.attributes ? st.attributes[name] : undefined;
    return v === undefined ? null : v;
  }

  attrFmt(name, digits, unit = "") {
    const v = this.attr(name);
    return v === null || !Number.isFinite(Number(v)) ? null : `${fix(v, digits)}${unit}`;
  }

  hhmm(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleTimeString(this._lang === "pl" ? "pl-PL" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  }

  timeRow(name) {
    return this.mode() === "auto" ? this.hhmm(this.attr(name)) : null;
  }

  mode() {
    return this.text("mode");
  }

  modeRow() {
    const m = this.mode();
    return m === null ? null : this.t(m);
  }

  autoStatusRow() {
    const s = this.text("status");
    if (s === null || !this._ids.mode) return null;
    const w = (I18N[this._lang] || I18N.en).w || I18N.en.w;
    const txt = w[s] || s;
    const dry = this.attr("drying_speed");
    return s === "drying" && dry ? `${txt} · ${this.t("speed_n", dry)}` : txt;
  }

  sampleRow() {
    const v = this.attr("last_sample");
    if (v === null) return null;
    const t = this.hhmm(this.attr("last_sample_at"));
    return `${fix(v, 0)} %${t ? ` · ${t}` : ""}`;
  }

  autoBypassRow() {
    const b = this.bool("auto_bypass");
    if (b === null) return null;
    return b ? (this.attr("cooling") ? `${this.t("on")} · ${this.t("cooling")}` : this.t("on")) : this.t("is_off");
  }

  // the line under the controls: what the auto mode / auto bypass is doing
  autoNote() {
    const s = this.text("status");
    if (s === null) return "";
    const pct = (v) => `${fix(v, 0)} %`;
    const deg = (v) => (v === null || v === undefined ? "–" : `${fix(v, 1)} °C`);
    const base = this.attr("baseline_humidity");
    const cooling = !!this.attr("cooling") && !!this.bool("auto_bypass");
    const coolTxt = this.t("st_cooling").replace("{tin}", deg(this.attr("indoor_temperature"))).replace("{tout}", deg(this.attr("outdoor_temperature")));
    if (s === "manual" || s === "cooling") return cooling ? coolTxt : "";
    if (s === "drying") {
      // live: the extract humidity now against the usual level (the sensor's
      // own humidity_rise attribute is only refreshed every few minutes)
      const rh = this.num("extract_humidity");
      const rise = rh !== null && base !== null ? rh - base : this.attr("humidity_rise");
      return this.t("st_drying").replace("{n}", this.attr("drying_speed") || "–")
        .replace("{rise}", rise === null ? "–" : `${fix(rise, 0)} %`).replace("{base}", base === null ? "–" : pct(base));
    }
    let txt = this.t(`st_${s}`);
    if (txt === `st_${s}`) return "";
    const next = this.hhmm(this.attr("next_ventilation"));
    const until = this.hhmm(this.attr("phase_ends"));
    txt = txt.replace("{next}", next ? this.t("next_at").replace("{t}", next) : "")
      .replace("{until}", until ? this.t("until_t").replace("{t}", until) : "")
      .replace("{why}", this.attr("sample_reason") === "humidity_jump" ? this.t("jump") : "");
    const last = this.attr("last_sample");
    if ((s === "idle" || s === "ventilating") && last !== null && base !== null) {
      txt += this.t("hum_note").replace("{rh}", pct(last)).replace("{base}", pct(base));
    }
    return cooling ? `${txt} ${coolTxt}` : txt;
  }

  // fan speed 0..maxSpeed; a select's option is read as a number
  speed() {
    const v = this.num("fan_speed");
    return v === null ? null : Math.round(v);
  }

  maxSpeed() {
    const cfg = Number(this._config.max_speed);
    if (Number.isFinite(cfg) && cfg >= 1) return Math.round(cfg);
    const st = this._state("fan_speed");
    const a = (st && st.attributes) || {};
    if (Array.isArray(a.options) && a.options.length > 1) return Math.max(...a.options.map(Number).filter(Number.isFinite));
    if (Number.isFinite(Number(a.max)) && Number(a.max) >= 1 && Number(a.max) <= 10) return Math.round(Number(a.max));
    return 3;
  }

  // a unit that does not report its speed is taken to be running while its sensors work
  running() {
    if (this.offline()) return false;
    const s = this.speed();
    return s === null ? true : s > 0;
  }

  offline() {
    const keys = ["supply_temp", "extract_temp", "fan_speed"].filter((k) => this._ids[k]);
    return keys.length > 0 && keys.every((k) => this.text(k) === null);
  }

  airflow() {
    const list = this._config.airflow;
    const s = this.speed();
    if (!Array.isArray(list) || s === null || !Number.isFinite(Number(list[s]))) return null;
    return Number(list[s]);
  }

  // temperature efficiency on the supply side: how much of the indoor-outdoor difference is recovered
  efficiency() {
    const out = this.num("outdoor_temp");
    const sup = this.num("supply_temp");
    const ext = this.num("extract_temp");
    if (!this.running() || this.bool("bypass") || out === null || sup === null || ext === null) return null;
    if (Math.abs(ext - out) < 4) return null; // too little difference to say anything
    return clamp((sup - out) / (ext - out), 0, 1);
  }

  // heat given to the supply air: flow × density × heat capacity × warming (0.335 W per m³/h and K)
  recovered() {
    const q = this.airflow();
    const out = this.num("outdoor_temp");
    const sup = this.num("supply_temp");
    if (q === null || !this.running() || this.bool("bypass") || out === null || sup === null) return null;
    return Math.max(0, 0.335 * q * (sup - out));
  }

  // exhaust air temperature: the sensor if there is one, else estimated while the fan runs. With
  // balanced flows the extract air loses what the supply air gains (the exchanger efficiency):
  // exhaust = extract − (supply − outdoor). With the bypass open nothing is exchanged.
  exhaust() {
    const real = this.num("exhaust_temp");
    if (real !== null || this._ids.exhaust_temp && this.text("exhaust_temp") !== null) return { v: real, est: false };
    const out = this.num("outdoor_temp");
    const sup = this.num("supply_temp");
    const ext = this.num("extract_temp");
    if (!this.running() || ext === null) return { v: null, est: false };
    if (this.bool("bypass")) return { v: ext, est: true };
    if (out === null || sup === null) return { v: null, est: false };
    return { v: clamp(ext - (sup - out), Math.min(out, ext), Math.max(out, ext)), est: true };
  }

  // a temperature for the diagram and tiles; only the exhaust can be estimated
  temp(name) {
    return name === "exhaust" ? this.exhaust() : { v: this.num(`${name}_temp`), est: false };
  }

  speedRow() {
    const s = this.speed();
    if (s === null) return null;
    return s > 0 ? `${s} / ${this.maxSpeed()}` : this.t("is_off");
  }

  filterRow() {
    const st = this._state("filter");
    if (!st || BAD_STATES.has(String(st.state).toLowerCase())) return null;
    if (st.entity_id.startsWith("binary_sensor.")) return this.bool("filter") ? { text: this.t("due"), bad: true } : this.t("fine");
    const v = this.num("filter");
    if (v === null) return String(st.state);
    const unit = (st.attributes || {}).unit_of_measurement || "";
    const txt = unit === "%" ? `${fix(v, 0)} %` : unit === "d" || !unit ? `${fix(v, 0)} ${this.t("days")}` : `${fix(v, 0)} ${unit}`;
    return v <= 0 ? { text: txt, bad: true } : txt;
  }

  filterDue() {
    const st = this._state("filter");
    if (!st) return false;
    if (st.entity_id.startsWith("binary_sensor.")) return !!this.bool("filter");
    const v = this.num("filter");
    return v !== null && v <= 0;
  }

  airRow(side) {
    const tv = this.temp(side);
    const t = tv.v === null ? null : `${tv.est ? "≈ " : ""}${fix(tv.v, 1)} °C`;
    const h = this.fmt(`${side}_humidity`, 0, " %");
    return t === null && h === null ? null : [t, h].filter((x) => x !== null).join(" · ");
  }

  dewRow(side) {
    const d = dewPoint(this.num(`${side}_temp`), this.num(`${side}_humidity`));
    return d === null ? null : `${fix(d, 1)} °C`;
  }

  absRow(side) {
    if (this.num(`${side}_humidity`) === null) return null;
    const a = absHumidity(this.num(`${side}_temp`), this.num(`${side}_humidity`));
    return a === null ? null : `${fix(a, 1)} g/m³`;
  }

  // water taken out of the house: flow × (extract − supply absolute humidity)
  moistureRow() {
    const q = this.airflow();
    const ext = this.num("extract_humidity") === null ? null : absHumidity(this.num("extract_temp"), this.num("extract_humidity"));
    const sup = this.num("supply_humidity") === null ? null : absHumidity(this.num("supply_temp"), this.num("supply_humidity"));
    if (q === null || ext === null || sup === null || !this.running()) return null;
    const gh = Math.max(0, q * (ext - sup));
    return `${fix((gh * 24) / 1000, 1)} L/24 h`;
  }

  diffRow(a, b) {
    const x = this.num(a);
    const y = this.num(b);
    if (x === null || y === null || !this.running() || this.bool("bypass")) return null;
    return `${x - y >= 0 ? "+" : ""}${fix(x - y, 1)} K`;
  }

  // extract minus exhaust: how much the exchanger cools the air thrown out
  cooledRow() {
    const x = this.num("extract_temp");
    const e = this.exhaust();
    if (x === null || e.v === null || !this.running() || this.bool("bypass")) return null;
    return `${e.est ? "≈ " : ""}${x - e.v >= 0 ? "+" : ""}${fix(x - e.v, 1)} K`;
  }

  // ---- rendering --------------------------------------------------------
  _build() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
      this.shadowRoot.addEventListener("keydown", (ev) => this._openHistory(ev));
    }
    const cfg = this._config || {};
    const node = (cls, x, y, icon, color) =>
      `<div class="node ${cls}" data-node="${cls}" style="left:${x}%;top:${y}%;--c:${color}">
         <ha-icon icon="${icon}"></ha-icon><div class="v" data-f="${cls}.v"></div><div class="s" data-f="${cls}.s"></div></div>`;
    const tiles = cfg.details === false ? "" : `<div class="tiles">${TILES.map(
      (t, ti) => `<div class="tile" data-tile="${ti}" style="--c:${t.color}"><h4><ha-icon icon="${t.icon}"></ha-icon>${esc(this.t(t.title))}</h4>${t.rows
        .map((r, ri) => `<div class="row" data-row="${ti}.${ri}"><span class="k">${esc(this.t(r[0]))}</span><span class="val"></span></div>`)
        .join("")}</div>`
    ).join("")}</div>`;
    const max = this.maxSpeed();
    const speeds = Array.from({ length: max + 1 }, (_, n) =>
      `<button type="button" data-speed="${n}">${n === 0 ? '<ha-icon icon="mdi:power"></ha-icon>' : n}</button>`).join("");
    this._builtMax = max;
    const step = (k) => `<span class="step" data-set="${k}"><span class="k">${esc(this.t(`s_${k}`))}</span>`
      + `<button type="button" data-step="${k}:-1" aria-label="−">−</button><span class="n"></span>`
      + `<button type="button" data-step="${k}:1" aria-label="+">+</button></span>`;
    // The light card has no settings panel (and no gear to open it).
    const withSets = cfg.controls !== false && cfg.details !== false;
    const autoRow = `<div class="auto" data-auto hidden>
          <div class="seg" role="radiogroup" aria-label="${esc(this.t("mode"))}">
            <button type="button" role="radio" data-mode="auto"><ha-icon icon="mdi:fan-auto"></ha-icon>${esc(this.t("auto"))}</button><button type="button" role="radio" data-mode="manual"><ha-icon icon="mdi:hand-back-right-outline"></ha-icon>${esc(this.t("manual"))}</button>
          </div>
          <button type="button" class="tgl" data-abp aria-pressed="false"><ha-icon icon="mdi:snowflake-thermometer"></ha-icon>${esc(this.t("auto_bypass"))}</button>
          ${withSets ? `<button type="button" class="gear" data-gear aria-expanded="false" title="${esc(this.t("settings"))}" aria-label="${esc(this.t("settings"))}"><ha-icon icon="mdi:cog-outline"></ha-icon></button>` : ""}
        </div>
`;
    const sets = `<div class="sets" data-sets hidden>${[["vent_interval", "vent_duration"], ["humidity_rise"], ["bypass_indoor", "bypass_outdoor"]]
      .map((g) => `<div class="grp">${g.map(step).join("")}</div>`).join("")}</div>`;
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>
      <ha-card><div class="inner">
        <div class="head">
          <div class="title">${esc(cfg.title || this.t("title"))}</div>
          <span class="chip" data-chip="state"><ha-icon icon="mdi:fan"></ha-icon><span></span></span>
          <span class="chip" data-chip="bypass"><ha-icon icon="mdi:debug-step-over"></ha-icon><span>${esc(this.t("bypass_on"))}</span></span>
          <span class="chip" data-chip="alarm"><ha-icon icon="mdi:check-circle"></ha-icon><span></span></span>
        </div>
        <div class="flow">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${Object.entries(PATHS).map(([n, d]) => `<path class="line idle" data-line="${n}" d="${d}"></path>`).join("")}
          </svg>
          ${node("outdoor", 13, 18, "mdi:weather-partly-cloudy", COLORS.outdoor)}
          ${node("supply", 87, 18, "mdi:home-import-outline", COLORS.supply)}
          ${node("extract", 87, 82, "mdi:home-export-outline", COLORS.extract)}
          ${node("exhaust", 13, 82, "mdi:weather-windy", COLORS.exhaust)}
          ${node("hx", 50, 50, "mdi:fan", "var(--primary-text-color)")}
          <div class="valve" data-valve style="left:36%;top:18%"><ha-icon icon="mdi:arrow-right-bold"></ha-icon></div>
          <div class="cap up" data-f="outdoor.cap" style="left:13%;top:18%"></div>
          <div class="cap up" data-f="supply.cap" style="left:87%;top:18%"></div>
          <div class="cap" data-f="extract.cap" style="left:87%;top:82%"></div>
          <div class="cap" data-f="exhaust.cap" style="left:13%;top:82%"></div>
        </div>
        ${cfg.controls === false ? "" : autoRow}
        <div class="ctl" data-ctl${cfg.controls === false ? " hidden" : ""}>
          <span class="lbl">${esc(this.t("controls_speed"))}</span>${speeds}
          <span class="sep"></span>
          <button type="button" data-bypass><ha-icon icon="mdi:debug-step-over"></ha-icon>${esc(this.t("controls_bypass"))}</button>
        </div>
        <div class="note" data-note hidden></div>
        ${withSets ? sets : ""}
        ${tiles}
        <div class="missing" data-missing hidden></div>
      </div></ha-card>`;
    const root = this.shadowRoot;
    const map = (sel, key) => Object.fromEntries([...root.querySelectorAll(sel)].map((e) => [e.dataset[key], e]));
    this._el = {
      f: map("[data-f]", "f"), line: map("[data-line]", "line"), node: map("[data-node]", "node"),
      chip: map("[data-chip]", "chip"), row: map("[data-row]", "row"), tile: map("[data-tile]", "tile"),
      speed: map("[data-speed]", "speed"), bypassBtn: root.querySelector("[data-bypass]"), ctl: root.querySelector("[data-ctl]"),
      missing: root.querySelector("[data-missing]"), valve: root.querySelector("[data-valve]"),
      fan: root.querySelector('[data-node="hx"] ha-icon'),
      auto: root.querySelector("[data-auto]"), sets: root.querySelector("[data-sets]"), note: root.querySelector("[data-note]"),
      modes: [...root.querySelectorAll("[data-mode]")], abp: root.querySelector("[data-abp]"), gear: root.querySelector("[data-gear]"),
      set: map("[data-set]", "set"),
    };
    const ring = document.createElement("div");
    ring.className = "fanring";
    this._el.fan.replaceWith(ring);
    ring.appendChild(this._el.fan);
    this._built = true;
  }

  _set(el, text) {
    const t = text === null || text === undefined ? "" : String(text);
    if (el.textContent !== t) el.textContent = t;
  }

  // one flow line: animated in `color` while air moves through it, grey otherwise
  _line(name, on, color, seconds) {
    const el = this._el.line[name];
    const cls = on ? "line fwd" : "line idle";
    if (el.getAttribute("class") !== cls) el.setAttribute("class", cls);
    if (el.getAttribute("stroke") !== color) el.setAttribute("stroke", color);
    const dur = `${seconds}s`;
    if (on && el.style.getPropertyValue("--dur") !== dur) el.style.setProperty("--dur", dur);
  }

  // an air node: temperature, humidity, border coloured by the temperature
  _air(name, fallback) {
    const el = this._el;
    const tv = this.temp(name);
    const temp = tv.v;
    const hum = this.num(`${name}_humidity`);
    this._set(el.f[`${name}.v`], temp === null ? "–" : `${tv.est ? "≈ " : ""}${fix(temp, 1)} °C`);
    el.node[name].title = tv.est ? this.t("estimated") : "";
    this._set(el.f[`${name}.s`], hum === null ? "" : `${fix(hum, 0)} %`);
    this._set(el.f[`${name}.cap`], this.t(name));
    const color = temp === null ? fallback : tempColor(temp);
    const n = el.node[name];
    if (n.style.getPropertyValue("--c") !== color) n.style.setProperty("--c", color);
    n.classList.toggle("off", temp === null);
    return color;
  }

  _link(row, keys) {
    const id = (keys || []).map((k) => this._ids[k]).find((e) => typeof e === "string" && this._hass.states[e]) || "";
    if ((row.dataset.entity || "") === id) return;
    if (id) {
      row.dataset.entity = id;
      row.tabIndex = 0;
      row.setAttribute("role", "button");
    } else {
      delete row.dataset.entity;
      row.removeAttribute("tabindex");
      row.removeAttribute("role");
    }
  }

  _openHistory(ev) {
    const row = ev.target.closest && ev.target.closest("[data-entity]");
    if (!row || (ev.type === "keydown" && ev.key !== "Enter" && ev.key !== " ")) return;
    ev.preventDefault();
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: row.dataset.entity }, bubbles: true, composed: true }));
  }

  _onClick(ev) {
    const btn = ev.target.closest && ev.target.closest("button");
    if (!btn) {
      this._openHistory(ev);
      return;
    }
    if (btn.dataset.speed !== undefined) this._setSpeed(Number(btn.dataset.speed));
    else if (btn.hasAttribute("data-bypass")) this._toggleBypass();
    else if (btn.dataset.mode) this._call("select", "select_option", { entity_id: this._ids.mode, option: btn.dataset.mode });
    else if (btn.hasAttribute("data-abp")) this._call("switch", "toggle", { entity_id: this._ids.auto_bypass });
    else if (btn.hasAttribute("data-gear")) {
      this._showSets = !this._showSets;
      this._update();
    } else if (btn.dataset.step) this._stepSetting(...btn.dataset.step.split(":"));
  }

  _call(domain, service, data) {
    if (!this._hass || !data.entity_id) return;
    this._hass.callService(domain, service, data);
  }

  _stepSetting(key, dir) {
    const st = this._state(key);
    const v = this.num(key);
    if (!st || v === null) return;
    const a = st.attributes || {};
    const stepv = Number(a.step) || 1;
    const next = clamp(Math.round((v + Number(dir) * stepv) / stepv) * stepv, Number(a.min ?? -1e9), Number(a.max ?? 1e9));
    if (next !== v) this._call("number", "set_value", { entity_id: this._ids[key], value: next });
  }

  _settingText(key) {
    const st = this._state(key);
    const v = this.num(key);
    if (v === null) return "–";
    const a = (st && st.attributes) || {};
    const digits = Number(a.step) && Number(a.step) < 1 ? 1 : 0;
    const unit = a.unit_of_measurement ? (a.unit_of_measurement === "%" ? " %" : ` ${a.unit_of_measurement}`) : "";
    return `${fix(v, digits)}${unit}`;
  }

  _setSpeed(n) {
    const id = this._ids.fan_speed;
    if (!id || !this._hass) return;
    const domain = id.split(".")[0];
    if (domain === "select" || domain === "input_select") {
      const st = this._hass.states[id];
      const opts = (st && st.attributes && st.attributes.options) || [];
      const option = opts.find((o) => Number(o) === n);
      if (option !== undefined) this._hass.callService(domain, "select_option", { entity_id: id, option });
    } else if (domain === "number" || domain === "input_number") {
      this._hass.callService(domain, "set_value", { entity_id: id, value: n });
    }
  }

  _toggleBypass() {
    const id = this._ids.bypass;
    if (!id || !this._hass) return;
    const domain = id.split(".")[0];
    if (["switch", "input_boolean", "fan", "light"].includes(domain)) this._hass.callService(domain, "toggle", { entity_id: id });
  }

  _update() {
    if (!this._hass || !this._config) return;
    const cfg = this._config;
    const lang = String(cfg.language || (this._hass.locale && this._hass.locale.language) || this._hass.language || "en").slice(0, 2);
    if (lang !== this._lang) {
      this._lang = lang; // labels are part of the skeleton: rebuild when the language changes
      this._built = false;
    }
    if (this._built && this._builtMax !== this.maxSpeed()) this._built = false;
    if (!this._built) this._build();
    this._k = clamp(Number(cfg.scale || 1.1) || 1.1, 0.5, 3);
    this.style.setProperty("--k", String(this._k));
    applyWidths(this, cfg.min_width, cfg.max_width);
    const el = this._el;

    const none = !this._used.size;
    if (el.missing.hidden !== !none) el.missing.hidden = !none;
    if (none && !el.missing.innerHTML) el.missing.innerHTML = this.t("missing");

    const offline = this.offline();
    const running = this.running();
    const speed = this.speed();
    const max = this.maxSpeed();
    const bypass = !!this.bool("bypass");

    // air nodes; line colours follow the air temperature
    const cOut = this._air("outdoor", COLORS.outdoor);
    const cSup = this._air("supply", COLORS.supply);
    const cExt = this._air("extract", COLORS.extract);
    const cExh = this._air("exhaust", COLORS.exhaust);
    if (this.num("outdoor_temp") === null && !this._ids.outdoor_temp) el.node.outdoor.classList.remove("off");

    // exchanger: recovery efficiency (or the speed) and recovered heat
    const eff = this.efficiency();
    const rec = this.recovered();
    const status = offline ? this.t("offline") : !running ? this.t("off") : speed === null ? "" : this.t("speed_n", speed);
    this._set(el.f["hx.v"], eff !== null ? `${fix(eff * 100, 0)} %` : bypass && running ? this.t("bypass_on") : status);
    this._set(el.f["hx.s"], eff !== null ? (rec !== null ? power(rec) : status) : bypass && running ? status : "");
    el.node.hx.title = eff !== null ? this.t("efficiency") : "";
    el.node.hx.classList.toggle("off", !running);
    el.fan.classList.toggle("spin", running);
    if (running) {
      const spin = (speed ? clamp(2.4 - (1.8 * speed) / max, 0.5, 2.4) : 1.5).toFixed(1) + "s";
      if (el.fan.style.getPropertyValue("--spin") !== spin) el.fan.style.setProperty("--spin", spin);
    }

    // flows: dots move faster at a higher fan speed
    const secs = Number((speed ? clamp(3.0 - (2.0 * speed) / max, 0.8, 3) : 2).toFixed(1));
    this._line("intake", running, cOut, secs);
    this._line("core_in", running && !bypass, cOut, secs);
    this._line("bypass", running && bypass, cOut, secs);
    this._line("supply", running, cSup, secs);
    this._line("extract", running, cExt, secs);
    this._line("core_out", running, cExt, secs);
    this._line("exhaust", running, cExh, secs);

    // bypass valve: the arrow points across (bypass) or down into the exchanger
    const hasBypass = !!this._ids.bypass;
    el.valve.hidden = !hasBypass;
    const arrow = el.valve.firstElementChild;
    const turn = `rotate(${bypass ? 0 : 50}deg)`;
    if (arrow.style.transform !== turn) arrow.style.transform = turn;
    el.valve.title = `${this.t("bypass")}: ${this.t(bypass ? "open" : "closed")}`;

    for (const [pick, keys] of GRAPH) this._link(pick(el), keys);

    // chips
    const q = this.airflow();
    const chip = offline ? this.t("offline") : !running ? this.t("off") : speed === null ? this.t("on") : this.t("speed_n", speed);
    const chipTxt = running && q !== null ? `${chip} · ${fix(q, 0)} m³/h` : chip;
    this._set(el.chip.state.lastElementChild, this.mode() === "auto" && !offline ? `${this.t("auto")} · ${chipTxt}` : chipTxt);
    el.chip.bypass.hidden = !bypass;
    const problems = [];
    if (offline) problems.push(this.t("offline"));
    const exh = this.exhaust().v;
    if (running && !bypass && exh !== null && exh < 1) problems.push(this.t("frost"));
    if (this.filterDue()) problems.push(this.t("filter_due"));
    el.chip.alarm.classList.toggle("alarm", problems.length > 0);
    const icon = el.chip.alarm.firstElementChild;
    const wanted = problems.length ? "mdi:alert" : "mdi:check-circle";
    if (icon.getAttribute("icon") !== wanted) icon.setAttribute("icon", wanted);
    icon.style.color = problems.length ? "" : COLORS.ok;
    this._set(el.chip.alarm.lastElementChild, problems.length ? problems.join(", ") : this.t("ok"));

    // controls
    if (cfg.controls !== false) {
      const auto = this.mode() === "auto";
      const autoBypass = !!this.bool("auto_bypass");
      const canSpeed = !!this._ids.fan_speed && !offline && !auto;
      for (const [n, b] of Object.entries(el.speed)) {
        b.classList.toggle("on", speed === Number(n));
        b.disabled = !canSpeed;
        b.hidden = !this._ids.fan_speed;
        b.title = auto ? this.t("locked_auto") : Number(n) === 0 ? this.t("off") : this.t("speed_n", n);
      }
      el.bypassBtn.hidden = !hasBypass;
      el.bypassBtn.classList.toggle("on", bypass);
      el.bypassBtn.disabled = this.text("bypass") === null || autoBypass;
      el.bypassBtn.title = autoBypass ? this.t("locked_bypass") : "";

      // auto mode row, settings and the status line
      const hasAuto = !!this._ids.mode;
      el.auto.hidden = !hasAuto;
      if (hasAuto) {
        const m = this.mode();
        for (const b of el.modes) {
          const on = b.dataset.mode === m;
          if (b.getAttribute("aria-checked") !== String(on)) b.setAttribute("aria-checked", String(on));
          b.disabled = m === null;
        }
        el.abp.hidden = !this._ids.auto_bypass;
        el.abp.setAttribute("aria-pressed", String(autoBypass));
        el.abp.disabled = this.text("auto_bypass") === null;
        if (el.gear) el.gear.setAttribute("aria-expanded", String(!!this._showSets));
      }
      if (el.sets) el.sets.hidden = !hasAuto || !this._showSets;
      for (const k of SETTING_KEYS) {
        const span = el.set[k];
        if (!span) continue;
        span.hidden = !this._ids[k];
        if (this._ids[k]) this._set(span.querySelector(".n"), this._settingText(k));
      }
      const note = this._ids.status ? this.autoNote() : "";
      el.note.hidden = !note;
      this._set(el.note, note);
      el.ctl.hidden = !this._ids.fan_speed && !hasBypass;
      el.ctl.querySelector(".lbl").hidden = !this._ids.fan_speed;
    }

    // detail tiles
    if (cfg.details !== false) {
      TILES.forEach((t, ti) => {
        let shown = 0;
        t.rows.forEach((r, ri) => {
          const row = el.row[`${ti}.${ri}`];
          const res = r[1](this);
          const hide = res === null || res === undefined;
          if (row.hidden !== hide) row.hidden = hide;
          if (hide) return;
          shown++;
          this._link(row, r[2]);
          const val = row.lastElementChild;
          const txt = typeof res === "object" ? res.text : res;
          this._set(val, txt);
          if (val.title !== txt) val.title = txt; // full text when it is cut off
          val.classList.toggle("bad", typeof res === "object" && !!res.bad);
        });
        const tile = el.tile[ti];
        if (tile.hidden !== (shown === 0)) tile.hidden = shown === 0;
      });
    }
  }
}

// Light version: the flow diagram and controls only, without the detail tiles.
class HrvCardLight extends HrvCard {
  setConfig(config) {
    super.setConfig({ ...(config || {}), details: false });
  }
}

if (!customElements.get("hrv-card")) {
  customElements.define("hrv-card", HrvCard);
  customElements.define("hrv-card-light", HrvCardLight);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "hrv-card",
    name: "Heat recovery ventilation",
    description: "Air flow of a heat recovery ventilation unit: outdoor air through the exchanger into the house, extract air out, with fan speed and bypass controls.",
    preview: false,
  });
  window.customCards.push({
    type: "hrv-card-light",
    name: "Heat recovery ventilation (light)",
    description: "Ventilation flow diagram and controls, without the detail tiles.",
    preview: false,
  });
}
