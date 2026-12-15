
import re
import logging

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from backend.weather_engine import get_weather_forecast


logger = logging.getLogger("uvicorn.error")


# Supported Hindi city names
HINDI_CITIES = {
    "भोपाल": "Bhopal",
    "इंदौर": "Indore",
    "दिल्ली": "Delhi",
    "मुंबई": "Mumbai",
    "रीवा": "Rewa",
    "जबलपुर": "Jabalpur",
    "विदिशा": "Vidisha",
    "ग्वालियर": "Gwalior",
    "पटना": "Patna",
    "लखनऊ": "Lucknow",
    "जयपुर": "Jaipur",
    "उज्जैन": "Ujjain",
    "रायपुर": "Raipur",
    "नागपुर": "Nagpur",
    "पुणे": "Pune"
}


def route_direct_query(question):

    question = question.strip()
    question = question.rstrip("?.!।").strip()
    question = re.sub(r"\s+", " ", question)

    language = "english"

    # English forecast questions
    match = re.fullmatch(
        r"(?:what is the weather|"
        r"what will the weather be like)"
        r" in ([A-Za-z]+(?:[ -][A-Za-z]+)*) tomorrow",
        question,
        flags=re.IGNORECASE
    )

    if match:

        city = match.group(1)

    else:

        # Hindi and mixed-script Hinglish
        match = re.fullmatch(
            r"(.+?) में कल (?:का )?"
            r"(?:मौसम|वेदर|weather) "
            r"कैसा (?:रहेगा|होगा)",
            question,
            flags=re.IGNORECASE
        )

        if match:

            city = HINDI_CITIES.get(
                match.group(1),
                match.group(1)
            )

            
    

            language = (
                "hinglish"
                if re.search(
                    r"\bweather\b|वेदर",
                    question,
                    flags=re.IGNORECASE
                )
                else "hindi"
            )

        else:

            # Roman-script Hinglish
            match = re.fullmatch(
               r"([A-Za-z]+(?:[ -][A-Za-z]+)*) mein kal "
                r"(?:weather|mausam) "
                r"kaisa (?:rahega|hoga)",
                question,
                flags=re.IGNORECASE
            )

            if match is None:
                return None

            city = match.group(1)

            language = "hinglish"

    logger.info(
        "Direct forecast route: %s | Language: %s",
        city,
        language
    )

    result = get_weather_forecast(city)

    unavailable = {
        "english": "Weather forecast is currently unavailable.",
        "hindi": "मौसम का पूर्वानुमान अभी उपलब्ध नहीं है।",
        "hinglish": "अभी weather forecast उपलब्ध नहीं है।"
    }

    if result.get("status") != "success":

        if language == "hindi" or re.search(
            r"[\u0900-\u097F]", question
        ):
            return None

        return unavailable[language]

    tomorrow = (
        datetime.now(
            ZoneInfo("Asia/Kolkata")
        ).date()
        + timedelta(days=1)
    ).isoformat()

    for day in result.get("forecast", []):

        if day["date"] != tomorrow:
            continue

        minimum = day.get("minimum_temperature")
        maximum = day.get("maximum_temperature")
        rainfall = day.get("rain_mm")

        if minimum is None or maximum is None:
            return unavailable[language]

        city_name = result["city"]

        if language == "english":

            answer = (
                f"Tomorrow in {city_name}, "
                f"the temperature is expected to range "
                f"from {minimum} to {maximum} "
                "degrees Celsius."
            )

            if rainfall is not None:

                answer += (
                    f" Expected rainfall is "
                    f"{rainfall} millimetres."
                )

        else:

            hindi_city = next(
                (
                    name
                    for name, english in HINDI_CITIES.items()
                    if english.casefold() == city_name.casefold()
                ),
                city_name
            )

            if language == "hindi":

                answer = (
                    f"कल {hindi_city} में तापमान "
                    f"{minimum} से {maximum} "
                    "डिग्री सेल्सियस रहने का अनुमान है।"
                )

            else:

                answer = (
                    f"कल {hindi_city} में temperature "
                    f"{minimum} से {maximum} "
                    "डिग्री सेल्सियस रहने का अनुमान है।"
                )

            if rainfall is not None:

                answer += (
                    f" अनुमानित बारिश "
                    f"{rainfall} मिलीमीटर है।"
                )

        return answer

    return unavailable[language]
