
import httpx
import time
import logging
import threading
from datetime import datetime
from zoneinfo import ZoneInfo

from collections import OrderedDict
from copy import deepcopy


logger = logging.getLogger(__name__)


GEOCODING_URL = (
    "https://geocoding-api.open-meteo.com/v1/search"
)

WEATHER_URL = (
    "https://api.open-meteo.com/v1/forecast"
)


# Cache configuration
LOCATION_CACHE_TTL = 86400
WEATHER_CACHE_TTL = 300
MAX_CACHE_SIZE = 500


location_cache = OrderedDict()
weather_cache = OrderedDict()

cache_lock = threading.Lock()


# Persistent HTTP client for connection reuse
client = httpx.Client(
    timeout=httpx.Timeout(
        8.0,
        connect=5.0
    ),
    limits=httpx.Limits(
        max_connections=10,
        max_keepalive_connections=5,
        keepalive_expiry=60.0
    )
)


# Retrieve valid cached data
def get_cached(cache, key):

    with cache_lock:

        entry = cache.get(key)

        if entry is None:
            return None

        expires_at, value = entry

        if time.monotonic() >= expires_at:

            del cache[key]

            return None

        cache.move_to_end(key)

        return deepcopy(value)


# Store successful data in cache
def set_cached(cache, key, value, ttl):

    with cache_lock:

        cache[key] = (
            time.monotonic() + ttl,
            deepcopy(value)
        )

        cache.move_to_end(key)

        while len(cache) > MAX_CACHE_SIZE:

            cache.popitem(last=False)


# Retrieve city coordinates
def get_location(city):

    key = city.strip().casefold()

    cached_location = get_cached(
        location_cache,
        key
    )

    if cached_location is not None:

        logger.info(
            "Location cache HIT: %s",
            city
        )

        return cached_location

    logger.info(
        "Location cache MISS: %s",
        city
    )

    start = time.perf_counter()

    response = client.get(
        GEOCODING_URL,
        params={
            "name": city,
            "count": 1,
            "language": "en",
            "format": "json",
            "countryCode": "IN"
        }
    )

    response.raise_for_status()

    logger.info(
        "Geocoding latency: %.3f seconds",
        time.perf_counter() - start
    )

    locations = response.json().get(
        "results", []
    )

    if not locations:
        return None

    location = locations[0]

    set_cached(
        location_cache,
        key,
        location,
        LOCATION_CACHE_TTL
    )

    return location


# Main weather engine
def get_weather(city):

    total_start = time.perf_counter()

    city = city.strip()

    if not city:

        return {
            "error": "Please provide a city name."
        }

    key = city.casefold()

    # Check weather cache first
    cached_weather = get_cached(
        weather_cache,
        key
    )

    if cached_weather is not None:

        logger.info(
            "Weather cache HIT: %s",
            city
        )

        logger.info(
            "Cached weather latency: %.4f seconds",
            time.perf_counter() - total_start
        )

        return cached_weather

    logger.info(
        "Weather cache MISS: %s",
        city
    )

    try:

        location = get_location(city)

        if location is None:

            return {
                "error": "Location not found."
            }

        weather_start = time.perf_counter()

        weather_response = client.get(
            WEATHER_URL,
            params={
                "latitude": location["latitude"],
                "longitude": location["longitude"],
                "current": (
                    "temperature_2m,"
                    "relative_humidity_2m,"
                    "apparent_temperature,"
                    "rain,"
                    "weather_code,"
                    "wind_speed_10m"
                ),
                "timezone": "auto"
            }
        )

        weather_response.raise_for_status()

        logger.info(
            "Weather API latency: %.3f seconds",
            time.perf_counter() - weather_start
        )

        current = weather_response.json()["current"]

        result = {
            "city": location["name"],
            "state": location.get("admin1", ""),
            "country": location.get("country", ""),
            "temperature": current["temperature_2m"],
            "feels_like": current["apparent_temperature"],
            "humidity": current["relative_humidity_2m"],
            "rain_mm": current["rain"],
            "wind_speed": current["wind_speed_10m"],
            "weather_code": current["weather_code"],
            "updated_at": current["time"],
            "source": "Open-Meteo"
        }

        # Cache only successful weather responses
        set_cached(
            weather_cache,
            key,
            result,
            WEATHER_CACHE_TTL
        )

        logger.info(
            "Fresh weather latency: %.3f seconds",
            time.perf_counter() - total_start
        )

        return result

    except (httpx.HTTPError, KeyError, ValueError) as error:

        logger.warning(
            "Weather request failed: %s",
            type(error).__name__
        )

        return {
            "error": "Weather information is currently unavailable."
        }


