"""Constants for the HRV Card integration."""

DOMAIN = "hrv_card"
CARD_FILE = "hrv-card.js"
CARD_URL = f"/{DOMAIN}/{CARD_FILE}"

MODES = ["manual", "auto"]

# options: the unit's entities
CONF_FAN_SPEED = "fan_speed"
CONF_BYPASS = "bypass"
CONF_EXTRACT_HUMIDITY = "extract_humidity"
CONF_EXTRACT_TEMP = "extract_temp"
CONF_OUTDOOR_TEMP = "outdoor_temp"
CONF_INDOOR_TEMP = "indoor_temp"
# options: tuning
CONF_VENT_SPEED = "vent_speed"
CONF_COOL_SPEED = "cool_speed"
CONF_SAMPLE_TIME = "sample_time"
CONF_SAMPLE_GAP = "sample_gap"

DEFAULT_VENT_SPEED = 1
DEFAULT_COOL_SPEED = 2
DEFAULT_SAMPLE_TIME = 180  # s of running before the extract sensor reads room air
DEFAULT_SAMPLE_GAP = 10  # min the fan may stand still before a humidity sample

# settings shown as number entities: key -> (default, min, max, step)
SETTINGS = {
    "vent_interval": (30, 10, 240, 5),  # min, one ventilation run starts this often
    "vent_duration": (5, 1, 60, 1),  # min, length of a ventilation run
    "humidity_rise": (8, 3, 30, 1),  # %RH above the usual level that starts drying
    "bypass_indoor": (25, 18, 35, 0.5),  # °C, auto bypass: indoors warmer than this
    "bypass_outdoor": (20, 5, 30, 0.5),  # °C, auto bypass: outdoors at least this warm
}
