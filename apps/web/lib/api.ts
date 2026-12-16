const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function j<T>(p: Promise<Response>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export const api = {
  candles: <T = unknown>(
    symbol: string,
    asset_type: string,
    tf: string,
    limit = 500,
    exchange: string = "binance",
  ) =>
    j<T>(
      fetch(
        `${API}/candles?symbol=${encodeURIComponent(symbol)}&asset_type=${asset_type}&tf=${tf}&limit=${limit}&exchange=${exchange}`,
      ),
    ),

  listWatchlists: <T = unknown>() => j<T>(fetch(`${API}/watchlists`)),
  createWatchlist: <T = unknown>(name: string) =>
    j<T>(
      fetch(`${API}/watchlists`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
    ),
  renameWatchlist: <T = unknown>(id: number, name: string) =>
    j<T>(
      fetch(`${API}/watchlists/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      }),
    ),
  deleteWatchlist: <T = unknown>(id: number) =>
    j<T>(fetch(`${API}/watchlists/${id}`, { method: "DELETE" })),
  addItem: <T = unknown>(
    wid: number,
    symbol: string,
    asset_type: string,
    exchange: string = "binance",
  ) =>
    j<T>(
      fetch(`${API}/watchlists/${wid}/items`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ symbol, asset_type, exchange }),
      }),
    ),
  removeItem: <T = unknown>(wid: number, iid: number) =>
    j<T>(
      fetch(`${API}/watchlists/${wid}/items/${iid}`, { method: "DELETE" }),
    ),
  moveItem: <T = unknown>(
    wid: number,
    iid: number,
    target_watchlist_id: number,
    new_index: number,
  ) =>
    j<T>(
      fetch(`${API}/watchlists/${wid}/items/${iid}/move`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target_watchlist_id, new_index }),
      }),
    ),

  search: <T = unknown>(q: string, asset_type: string, limit = 10) =>
    j<T>(
      fetch(
        `${API}/search?q=${encodeURIComponent(q)}&asset_type=${asset_type}&limit=${limit}`,
      ),
    ),

  listAlerts: <T = unknown>() => j<T>(fetch(`${API}/alerts`)),
  createAlert: <T = unknown>(body: {
    symbol: string;
    asset_type: string;
    condition: string;
    price: number;
    exchange?: string;
  }) =>
    j<T>(
      fetch(`${API}/alerts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ exchange: "binance", ...body }),
      }),
    ),
  toggleAlert: <T = unknown>(id: number, active: boolean) =>
    j<T>(
      fetch(`${API}/alerts/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active }),
      }),
    ),
  deleteAlert: <T = unknown>(id: number) =>
    j<T>(fetch(`${API}/alerts/${id}`, { method: "DELETE" })),

  liveWsUrl: (
    symbols: string[],
    interval = "1m",
    exchange: string = "binance",
  ) =>
    `${API.replace(/^http/, "ws")}/ws/live?symbols=${symbols.join(",")}&interval=${interval}&exchange=${exchange}`,

  discoverMeta: <T = unknown>() => j<T>(fetch(`${API}/discover/meta`)),
  discover: <T = unknown>() => j<T>(fetch(`${API}/discover`)),
  earningsMap: <T = unknown>() => j<T>(fetch(`${API}/discover/earnings`)),
  fxRates: <T = unknown>() => j<T>(fetch(`${API}/discover/fx`)),

  analyticsAssetClasses: <T = unknown>() =>
    j<T>(fetch(`${API}/analytics/asset-classes`)),
  analyticsIndexRibbon: <T = unknown>(period: string = "3mo") =>
    j<T>(fetch(`${API}/analytics/index-ribbon?period=${encodeURIComponent(period)}`)),
  analyticsSectors: <T = unknown>() => j<T>(fetch(`${API}/analytics/sectors`)),
  analyticsWatchlistPulse: <T = unknown>() =>
    j<T>(fetch(`${API}/analytics/watchlist-pulse`)),
  analyticsVix: <T = unknown>() => j<T>(fetch(`${API}/analytics/vix`)),
  analyticsCryptoFng: <T = unknown>() =>
    j<T>(fetch(`${API}/analytics/crypto-fng`)),
  analyticsCorrelations: <T = unknown>(windowDays: number = 30) =>
    j<T>(fetch(`${API}/analytics/correlations?window_days=${windowDays}`)),
  analyticsEconomicCalendar: <T = unknown>(daysAhead: number = 30) =>
    j<T>(fetch(`${API}/analytics/economic-calendar?days_ahead=${daysAhead}`)),
  analyticsHousing: <T = unknown>() => j<T>(fetch(`${API}/analytics/housing`)),
  analyticsCompareRibbon: <T = unknown>(entries: string[], period: string) =>
    j<T>(
      fetch(
        `${API}/analytics/compare-ribbon?period=${period}${entries
          .map((e) => `&s=${encodeURIComponent(e)}`)
          .join("")}`,
      ),
    ),
  discoverCryptoMeta: <T = unknown>() => j<T>(fetch(`${API}/discover/crypto/meta`)),
  discoverCrypto: <T = unknown>() => j<T>(fetch(`${API}/discover/crypto`)),
  discoverCommoditiesMeta: <T = unknown>() =>
    j<T>(fetch(`${API}/discover/commodities/meta`)),
  discoverCommodities: <T = unknown>() => j<T>(fetch(`${API}/discover/commodities`)),
  discoverAdd: <T = unknown>(symbol: string) =>
    j<T>(
      fetch(`${API}/discover/items`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ symbol }),
      }),
    ),
  discoverDelete: <T = unknown>(symbol: string) =>
    j<T>(
      fetch(`${API}/discover/items/${encodeURIComponent(symbol)}`, {
        method: "DELETE",
      }),
    ),

  realEstateRegions: <T = unknown>(propertyType: string = "apartment") =>
    j<T>(
      fetch(
        `${API}/realestate/si/regions?property_type=${encodeURIComponent(propertyType)}`,
      ),
    ),
  realEstateSeries: <T = unknown>(propertyType: string = "apartment") =>
    j<T>(
      fetch(
        `${API}/realestate/si/series?property_type=${encodeURIComponent(propertyType)}`,
      ),
    ),
  realEstateMortgage: <T = unknown>() =>
    j<T>(fetch(`${API}/realestate/si/mortgage`)),
  realEstateLjubljanaDistricts: <T = unknown>(propertyType: string = "apartment") =>
    j<T>(
      fetch(
        `${API}/realestate/si/ljubljana-districts?property_type=${encodeURIComponent(propertyType)}`,
      ),
    ),

  fundamentals: <T = unknown>(symbol: string, asset_type: string = "stock") =>
    j<T>(
      fetch(
        `${API}/fundamentals/${encodeURIComponent(symbol)}?asset_type=${asset_type}`,
      ),
    ),
};