# Seven-day weather forecast engine

def get_weather_forecast(city):

    if not isinstance(city, str) or not city.strip():

        return {
            "error": "Please provide a city name."
        }

    city = city.strip()

    today = datetime.now(
        ZoneInfo("Asia/Kolkata")
    ).date().isoformat()

    key = ("forecast", city.casefold(), today)

    cached_forecast = get_cached(
        weather_cache,
        key
    )

    if cached_forecast is not None:

        logger.info(
            "Forecast cache HIT: %s",
            city
        )

        return cached_forecast

    start = time.perf_counter()

    try:

        location = get_location(city)

        if location is None:

            return {
                "error": "Location not found."
            }

        response = client.get(
            WEATHER_URL,
            params={
                "latitude": location["latitude"],
                "longitude": location["longitude"],
                "daily": (
                    "temperature_2m_max,"
                    "temperature_2m_min,"
                    "precipitation_probability_max,"
                    "rain_sum,"
                    "weather_code,"
                    "wind_speed_10m_max"
                ),
                "forecast_days": 7,
                "timezone": "auto"
            }
        )

        response.raise_for_status()

        data = response.json()

        daily = data["daily"]

        forecasts = []

        for index, date in enumerate(daily["time"]):

            forecasts.append({
                "date": date,
                "minimum_temperature": daily[
                    "temperature_2m_min"
                ][index],
                "maximum_temperature": daily[
                    "temperature_2m_max"
                ][index],
                "precipitation_probability_max": daily[
                    "precipitation_probability_max"
                ][index],
                "rain_mm": daily[
                    "rain_sum"
                ][index],
                "maximum_wind_speed": daily[
                    "wind_speed_10m_max"
                ][index],
                "weather_code": daily[
                    "weather_code"
                ][index]
            })

        if not forecasts:

            return {
                "error": "No forecast data available."
            }

        result = {
            "status": "success",
            "city": location["name"],
            "state": location.get("admin1", ""),
            "country": location.get("country", ""),
            "timezone": data.get("timezone"),
            "forecast_days": len(forecasts),
            "forecast": forecasts,
            "source": "Open-Meteo"
        }

        set_cached(
            weather_cache,
            key,
            result,
            WEATHER_CACHE_TTL
        )

        logger.info(
            "Forecast latency: %.3f seconds",
            time.perf_counter() - start
        )

        return result

    except (
        httpx.HTTPError,
        KeyError,
        ValueError,
        TypeError,
        IndexError
    ) as error:

        logger.warning(
            "Forecast request failed: %s",
            type(error).__name__
        )

        return {
            "error": "Weather forecast is currently unavailable."
        }



# Inspect cache statistics
def get_cache_stats():

    with cache_lock:

        return {
            "location_entries": len(location_cache),
            "weather_entries": len(weather_cache),
            "location_ttl_seconds": LOCATION_CACHE_TTL,
            "weather_ttl_seconds": WEATHER_CACHE_TTL,
            "max_entries_per_cache": MAX_CACHE_SIZE
        }


# Clear caches for diagnostic testing
def clear_weather_cache():

    with cache_lock:

        location_cache.clear()
        weather_cache.clear()

    logger.info("Weather caches cleared.")


# Close HTTP client during application shutdown
def close_weather_client():

    client.close()
