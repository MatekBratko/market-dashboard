export type AssetType = "crypto" | "stock";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type Exchange = "binance" | "mexc";

export type WatchlistItem = {
  id: number;
  watchlist_id: number;
  symbol: string;
  asset_type: AssetType;
  exchange: Exchange;
  sort_order: number;
};

export type Watchlist = {
  id: number;
  name: string;
  sort_order: number;
  items: WatchlistItem[];
};

export type SearchResult = {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
};

export type Alert = {
  id: number;
  symbol: string;
  asset_type: AssetType;
  exchange: Exchange;
  condition: "above" | "below";
  price: number;
  active: boolean;
  muted_until: string | null;
  created_at: string;
  last_fired_at: string | null;
};

export type Fundamentals = {
  symbol: string;
  as_of: string;
  name: string;
  sector: string;
  industry: string;
  country: string;
  currency: string;
  market_cap: number | null;
  enterprise_value: number | null;
  pe_trailing: number | null;
  pe_forward: number | null;
  peg: number | null;
  pb: number | null;
  ps: number | null;
  ev_ebitda: number | null;
  dividend_yield_pct: number | null;
  dividend_rate: number | null;
  payout_ratio: number | null;
  beta: number | null;
  roe_pct: number | null;
  roa_pct: number | null;
  profit_margin_pct: number | null;
  operating_margin_pct: number | null;
  gross_margin_pct: number | null;
  revenue_growth_pct: number | null;
  earnings_growth_pct: number | null;
  debt_to_equity: number | null;
  current_ratio: number | null;
  quick_ratio: number | null;
  free_cashflow: number | null;
  operating_cashflow: number | null;
  fifty_two_week_low: number | null;
  fifty_two_week_high: number | null;
  analyst_target_mean: number | null;
  analyst_recommendation: string;
  analyst_count: number | null;
  shares_outstanding: number | null;
};

export type RealEstatePropertyType = "apartment" | "house";

export type RealEstateRegionItem = {
  region_code: string;
  region_label: string;
  latest_period: string;
  median_eur_per_m2: number;
  sample: number | null;
  source: string;
  yoy_pct: number | null;
  five_y_pct: number | null;
};

export type RealEstateNational = {
  mean_eur_per_m2: number | null;
  yoy_pct: number | null;
  most_expensive_label: string | null;
  most_expensive_eur_per_m2: number | null;
};

export type RealEstateRegionsResponse = {
  property_type: RealEstatePropertyType;
  items: RealEstateRegionItem[];
  national: RealEstateNational;
  anchor_period: string | null;
  history_years: string[];
  source_url: string;
  source_label: string;
  as_of: string;
};

export type RealEstateSeriesPoint = {
  period: string;
  median_eur_per_m2: number;
  sample: number | null;
  source: string;
};

export type RealEstateSeriesItem = {
  region_code: string;
  region_label: string;
  series: RealEstateSeriesPoint[];
};

export type RealEstateSeriesResponse = {
  property_type: RealEstatePropertyType;
  items: RealEstateSeriesItem[];
  source_url: string;
  source_label: string;
  as_of: string;
};

export type MortgageRatePoint = {
  period: string;       // "YYYY-MM"
  rate_pct: number;
};

export type MortgageRateSeries = {
  maturity: "total" | "fixed_over_10y";
  label: string;
  series: MortgageRatePoint[];
};

export type MortgageResponse = {
  items: MortgageRateSeries[];
  latest_total_pct: number | null;
  latest_fixed_over_10y_pct: number | null;
  source_url: string;
  source_label: string;
  as_of: string;
};

export type LjubljanaDistrictItem = {
  lao_name: string;
  period: string;
  sample: number;
  median_eur_per_m2: number | null;
  median_price_eur: number | null;
  area_m2: number;
};

export type LjubljanaDistrictsResponse = {
  property_type: RealEstatePropertyType;
  items: LjubljanaDistrictItem[];
  source_url: string;
  source_label: string;
  as_of: string;
};

