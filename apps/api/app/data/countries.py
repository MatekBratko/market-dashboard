"""Country normalization + continent grouping.

The DB carries either ISO-2 codes (set by our Wikipedia seed) or full names
(set by yfinance's Ticker.info). We canonicalize to a single human-readable
label on read so the UI doesn't show "US" and "United States" side by side.
"""

# Maps every variant we've seen (ISO-2, ISO-3, yfinance long form, common
# synonyms) to a single canonical full name.
COUNTRY_NORMALIZE: dict[str, str] = {
    # North America
    "US": "United States",
    "USA": "United States",
    "United States": "United States",
    "United States of America": "United States",
    "CA": "Canada",
    "CAN": "Canada",
    "Canada": "Canada",
    "MX": "Mexico",
    "Mexico": "Mexico",
    "Bermuda": "Bermuda",
    "BM": "Bermuda",

    # Europe
    "DE": "Germany",
    "Germany": "Germany",
    "GB": "United Kingdom",
    "UK": "United Kingdom",
    "United Kingdom": "United Kingdom",
    "Great Britain": "United Kingdom",
    "FR": "France",
    "France": "France",
    "ES": "Spain",
    "Spain": "Spain",
    "IT": "Italy",
    "Italy": "Italy",
    "NL": "Netherlands",
    "Netherlands": "Netherlands",
    "CH": "Switzerland",
    "Switzerland": "Switzerland",
    "IE": "Ireland",
    "Ireland": "Ireland",
    "SE": "Sweden",
    "Sweden": "Sweden",
    "DK": "Denmark",
    "Denmark": "Denmark",
    "NO": "Norway",
    "Norway": "Norway",
    "FI": "Finland",
    "Finland": "Finland",
    "BE": "Belgium",
    "Belgium": "Belgium",
    "AT": "Austria",
    "Austria": "Austria",
    "PT": "Portugal",
    "Portugal": "Portugal",
    "LU": "Luxembourg",
    "Luxembourg": "Luxembourg",
    "PL": "Poland",
    "Poland": "Poland",
    "CZ": "Czech Republic",
    "Czech Republic": "Czech Republic",
    "GR": "Greece",
    "Greece": "Greece",
    "JE": "Jersey",
    "Jersey": "Jersey",
    "SI": "Slovenia",
    "Slovenia": "Slovenia",
    "HU": "Hungary",
    "Hungary": "Hungary",
    "RO": "Romania",
    "Romania": "Romania",
    "HR": "Croatia",
    "Croatia": "Croatia",

    # Asia
    "JP": "Japan",
    "Japan": "Japan",
    "CN": "China",
    "China": "China",
    "HK": "Hong Kong",
    "Hong Kong": "Hong Kong",
    "TW": "Taiwan",
    "Taiwan": "Taiwan",
    "KR": "South Korea",
    "South Korea": "South Korea",
    "Korea": "South Korea",
    "IN": "India",
    "India": "India",
    "IL": "Israel",
    "Israel": "Israel",
    "SG": "Singapore",
    "Singapore": "Singapore",
    "AE": "United Arab Emirates",
    "United Arab Emirates": "United Arab Emirates",
    "SA": "Saudi Arabia",
    "Saudi Arabia": "Saudi Arabia",
    "TH": "Thailand",
    "Thailand": "Thailand",
    "ID": "Indonesia",
    "Indonesia": "Indonesia",
    "MY": "Malaysia",
    "Malaysia": "Malaysia",
    "PH": "Philippines",
    "Philippines": "Philippines",
    "VN": "Vietnam",
    "Vietnam": "Vietnam",

    # Oceania
    "AU": "Australia",
    "Australia": "Australia",
    "NZ": "New Zealand",
    "New Zealand": "New Zealand",

    # South America
    "BR": "Brazil",
    "Brazil": "Brazil",
    "AR": "Argentina",
    "Argentina": "Argentina",
    "CL": "Chile",
    "Chile": "Chile",
    "CO": "Colombia",
    "Colombia": "Colombia",

    # Africa
    "ZA": "South Africa",
    "South Africa": "South Africa",
    "NG": "Nigeria",
    "Nigeria": "Nigeria",
    "EG": "Egypt",
    "Egypt": "Egypt",
    "MA": "Morocco",
    "Morocco": "Morocco",
}

# Maps the canonical name (full English) to a continent label.
CONTINENT: dict[str, str] = {
    # North America
    "United States": "North America",
    "Canada": "North America",
    "Mexico": "North America",
    "Bermuda": "North America",
    # Europe
    "Germany": "Europe",
    "United Kingdom": "Europe",
    "France": "Europe",
    "Spain": "Europe",
    "Italy": "Europe",
    "Netherlands": "Europe",
    "Switzerland": "Europe",
    "Ireland": "Europe",
    "Sweden": "Europe",
    "Denmark": "Europe",
    "Norway": "Europe",
    "Finland": "Europe",
    "Belgium": "Europe",
    "Austria": "Europe",
    "Portugal": "Europe",
    "Luxembourg": "Europe",
    "Poland": "Europe",
    "Czech Republic": "Europe",
    "Greece": "Europe",
    "Jersey": "Europe",
    "Slovenia": "Europe",
    "Hungary": "Europe",
    "Romania": "Europe",
    "Croatia": "Europe",
    # Asia
    "Japan": "Asia",
    "China": "Asia",
    "Hong Kong": "Asia",
    "Taiwan": "Asia",
    "South Korea": "Asia",
    "India": "Asia",
    "Israel": "Asia",
    "Singapore": "Asia",
    "United Arab Emirates": "Asia",
    "Saudi Arabia": "Asia",
    "Thailand": "Asia",
    "Indonesia": "Asia",
    "Malaysia": "Asia",
    "Philippines": "Asia",
    "Vietnam": "Asia",
    # Oceania
    "Australia": "Oceania",
    "New Zealand": "Oceania",
    # South America
    "Brazil": "South America",
    "Argentina": "South America",
    "Chile": "South America",
    "Colombia": "South America",
    # Africa
    "South Africa": "Africa",
    "Nigeria": "Africa",
    "Egypt": "Africa",
    "Morocco": "Africa",
}

CONTINENT_ORDER = [
    "North America",
    "Europe",
    "Asia",
    "Oceania",
    "South America",
    "Africa",
    "Other",
]


def canonical(raw: str) -> str:
    """Return the canonical full-English country name for a raw db value.

    Unknown values are returned as-is so we don't lose data; the UI will just
    show them under the 'Other' continent group.
    """
    if not raw:
        return ""
    return COUNTRY_NORMALIZE.get(raw.strip(), raw.strip())


def continent_for(country: str) -> str:
    return CONTINENT.get(country, "Other")
