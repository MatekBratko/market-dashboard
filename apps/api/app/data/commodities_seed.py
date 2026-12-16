"""Hand-curated commodity universe for the Discover Commodities tab.

47 instruments across 7 types and 3 instrument kinds. Names and descriptions
are written here (not read from Yahoo), so the user sees `Gold` instead of
`Gold Apr 24 (CME)` and gets a clear hover tooltip explaining what they are
actually trading.

Yahoo coverage notes baked in:
- LME futures (aluminum/zinc/nickel) are unavailable, so DBB/JJN ETFs cover.
- Uranium has no spot futures on Yahoo — only miner ETFs (URA/URNM).
- Lumber moved from LB to LBR after CME relisting.
"""

from __future__ import annotations

COMMODITIES: list[dict] = [
    # ── METALS — PRECIOUS ────────────────────────────────────────────────
    {"symbol": "GC=F", "name": "Gold",                    "type": "Metals",       "instrument": "Futures",
     "description": "Front-month COMEX gold futures. Cleanest price exposure."},
    {"symbol": "SI=F", "name": "Silver",                  "type": "Metals",       "instrument": "Futures",
     "description": "Front-month COMEX silver futures."},
    {"symbol": "PL=F", "name": "Platinum",                "type": "Metals",       "instrument": "Futures",
     "description": "NYMEX platinum futures."},
    {"symbol": "PA=F", "name": "Palladium",               "type": "Metals",       "instrument": "Futures",
     "description": "NYMEX palladium futures."},
    {"symbol": "GLD",  "name": "SPDR Gold Trust",         "type": "Metals",       "instrument": "ETF",
     "description": "Physically-backed: vault gold. Tracks spot, minus ~0.4% expense ratio."},
    {"symbol": "SLV",  "name": "iShares Silver Trust",    "type": "Metals",       "instrument": "ETF",
     "description": "Physically-backed silver in vault."},
    {"symbol": "PPLT", "name": "Aberdeen Platinum",       "type": "Metals",       "instrument": "ETF",
     "description": "Physically-backed platinum."},
    {"symbol": "GDX",  "name": "VanEck Gold Miners",      "type": "Metals",       "instrument": "Mining",
     "description": "Equity ETF of large-cap gold miners. Correlates with gold, adds company-specific risk."},

    # ── METALS — INDUSTRIAL ──────────────────────────────────────────────
    {"symbol": "HG=F", "name": "Copper",                  "type": "Metals",       "instrument": "Futures",
     "description": "COMEX copper futures."},
    {"symbol": "COPX", "name": "Global X Copper Miners",  "type": "Metals",       "instrument": "Mining",
     "description": "Equity ETF of copper miners worldwide."},
    {"symbol": "DBB",  "name": "Invesco DB Base Metals",  "type": "Metals",       "instrument": "ETF",
     "description": "Basket: copper + aluminum + zinc futures. Way to access LME-style exposure on Yahoo."},
    {"symbol": "JJN",  "name": "iPath Nickel ETN",        "type": "Metals",       "instrument": "ETF",
     "description": "Only retail-accessible nickel proxy on Yahoo (LME nickel itself unavailable)."},
    {"symbol": "REMX", "name": "VanEck Rare Earth Metals","type": "Metals",       "instrument": "Mining",
     "description": "Rare earth miners (neodymium, cerium, dysprosium). Geopolitically-sensitive."},

    # ── ENERGY ──────────────────────────────────────────────────────────
    {"symbol": "CL=F", "name": "WTI Crude Oil",           "type": "Energy",       "instrument": "Futures",
     "description": "NYMEX West Texas Intermediate. US light sweet crude benchmark."},
    {"symbol": "BZ=F", "name": "Brent Crude Oil",         "type": "Energy",       "instrument": "Futures",
     "description": "ICE Brent. European / global crude benchmark."},
    {"symbol": "NG=F", "name": "Natural Gas",             "type": "Energy",       "instrument": "Futures",
     "description": "Henry Hub natural gas. Very seasonal, very volatile."},
    {"symbol": "HO=F", "name": "Heating Oil",             "type": "Energy",       "instrument": "Futures",
     "description": "NYMEX ULSD (ultra-low sulfur diesel). Winter-sensitive."},
    {"symbol": "RB=F", "name": "Gasoline (RBOB)",         "type": "Energy",       "instrument": "Futures",
     "description": "Reformulated blendstock for oxygenate blending. US gasoline benchmark."},
    {"symbol": "USO",  "name": "US Oil Fund",             "type": "Energy",       "instrument": "ETF",
     "description": "Tracks WTI via rolling futures. Loses ~5-10%/yr to contango in normal markets."},
    {"symbol": "BNO",  "name": "US Brent Oil Fund",       "type": "Energy",       "instrument": "ETF",
     "description": "Brent equivalent of USO. Same contango drag mechanic."},
    {"symbol": "UNG",  "name": "US Natural Gas Fund",     "type": "Energy",       "instrument": "ETF",
     "description": "Tracks Henry Hub via rolling futures. Notorious decay over long holds."},
    {"symbol": "URA",  "name": "Global X Uranium Miners", "type": "Energy",       "instrument": "Mining",
     "description": "Uranium miners ETF. Only practical retail access — no spot uranium futures on Yahoo."},
    {"symbol": "URNM", "name": "Sprott Uranium Miners",   "type": "Energy",       "instrument": "Mining",
     "description": "Purer uranium play than URA; weighted toward physical uranium holdings + pure-play miners."},

    # ── GRAINS ──────────────────────────────────────────────────────────
    {"symbol": "ZC=F", "name": "Corn",                    "type": "Grains",       "instrument": "Futures",
     "description": "CBOT corn. US #2 yellow. Weather-driven."},
    {"symbol": "ZW=F", "name": "Wheat (Chicago)",         "type": "Grains",       "instrument": "Futures",
     "description": "CBOT soft red winter wheat. Most-quoted wheat benchmark."},
    {"symbol": "KE=F", "name": "Wheat (Kansas)",          "type": "Grains",       "instrument": "Futures",
     "description": "CBOT hard red winter wheat. Higher protein than Chicago wheat."},
    {"symbol": "ZS=F", "name": "Soybeans",                "type": "Grains",       "instrument": "Futures",
     "description": "CBOT soybeans."},
    {"symbol": "ZM=F", "name": "Soybean Meal",            "type": "Grains",       "instrument": "Futures",
     "description": "Soybean meal (animal feed). Soy crush product."},
    {"symbol": "ZL=F", "name": "Soybean Oil",             "type": "Grains",       "instrument": "Futures",
     "description": "Soybean oil (cooking + biodiesel). Soy crush product."},
    {"symbol": "ZO=F", "name": "Oats",                    "type": "Grains",       "instrument": "Futures",
     "description": "CBOT oats. Smaller, thinner market than corn/wheat."},
    {"symbol": "ZR=F", "name": "Rough Rice",              "type": "Grains",       "instrument": "Futures",
     "description": "CBOT rough rice. Thin liquidity vs other grains."},

    # ── SOFTS ───────────────────────────────────────────────────────────
    {"symbol": "KC=F", "name": "Coffee",                  "type": "Softs",        "instrument": "Futures",
     "description": "ICE Arabica coffee. Brazil-weather-driven."},
    {"symbol": "SB=F", "name": "Sugar #11",               "type": "Softs",        "instrument": "Futures",
     "description": "ICE world sugar (raw cane)."},
    {"symbol": "CC=F", "name": "Cocoa",                   "type": "Softs",        "instrument": "Futures",
     "description": "ICE cocoa. West Africa supply-dominated."},
    {"symbol": "CT=F", "name": "Cotton",                  "type": "Softs",        "instrument": "Futures",
     "description": "ICE cotton #2."},
    {"symbol": "OJ=F", "name": "Orange Juice",            "type": "Softs",        "instrument": "Futures",
     "description": "ICE FCOJ-A (frozen concentrated). Florida hurricane risk."},
    {"symbol": "LBR=F","name": "Lumber",                  "type": "Softs",        "instrument": "Futures",
     "description": "CME lumber (relisted from LB=F). Housing-cycle sensitive."},
    {"symbol": "DBA",  "name": "Invesco DB Agriculture",  "type": "Softs",        "instrument": "ETF",
     "description": "Diversified ag basket: corn, wheat, soy, sugar, cattle."},

    # ── LIVESTOCK ───────────────────────────────────────────────────────
    {"symbol": "LE=F", "name": "Live Cattle",             "type": "Livestock",    "instrument": "Futures",
     "description": "CME live cattle (slaughter-ready)."},
    {"symbol": "GF=F", "name": "Feeder Cattle",           "type": "Livestock",    "instrument": "Futures",
     "description": "CME feeder cattle (younger, headed to feedlots)."},
    {"symbol": "HE=F", "name": "Lean Hogs",               "type": "Livestock",    "instrument": "Futures",
     "description": "CME lean hogs (slaughter-ready pigs)."},

    # ── DAIRY ──────────────────────────────────────────────────────────
    {"symbol": "DC=F", "name": "Class III Milk",          "type": "Dairy",        "instrument": "Futures",
     "description": "CME class III milk (used to make cheese). Thinly traded."},
    {"symbol": "CB=F", "name": "Cash-Settled Butter",     "type": "Dairy",        "instrument": "Futures",
     "description": "CME cash-settled butter. Thin market."},

    # ── DIVERSIFIED BASKETS ─────────────────────────────────────────────
    {"symbol": "DBC",  "name": "Invesco DB Commodity Index","type": "Diversified","instrument": "ETF",
     "description": "Broad: energy + metals + ag futures. Heavily energy-weighted."},
    {"symbol": "PDBC", "name": "Optimum Yield Diversified", "type": "Diversified","instrument": "ETF",
     "description": "K-1-free version of DBC. Friendlier for retail taxes (regular 1099)."},
    {"symbol": "GSG",  "name": "iShares GSCI Commodity",    "type": "Diversified","instrument": "ETF",
     "description": "S&P GSCI tracker. ~60% energy weighting — very oil-correlated."},
    {"symbol": "COMT", "name": "iShares Commodity Strategy","type": "Diversified","instrument": "ETF",
     "description": "Active commodity selection. Lower energy concentration than GSG."},
]
