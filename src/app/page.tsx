"use client";

import { useEffect, useMemo, useState } from "react";

type AssetClass =
  | "Equity"
  | "ETF"
  | "MutualFund"
  | "Bond"
  | "Crypto"
  | "Cash"
  | "RealEstate"
  | "PrivateEquity"
  | "Commodity"
  | "Other";

type CanonicalField =
  | "asset_name"
  | "ticker"
  | "asset_class"
  | "quantity"
  | "price"
  | "currency"
  | "fx_to_base"
  | "market_value"
  | "cost_basis"
  | "unrealized_pnl"
  | "account"
  | "institution"
  | "country"
  | "sector";

type Holding = {
  id: string;
  asset_name: string;
  ticker?: string;
  asset_class: AssetClass;
  quantity?: number;
  price?: number;
  currency: string;
  fx_to_base: number;
  market_value: number;
  cost_basis?: number;
  unrealized_pnl?: number;
  account?: string;
  institution?: string;
  country?: string;
  sector?: string;
  flags: string[];
};

type Source = {
  id: string;
  name: string;
  rawCsv: string;
  headers: string[];
  rows: string[][];
  mapping: Partial<Record<CanonicalField, string>>;
};

type Filters = {
  asset_class: string[];
  currency: string[];
  account: string[];
  country: string[];
  sector: string[];
};

type FxRates = Record<string, number>;

const ASSET_CLASSES: AssetClass[] = [
  "Equity",
  "ETF",
  "MutualFund",
  "Bond",
  "Crypto",
  "Cash",
  "RealEstate",
  "PrivateEquity",
  "Commodity",
  "Other",
];

const CANONICAL_FIELDS: {
  key: CanonicalField;
  label: string;
  required?: boolean;
  help?: string;
}[] = [
    { key: "asset_name", label: "Asset name", required: true },
    { key: "ticker", label: "Ticker" },
    { key: "asset_class", label: "Asset class", required: true },
    { key: "quantity", label: "Quantity" },
    { key: "price", label: "Price" },
    { key: "currency", label: "Currency" },
    {
      key: "fx_to_base",
      label: "FX to base",
      help: "Conversion rate from asset currency to your base currency.",
    },
    { key: "market_value", label: "Market value" },
    { key: "cost_basis", label: "Cost basis" },
    { key: "unrealized_pnl", label: "Unrealized P&L" },
    { key: "account", label: "Account" },
    { key: "institution", label: "Institution" },
    { key: "country", label: "Country" },
    { key: "sector", label: "Sector" },
  ];

const STORAGE_KEY = "hni-portfolio-state";

const FIELD_ALIASES: Record<CanonicalField, string[]> = {
  asset_name: ["asset", "name", "security", "instrument", "holding"],
  ticker: ["ticker", "symbol", "ric", "isin", "cusip"],
  asset_class: ["assetclass", "class", "category", "type"],
  quantity: ["qty", "quantity", "units", "shares"],
  price: ["price", "nav", "rate", "unitprice"],
  currency: ["currency", "ccy", "curr"],
  fx_to_base: ["fx", "fxrate", "conversion", "exchangerate"],
  market_value: ["marketvalue", "value", "mv", "market_val", "valuation"],
  cost_basis: ["cost", "costbasis", "book", "purchase", "basis"],
  unrealized_pnl: ["unrealized", "pnl", "gain", "loss", "p&l"],
  account: ["account", "acct", "portfolio", "wallet"],
  institution: ["institution", "broker", "bank", "custodian"],
  country: ["country", "region", "domicile"],
  sector: ["sector", "industry", "theme"],
};

const defaultFilters: Filters = {
  asset_class: [],
  currency: [],
  account: [],
  country: [],
  sector: [],
};

const formatNumber = (value: number, fraction = 2) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  });

const formatCompact = (value: number, currency?: string) =>
  new Intl.NumberFormat("en-US", {
    style: currency ? "currency" : "decimal",
    currency: currency || "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);

const ASSET_CLASS_LIQUIDITY: Record<AssetClass, string> = {
  Cash: "Instant",
  Bond: "Short term",
  ETF: "Short term",
  MutualFund: "Short term",
  Equity: "Mid term",
  Commodity: "Mid term",
  RealEstate: "Long term",
  PrivateEquity: "Long term",
  Crypto: "Mid term",
  Other: "Mid term",
};

const CHART_COLORS = [
  "#1d4ed8",
  "#16a34a",
  "#f97316",
  "#7c3aed",
  "#dc2626",
  "#0ea5e9",
  "#eab308",
  "#64748b",
];

const DoughnutChart = ({
  items,
  size = 180,
}: {
  items: { label: string; value: number; color: string }[];
  size?: number;
}) => {
  const radius = size / 2 - 14;
  const circumference = 2 * Math.PI * radius;
  const total = items.reduce((sum, item) => sum + item.value, 0) || 1;
  let offset = 0;
  return (
    <div className="flex items-center gap-6">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {items.map((item) => {
          const slice = (item.value / total) * circumference;
          const dashArray = `${slice} ${circumference - slice}`;
          const circle = (
            <circle
              key={item.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="transparent"
              stroke={item.color}
              strokeWidth="20"
              strokeDasharray={dashArray}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
            />
          );
          offset += slice;
          return circle;
        })}
      </svg>
      <div className="space-y-2 text-sm text-slate-600">
        {items.map((item) => (
          <div key={`legend-${item.label}`} className="flex items-center gap-2">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            <span>{item.label}</span>
            <span className="text-slate-400">
              {Math.round((item.value / total) * 100)}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

const parseNumber = (value?: string | null) => {
  if (!value) return undefined;
  const cleaned = value.replace(/[^0-9.-]/g, "");
  if (!cleaned) return undefined;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const createId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `src-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const normalizeHeader = (header: string) =>
  header.toLowerCase().replace(/[^a-z0-9]/g, "");

const normalizeCurrency = (value?: string) =>
  value?.trim().toUpperCase() || "";

const guessMapping = (headers: string[]) => {
  const mapping: Partial<Record<CanonicalField, string>> = {};
  headers.forEach((header) => {
    const normalized = normalizeHeader(header);
    (Object.keys(FIELD_ALIASES) as CanonicalField[]).forEach((field) => {
      const match = FIELD_ALIASES[field].some((alias) =>
        normalized.includes(alias),
      );
      if (match && !mapping[field]) {
        mapping[field] = header;
      }
    });
  });
  return mapping;
};

const parseCsv = (text: string) => {
  const rows: string[][] = [];
  let current = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
      continue;
    }
    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") {
        i += 1;
      }
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
      continue;
    }
    current += char;
  }
  row.push(current);
  rows.push(row);

  const trimmed = rows.filter((line) => line.some((cell) => cell.trim() !== ""));
  if (trimmed.length === 0) {
    return { headers: [] as string[], rows: [] as string[][] };
  }

  const headers = trimmed[0].map((cell) => cell.trim());
  const dataRows = trimmed.slice(1).map((cells) => {
    const adjusted = [...cells];
    while (adjusted.length < headers.length) {
      adjusted.push("");
    }
    return adjusted.slice(0, headers.length);
  });

  return { headers, rows: dataRows };
};

const buildSource = (name: string, text: string): Source => {
  const parsed = parseCsv(text);
  return {
    id: createId(),
    name,
    rawCsv: text,
    headers: parsed.headers,
    rows: parsed.rows,
    mapping: guessMapping(parsed.headers),
  };
};

const mapAssetClass = (value?: string): AssetClass => {
  if (!value) return "Other";
  const normalized = value.replace(/\s+/g, "").toLowerCase();
  const match = ASSET_CLASSES.find(
    (item) => item.toLowerCase() === normalized,
  );
  if (match) return match;
  if (normalized.includes("mutual")) return "MutualFund";
  if (normalized.includes("realestate") || normalized.includes("property"))
    return "RealEstate";
  if (normalized.includes("private")) return "PrivateEquity";
  if (normalized.includes("bond") || normalized.includes("fixed"))
    return "Bond";
  if (normalized.includes("cash")) return "Cash";
  if (normalized.includes("crypto")) return "Crypto";
  if (normalized.includes("commodity") || normalized.includes("gold"))
    return "Commodity";
  if (normalized.includes("etf")) return "ETF";
  if (normalized.includes("equity") || normalized.includes("stock"))
    return "Equity";
  return "Other";
};

const getValue = (
  headers: string[],
  row: string[],
  mapping: Partial<Record<CanonicalField, string>>,
  field: CanonicalField,
) => {
  const header = mapping[field];
  if (!header) return undefined;
  const index = headers.indexOf(header);
  if (index < 0) return undefined;
  const raw = row[index];
  return raw?.trim() || undefined;
};

const buildSummaryCsv = (
  holdings: Holding[],
  baseCurrency: string,
  totals: {
    totalMarketValue: number;
    totalCost: number;
    totalPnl: number;
  },
) => {
  const lines: string[] = [];
  lines.push(
    [
      "asset_name",
      "ticker",
      "asset_class",
      "currency",
      "market_value",
      "fx_to_base",
      `market_value_${baseCurrency}`,
      "cost_basis",
      "unrealized_pnl",
      "account",
      "institution",
      "country",
      "sector",
      "flags",
    ].join(","),
  );
  holdings.forEach((holding) => {
    lines.push(
      [
        holding.asset_name,
        holding.ticker || "",
        holding.asset_class,
        holding.currency,
        holding.market_value.toString(),
        holding.fx_to_base.toString(),
        (holding.market_value * holding.fx_to_base).toFixed(2),
        holding.cost_basis?.toString() || "",
        holding.unrealized_pnl?.toString() || "",
        holding.account || "",
        holding.institution || "",
        holding.country || "",
        holding.sector || "",
        holding.flags.join("; "),
      ]
        .map((value) =>
          value.includes(",") ? `"${value.replace(/"/g, '""')}"` : value,
        )
        .join(","),
    );
  });

  lines.push("");
  lines.push("summary");
  lines.push(`total_market_value_${baseCurrency},${totals.totalMarketValue}`);
  lines.push(`total_cost_basis_${baseCurrency},${totals.totalCost}`);
  lines.push(`total_unrealized_pnl_${baseCurrency},${totals.totalPnl}`);
  return lines.join("\n");
};

export default function Home() {
  const [sources, setSources] = useState<Source[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [baseCurrency, setBaseCurrency] = useState("USD");
  const [fxRates, setFxRates] = useState<FxRates>({});
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [step, setStep] = useState<"landing" | "mapping" | "dashboard">(
    "landing",
  );
  const [errors, setErrors] = useState<string[]>([]);
  const requiredFields: CanonicalField[] = ["asset_name", "asset_class"];

  const selectedSource = useMemo(() => {
    if (!selectedSourceId) return sources[0] || null;
    return sources.find((source) => source.id === selectedSourceId) || sources[0] || null;
  }, [sources, selectedSourceId]);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as {
        rawCsv?: string;
        mapping?: Partial<Record<CanonicalField, string>>;
        sources?: Source[];
        baseCurrency?: string;
        fxRates?: FxRates;
      };
      if (parsed.sources && parsed.sources.length > 0) {
        setSources(parsed.sources);
        setSelectedSourceId(parsed.sources[0].id);
        setBaseCurrency(parsed.baseCurrency || "USD");
        setFxRates(parsed.fxRates || {});
        setStep("mapping");
      } else if (parsed.rawCsv) {
        const fallbackSource = buildSource("Imported CSV", parsed.rawCsv);
        fallbackSource.mapping = parsed.mapping || fallbackSource.mapping;
        setSources([fallbackSource]);
        setSelectedSourceId(fallbackSource.id);
        setBaseCurrency(parsed.baseCurrency || "USD");
        setFxRates(parsed.fxRates || {});
        setStep("mapping");
      }
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    if (sources.length === 0) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ sources, baseCurrency, fxRates }),
    );
  }, [sources, baseCurrency, fxRates]);

  useEffect(() => {
    if (sources.length > 0 && !selectedSourceId) {
      setSelectedSourceId(sources[0].id);
    }
  }, [sources, selectedSourceId]);

  const holdingsWithFx = useMemo(() => {
    return holdings.map((holding) => {
      const rate = fxRates[holding.currency];
      const hasRate = Number.isFinite(rate) && rate > 0;
      const fxToBase = hasRate ? rate : holding.fx_to_base || 1;
      const flags = hasRate
        ? holding.flags.filter((flag) => flag !== "Missing FX rate")
        : holding.flags;
      return { ...holding, fx_to_base: fxToBase, flags };
    });
  }, [holdings, fxRates]);

  const allCurrencies = useMemo(() => {
    const values = new Set<string>();
    holdingsWithFx.forEach((holding) => {
      values.add(holding.currency || "Unspecified");
    });
    return Array.from(values).sort();
  }, [holdingsWithFx]);

  const fxCurrencies = useMemo(() => {
    const values = new Set(allCurrencies);
    if (baseCurrency) values.add(baseCurrency);
    return Array.from(values).sort();
  }, [allCurrencies, baseCurrency]);

  const filterOptions = useMemo(() => {
    const optionSet = {
      asset_class: new Set<string>(),
      currency: new Set<string>(),
      account: new Set<string>(),
      country: new Set<string>(),
      sector: new Set<string>(),
    };
    holdingsWithFx.forEach((holding) => {
      optionSet.asset_class.add(holding.asset_class || "Other");
      optionSet.currency.add(holding.currency || "Unspecified");
      optionSet.account.add(holding.account || "Unspecified");
      optionSet.country.add(holding.country || "Unspecified");
      optionSet.sector.add(holding.sector || "Unspecified");
    });
    return {
      asset_class: Array.from(optionSet.asset_class).sort(),
      currency: Array.from(optionSet.currency).sort(),
      account: Array.from(optionSet.account).sort(),
      country: Array.from(optionSet.country).sort(),
      sector: Array.from(optionSet.sector).sort(),
    };
  }, [holdingsWithFx]);

  const filteredHoldings = useMemo(() => {
    const matchesFilter = (key: keyof Filters, value?: string) => {
      const selected = filters[key];
      if (selected.length === 0) return true;
      const normalized = value || "Unspecified";
      return selected.includes(normalized);
    };
    return holdingsWithFx.filter(
      (holding) =>
        matchesFilter("asset_class", holding.asset_class) &&
        matchesFilter("currency", holding.currency) &&
        matchesFilter("account", holding.account) &&
        matchesFilter("country", holding.country) &&
        matchesFilter("sector", holding.sector),
    );
  }, [holdingsWithFx, filters]);

  const metrics = useMemo(() => {
    const totals = filteredHoldings.reduce(
      (acc, holding) => {
        const valueBase = holding.market_value * holding.fx_to_base;
        acc.totalMarketValue += valueBase;
        if (holding.cost_basis !== undefined) {
          acc.totalCost += holding.cost_basis * holding.fx_to_base;
        }
        if (holding.unrealized_pnl !== undefined) {
          acc.totalPnl += holding.unrealized_pnl * holding.fx_to_base;
        } else if (holding.cost_basis !== undefined) {
          acc.totalPnl += valueBase - holding.cost_basis * holding.fx_to_base;
        }
        if (holding.asset_class === "Cash") {
          acc.cash += valueBase;
        }
        return acc;
      },
      { totalMarketValue: 0, totalCost: 0, totalPnl: 0, cash: 0 },
    );

    const byAssetClass = new Map<AssetClass, number>();
    const byCurrency = new Map<string, number>();
    const byAccount = new Map<string, number>();
    filteredHoldings.forEach((holding) => {
      const valueBase = holding.market_value * holding.fx_to_base;
      byAssetClass.set(
        holding.asset_class,
        (byAssetClass.get(holding.asset_class) || 0) + valueBase,
      );
      byCurrency.set(
        holding.currency,
        (byCurrency.get(holding.currency) || 0) + valueBase,
      );
      byAccount.set(
        holding.account || "Unspecified",
        (byAccount.get(holding.account || "Unspecified") || 0) + valueBase,
      );
    });

    const sortedHoldings = [...filteredHoldings].sort(
      (a, b) =>
        b.market_value * b.fx_to_base - a.market_value * a.fx_to_base,
    );
    const topHolding = sortedHoldings[0];
    const topHoldingShare = topHolding
      ? (topHolding.market_value * topHolding.fx_to_base) /
      (totals.totalMarketValue || 1)
      : 0;
    const topFiveShare = sortedHoldings
      .slice(0, 5)
      .reduce(
        (sum, holding) =>
          sum + (holding.market_value * holding.fx_to_base) / (totals.totalMarketValue || 1),
        0,
      );

    const currencyExposure = Array.from(byCurrency.entries()).sort(
      (a, b) => b[1] - a[1],
    );
    const highestCurrencyShare = currencyExposure[0]
      ? currencyExposure[0][1] / (totals.totalMarketValue || 1)
      : 0;

    return {
      totals,
      byAssetClass: Array.from(byAssetClass.entries()).sort(
        (a, b) => b[1] - a[1],
      ),
      byCurrency: currencyExposure,
      byAccount: Array.from(byAccount.entries()).sort((a, b) => b[1] - a[1]),
      topHolding,
      topHoldingShare,
      topFiveShare,
      highestCurrencyShare,
    };
  }, [filteredHoldings]);

  const chartData = useMemo(() => {
    const total = metrics.totals.totalMarketValue || 0;
    const doughnutItems = metrics.byAssetClass.slice(0, 5).map(([label, value], index) => ({
      label,
      value,
      color: CHART_COLORS[index % CHART_COLORS.length],
    }));

    const classTotals = new Map<
      AssetClass,
      { value: number; costKnown: number; pnlKnown: number }
    >();
    filteredHoldings.forEach((holding) => {
      const value = holding.market_value * holding.fx_to_base;
      const costBasisValue =
        holding.cost_basis !== undefined
          ? holding.cost_basis * holding.fx_to_base
          : undefined;
      const pnlValue =
        holding.unrealized_pnl !== undefined
          ? holding.unrealized_pnl * holding.fx_to_base
          : costBasisValue !== undefined
            ? value - costBasisValue
            : undefined;
      const derivedCost =
        pnlValue !== undefined ? Math.max(0, value - pnlValue) : undefined;
      const current = classTotals.get(holding.asset_class) || {
        value: 0,
        costKnown: 0,
        pnlKnown: 0,
      };
      classTotals.set(holding.asset_class, {
        value: current.value + value,
        costKnown:
          current.costKnown + (derivedCost !== undefined ? derivedCost : 0),
        pnlKnown: current.pnlKnown + (pnlValue !== undefined ? pnlValue : 0),
      });
    });
    const returnsByClass = Array.from(classTotals.entries())
      .map(([assetClass, data]) => ({
        label: assetClass,
        returnPct: data.costKnown ? data.pnlKnown / data.costKnown : 0,
        value: data.value,
      }))
      .sort((a, b) => b.value - a.value);
    const maxReturnAbs =
      returnsByClass.length > 0
        ? Math.max(...returnsByClass.map((item) => Math.abs(item.returnPct))) || 1
        : 1;

    const liquidityBuckets = new Map<string, number>();
    filteredHoldings.forEach((holding) => {
      const bucket = ASSET_CLASS_LIQUIDITY[holding.asset_class];
      const value = holding.market_value * holding.fx_to_base;
      liquidityBuckets.set(bucket, (liquidityBuckets.get(bucket) || 0) + value);
    });

    return {
      doughnutItems,
      returnsByClass,
      maxReturnAbs,
      liquidityBuckets: Array.from(liquidityBuckets.entries()).sort(
        (a, b) => b[1] - a[1],
      ),
      total,
    };
  }, [filteredHoldings, metrics]);

  const flags = useMemo(() => {
    const items: { label: string; severity: "low" | "medium" | "high" }[] = [];
    const total = metrics.totals.totalMarketValue || 1;
    const missingFx = filteredHoldings.filter(
      (holding) => holding.flags.includes("Missing FX rate"),
    ).length;
    const missingCost = filteredHoldings.filter(
      (holding) => holding.flags.includes("Missing cost basis"),
    ).length;
    if (missingFx > 0) {
      items.push({
        label: `${missingFx} holdings missing FX rate (assumed 1.0)`,
        severity: "high",
      });
    }
    if (missingCost > 0) {
      items.push({
        label: `${missingCost} holdings missing cost basis`,
        severity: "medium",
      });
    }
    if (metrics.topHoldingShare > 0.25) {
      items.push({
        label: `Top holding is ${Math.round(metrics.topHoldingShare * 100)}% of portfolio`,
        severity: "high",
      });
    }
    if (metrics.topFiveShare > 0.55) {
      items.push({
        label: `Top 5 holdings represent ${Math.round(metrics.topFiveShare * 100)}%`,
        severity: "medium",
      });
    }
    if (metrics.highestCurrencyShare > 0.6) {
      items.push({
        label: `Single currency exceeds ${Math.round(metrics.highestCurrencyShare * 100)}%`,
        severity: "medium",
      });
    }
    if (metrics.totals.totalPnl < 0) {
      items.push({
        label: "Portfolio unrealized P&L is negative",
        severity: "medium",
      });
    }
    if (items.length === 0) {
      items.push({
        label: "No material risk flags detected",
        severity: "low",
      });
    }
    return items;
  }, [filteredHoldings, metrics]);

  useEffect(() => {
    setFxRates((prev) => ({ ...prev, [baseCurrency]: 1 }));
  }, [baseCurrency]);

  useEffect(() => {
    if (holdings.length === 0) return;
    setFxRates((prev) => {
      const next: FxRates = { ...prev };
      const currencies = new Set<string>();
      holdings.forEach((holding) => {
        if (holding.currency) currencies.add(holding.currency);
      });
      currencies.add(baseCurrency);
      currencies.forEach((currency) => {
        if (next[currency] === undefined) {
          const seeded = holdings.find(
            (holding) =>
              holding.currency === currency &&
              !holding.flags.includes("Missing FX rate") &&
              Number.isFinite(holding.fx_to_base) &&
              holding.fx_to_base > 0,
          );
          next[currency] = seeded?.fx_to_base || 1;
        }
      });
      next[baseCurrency] = 1;
      return next;
    });
  }, [holdings, baseCurrency]);

  const handleUpload = async (fileList: FileList) => {
    const files = Array.from(fileList);
    try {
      const contents = await Promise.all(
        files.map(
          (file) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ""));
              reader.onerror = () => reject(reader.error);
              reader.readAsText(file);
            }),
        ),
      );
      const newSources = contents.map((text, index) =>
        buildSource(files[index].name, text),
      );
      setSources((prev) => [...prev, ...newSources]);
      setSelectedSourceId((prev) => prev || newSources[0]?.id || null);
      setStep("mapping");
      setErrors([]);
    } catch {
      setErrors(["Unable to read one or more files. Please try again."]);
    }
  };

  const resetAll = () => {
    setSources([]);
    setSelectedSourceId(null);
    setHoldings([]);
    setFilters(defaultFilters);
    setErrors([]);
    setStep("landing");
    localStorage.removeItem(STORAGE_KEY);
  };

  const buildHoldings = () => {
    const issues: string[] = [];
    if (sources.length === 0) {
      issues.push("Upload at least one CSV file.");
    }
    sources.forEach((source) => {
      requiredFields.forEach((field) => {
        if (!source.mapping[field]) {
          issues.push(
            `In ${source.name}: map the ${field.replace("_", " ")} column.`,
          );
        }
      });
    });
    if (issues.length > 0) {
      setErrors(issues);
      return;
    }

    const built = sources.flatMap((source) =>
      source.rows.map((row, index) => {
        const flags: string[] = [];
        const assetName =
          getValue(source.headers, row, source.mapping, "asset_name") ||
          "Unknown";
        const assetClass = mapAssetClass(
          getValue(source.headers, row, source.mapping, "asset_class"),
        );
        const currency =
          normalizeCurrency(
            getValue(source.headers, row, source.mapping, "currency"),
          ) ||
          baseCurrency ||
          "USD";
        const quantity = parseNumber(
          getValue(source.headers, row, source.mapping, "quantity"),
        );
        const price = parseNumber(
          getValue(source.headers, row, source.mapping, "price"),
        );
        const marketValue =
          parseNumber(
            getValue(source.headers, row, source.mapping, "market_value"),
          ) ||
          (quantity !== undefined && price !== undefined
            ? quantity * price
            : 0);
        const fx = parseNumber(
          getValue(source.headers, row, source.mapping, "fx_to_base"),
        );
        const fxToBase = fx ?? 1;
        if (!fx) {
          flags.push("Missing FX rate");
        }
        const costBasisRaw = parseNumber(
          getValue(source.headers, row, source.mapping, "cost_basis"),
        );
        const costBasis =
          costBasisRaw ??
          (quantity !== undefined && price !== undefined ? quantity * price : undefined);
        if (costBasis === undefined) {
          flags.push("Missing cost basis");
        }
        const pnlRaw = parseNumber(
          getValue(source.headers, row, source.mapping, "unrealized_pnl"),
        );
        const unrealizedPnl =
          pnlRaw ??
          (costBasis !== undefined ? marketValue - costBasis : undefined);

        return {
          id: `${source.id}-row-${index}`,
          asset_name: assetName,
          ticker: getValue(source.headers, row, source.mapping, "ticker"),
          asset_class: assetClass,
          quantity,
          price,
          currency,
          fx_to_base: fxToBase,
          market_value: marketValue,
          cost_basis: costBasis,
          unrealized_pnl: unrealizedPnl,
          account: getValue(source.headers, row, source.mapping, "account"),
          institution: getValue(source.headers, row, source.mapping, "institution"),
          country: getValue(source.headers, row, source.mapping, "country"),
          sector: getValue(source.headers, row, source.mapping, "sector"),
          flags,
        } satisfies Holding;
      }),
    );

    setHoldings(built);
    setFilters(defaultFilters);
    setStep("dashboard");
    setErrors([]);
  };

  const handleExport = () => {
    const csv = buildSummaryCsv(filteredHoldings, baseCurrency, metrics.totals);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `portfolio-summary-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const toggleFilter = (key: keyof Filters, value: string) => {
    setFilters((prev) => {
      const current = new Set(prev[key]);
      if (current.has(value)) {
        current.delete(value);
      } else {
        current.add(value);
      }
      return { ...prev, [key]: Array.from(current) };
    });
  };

  const clearFilters = () => {
    setFilters(defaultFilters);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-slate-500">
              HNI Portfolio Intelligence
            </p>
            <h1 className="text-2xl font-semibold text-slate-900">
              Portfolio Dashboard
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {step === "dashboard" && (
              <>
                <button
                  className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400"
                  onClick={() => setStep("mapping")}
                >
                  Manage CSVs
                </button>
                <button
                  className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400"
                  onClick={handleExport}
                >
                  Export summary CSV
                </button>
                <button
                  className="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
                  onClick={() => window.print()}
                >
                  Print report
                </button>
              </>
            )}
            <button
              className="rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-500 transition hover:text-slate-700"
              onClick={resetAll}
            >
              Reset
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        {step === "landing" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-10 shadow-sm">
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div className="space-y-4">
                <h2 className="text-3xl font-semibold">
                  Upload your portfolio to get instant insights.
                </h2>
                <p className="text-slate-600">
                  We parse your holdings locally in the browser. No backend, no
                  database, and no data leaves your device.
                </p>
              </div>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-8 py-6 text-center transition hover:border-slate-400">
                <span className="text-sm font-semibold text-slate-700">
                  Upload Portfolio CSV
                </span>
                <span className="mt-2 text-xs text-slate-500">
                  Drag & drop or click to browse
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    const files = event.target.files;
                    if (files && files.length > 0) handleUpload(files);
                  }}
                />
              </label>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {[
                {
                  title: "Balance Sheet",
                  description: "Asset value, liquidity, and net worth at a glance.",
                },
                {
                  title: "Performance",
                  description: "Unrealized P&L, cost basis coverage, and top movers.",
                },
                {
                  title: "Risk & Flags",
                  description: "Concentration, currency exposure, and data gaps.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600"
                >
                  <p className="text-base font-semibold text-slate-900">
                    {item.title}
                  </p>
                  <p className="mt-2">{item.description}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {step === "mapping" && (
          <section className="space-y-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-semibold">Map your CSV columns</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Confirm how your CSV columns map to the canonical holdings
                    fields. Missing fields will be inferred where possible.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-sm text-slate-600">Base currency</label>
                  <select
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    value={baseCurrency}
                    onChange={(event) => setBaseCurrency(event.target.value)}
                  >
                    {(allCurrencies.length > 0
                      ? allCurrencies
                      : ["USD", "EUR", "INR", "GBP"]
                    ).map((currency) => (
                      <option key={currency} value={currency}>
                        {currency}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {errors.length > 0 && (
                <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                  <p className="font-semibold">Fix before continuing</p>
                  <ul className="mt-2 list-disc pl-4">
                    {errors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-8 grid gap-6 lg:grid-cols-[260px_1fr]">
                <div className="rounded-2xl border border-slate-200 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                    Statements
                  </p>
                  <div className="mt-3 space-y-2">
                    {sources.map((source) => {
                      const isSelected = source.id === selectedSource?.id;
                      const isMapped = requiredFields.every(
                        (field) => source.mapping[field],
                      );
                      return (
                        <div
                          key={source.id}
                          className={`rounded-xl border p-3 text-sm ${isSelected
                            ? "border-slate-900 bg-slate-50"
                            : "border-slate-200"
                            }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-semibold text-slate-800">
                                {source.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {source.rows.length} rows ·{" "}
                                {isMapped ? "Mapped" : "Needs mapping"}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                className="rounded-full border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:border-slate-400"
                                onClick={() => setSelectedSourceId(source.id)}
                              >
                                View
                              </button>
                              <button
                                className="rounded-full border border-slate-200 px-2 py-1 text-xs text-slate-500 hover:border-rose-300 hover:text-rose-600"
                                onClick={() => {
                                  const removingSelected =
                                    selectedSource?.id === source.id;
                                  setSources((prev) => {
                                    const updated = prev.filter(
                                      (item) => item.id !== source.id,
                                    );
                                    if (updated.length === 0) {
                                      setStep("landing");
                                      setHoldings([]);
                                      setFilters(defaultFilters);
                                    }
                                    return updated;
                                  });
                                  if (removingSelected) {
                                    setSelectedSourceId(null);
                                  }
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-center text-xs text-slate-500 transition hover:border-slate-400">
                    Add another CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      multiple
                      className="hidden"
                      onChange={(event) => {
                        const files = event.target.files;
                        if (files && files.length > 0) handleUpload(files);
                      }}
                    />
                  </label>
                </div>

                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                      Selected statement
                    </p>
                    <p className="mt-2 text-sm font-semibold text-slate-800">
                      {selectedSource?.name || "Select a CSV to map"}
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {CANONICAL_FIELDS.map((field) => (
                      <div
                        key={field.key}
                        className="rounded-2xl border border-slate-200 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-semibold text-slate-800">
                            {field.label}
                            {field.required && (
                              <span className="ml-2 text-xs text-rose-500">
                                Required
                              </span>
                            )}
                          </p>
                          {field.help && (
                            <span className="text-xs text-slate-400">
                              {field.help}
                            </span>
                          )}
                        </div>
                        <select
                          className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                          value={selectedSource?.mapping[field.key] || ""}
                          onChange={(event) => {
                            if (!selectedSource) return;
                            const value = event.target.value || undefined;
                            setSources((prev) =>
                              prev.map((source) =>
                                source.id === selectedSource.id
                                  ? {
                                    ...source,
                                    mapping: {
                                      ...source.mapping,
                                      [field.key]: value,
                                    },
                                  }
                                  : source,
                              ),
                            );
                          }}
                          disabled={!selectedSource}
                        >
                          <option value="">Unmapped</option>
                          {(selectedSource?.headers || []).map((header) => (
                            <option key={`${field.key}-${header}`} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm text-slate-500">
                      {selectedSource ? selectedSource.rows.length : 0} rows
                      detected
                    </div>
                    <button
                      className="rounded-full bg-slate-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
                      onClick={buildHoldings}
                    >
                      Build combined dashboard
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
              <h3 className="text-lg font-semibold">Preview</h3>
              <p className="text-sm text-slate-500">
                First five rows of your raw data.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-400">
                    <tr>
                      {(selectedSource?.headers || []).map((header) => (
                        <th key={header} className="px-3 py-2 font-medium">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedSource?.rows || []).slice(0, 5).map((row, index) => (
                      <tr key={`row-${index}`} className="border-b border-slate-100">
                        {row.map((cell, cellIndex) => (
                          <td key={`${index}-${cellIndex}`} className="px-3 py-2">
                            {cell || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {step === "dashboard" && (
          <section className="space-y-10">
            <div className="grid gap-4 md:grid-cols-4">
              {[
                {
                  label: "Net worth",
                  value: formatCompact(metrics.totals.totalMarketValue, baseCurrency),
                },
                {
                  label: "Cash",
                  value: formatCompact(metrics.totals.cash, baseCurrency),
                },
                {
                  label: "Invested",
                  value: formatCompact(
                    metrics.totals.totalMarketValue - metrics.totals.cash,
                    baseCurrency,
                  ),
                },
                {
                  label: "Unrealized P&L",
                  value: formatCompact(metrics.totals.totalPnl, baseCurrency),
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                    {card.label}
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-slate-900">
                    {card.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="no-print rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold">Filters</h2>
                  <p className="text-sm text-slate-500">
                    Narrow the dashboard to a segment of your portfolio.
                  </p>
                </div>
                <button
                  className="text-sm font-semibold text-slate-600 hover:text-slate-800"
                  onClick={clearFilters}
                >
                  Clear all
                </button>
              </div>
              <div className="mt-6 grid gap-4 md:grid-cols-5">
                {(Object.keys(filterOptions) as (keyof Filters)[]).map((key) => (
                  <div key={key} className="rounded-2xl border border-slate-200 p-4">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                      {key.replace("_", " ")}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {filterOptions[key].map((option) => {
                        const selected = filters[key].includes(option);
                        return (
                          <button
                            key={`${key}-${option}`}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${selected
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 text-slate-600 hover:border-slate-400"
                              }`}
                            onClick={() => toggleFilter(key, option)}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="no-print rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold">FX rates</h2>
                  <p className="text-sm text-slate-500">
                    Convert holdings using the current rates to {baseCurrency}.
                  </p>
                </div>
              </div>
              <div className="mt-6 grid gap-4 md:grid-cols-4">
                {fxCurrencies.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Upload CSVs to configure FX rates.
                  </p>
                ) : (
                  fxCurrencies.map((currency) => {
                    const isBase = currency === baseCurrency;
                    const value = isBase
                      ? "1"
                      : fxRates[currency]?.toString() || "";
                    return (
                      <div
                        key={currency}
                        className="rounded-2xl border border-slate-200 p-4"
                      >
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                          {currency}
                        </p>
                        <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                          <span>1 {currency} =</span>
                          <input
                            type="number"
                            min="0"
                            step="0.0001"
                            className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-sm text-slate-700"
                            value={value}
                            disabled={isBase}
                            onChange={(event) => {
                              const raw = event.target.value;
                              setFxRates((prev) => {
                                if (!raw) {
                                  const { [currency]: _removed, ...rest } = prev;
                                  return rest;
                                }
                                const parsed = parseNumber(raw);
                                if (!parsed || parsed <= 0) return prev;
                                return { ...prev, [currency]: parsed };
                              });
                            }}
                          />
                          <span>{baseCurrency}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                  <h2 className="text-xl font-semibold">Allocation snapshot</h2>
                  <p className="text-sm text-slate-500">
                    Current asset class distribution.
                  </p>
                  <div className="mt-6">
                    <DoughnutChart items={chartData.doughnutItems} />
                  </div>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                  <h2 className="text-xl font-semibold">Liquidity buckets</h2>
                  <p className="text-sm text-slate-500">
                    Estimated liquidity by asset class.
                  </p>
                  <div className="mt-6 space-y-3 text-sm">
                    {chartData.liquidityBuckets.map(([label, value]) => {
                      const width = metrics.totals.totalMarketValue
                        ? (value / metrics.totals.totalMarketValue) * 100
                        : 0;
                      return (
                        <div key={label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>{label}</span>
                            <span>{formatCompact(value, baseCurrency)}</span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100">
                            <div
                              className="h-2 rounded-full bg-slate-900"
                              style={{ width: `${width}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Returns by asset class</h2>
                <p className="text-sm text-slate-500">
                  Unrealized performance vs cost basis.
                </p>
                <div className="mt-6 space-y-3 text-sm">
                  {chartData.returnsByClass.map((item) => {
                    const width = Math.min(100, Math.abs(item.returnPct) * 100);
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>{item.label}</span>
                          <span
                            className={
                              item.returnPct >= 0
                                ? "text-emerald-600"
                                : "text-rose-600"
                            }
                          >
                            {formatNumber(item.returnPct * 100, 1)}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100">
                          <div
                            className={`h-2 rounded-full ${item.returnPct >= 0
                              ? "bg-emerald-500"
                              : "bg-rose-500"
                              }`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Balance Sheet</h2>
                <p className="text-sm text-slate-500">
                  Portfolio assets and liquidity profile.
                </p>
                <div className="mt-6 space-y-4 text-sm">
                  {[
                    {
                      label: "Total assets",
                      value: metrics.totals.totalMarketValue,
                    },
                    {
                      label: "Cash & equivalents",
                      value: metrics.totals.cash,
                    },
                    {
                      label: "Invested assets",
                      value:
                        metrics.totals.totalMarketValue - metrics.totals.cash,
                    },
                    { label: "Liabilities", value: 0 },
                    { label: "Net worth", value: metrics.totals.totalMarketValue },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between">
                      <span className="text-slate-600">{item.label}</span>
                      <span className="font-semibold text-slate-900">
                        {formatCompact(item.value, baseCurrency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Allocation</h2>
                <p className="text-sm text-slate-500">
                  Asset class distribution (base currency).
                </p>
                <div className="mt-6 space-y-4">
                  {metrics.byAssetClass.map(([assetClass, value]) => {
                    const share = metrics.totals.totalMarketValue
                      ? value / metrics.totals.totalMarketValue
                      : 0;
                    return (
                      <div key={assetClass}>
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-700">
                            {assetClass}
                          </span>
                          <span className="text-slate-500">
                            {formatCompact(value, baseCurrency)} ·{" "}
                            {Math.round(share * 100)}%
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full rounded-full bg-slate-100">
                          <div
                            className="h-2 rounded-full bg-slate-900"
                            style={{ width: `${Math.round(share * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Performance</h2>
                <p className="text-sm text-slate-500">
                  Cost basis coverage and unrealized P&L.
                </p>
                <div className="mt-6 space-y-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Total cost basis</span>
                    <span className="font-semibold text-slate-900">
                      {formatCompact(metrics.totals.totalCost, baseCurrency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Market value</span>
                    <span className="font-semibold text-slate-900">
                      {formatCompact(metrics.totals.totalMarketValue, baseCurrency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Unrealized P&L</span>
                    <span
                      className={`font-semibold ${metrics.totals.totalPnl >= 0
                        ? "text-emerald-600"
                        : "text-rose-600"
                        }`}
                    >
                      {formatCompact(metrics.totals.totalPnl, baseCurrency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">P&L percent</span>
                    <span className="font-semibold text-slate-900">
                      {metrics.totals.totalCost
                        ? `${formatNumber(
                          (metrics.totals.totalPnl /
                            (metrics.totals.totalCost || 1)) *
                          100,
                          2,
                        )}%`
                        : "—"}
                    </span>
                  </div>
                </div>
                <div className="mt-6">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                    Top holding
                  </p>
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    {metrics.topHolding?.asset_name || "—"}
                  </p>
                  <p className="text-sm text-slate-500">
                    {metrics.topHolding
                      ? `${Math.round(metrics.topHoldingShare * 100)}% of portfolio`
                      : "No holdings"}
                  </p>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Risk</h2>
                <p className="text-sm text-slate-500">
                  Concentration and currency exposure.
                </p>
                <div className="mt-6 space-y-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Top holding share</span>
                    <span className="font-semibold text-slate-900">
                      {Math.round(metrics.topHoldingShare * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Top 5 share</span>
                    <span className="font-semibold text-slate-900">
                      {Math.round(metrics.topFiveShare * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Highest currency share</span>
                    <span className="font-semibold text-slate-900">
                      {Math.round(metrics.highestCurrencyShare * 100)}%
                    </span>
                  </div>
                </div>
                <div className="mt-6">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                    Currency exposure
                  </p>
                  <div className="mt-3 space-y-2 text-sm">
                    {metrics.byCurrency.slice(0, 4).map(([currency, value]) => (
                      <div key={currency} className="flex items-center justify-between">
                        <span className="text-slate-600">{currency}</span>
                        <span className="font-medium text-slate-800">
                          {formatCompact(value, baseCurrency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Actionable flags</h2>
                <p className="text-sm text-slate-500">
                  Data quality and concentration alerts to review.
                </p>
                <div className="mt-6 space-y-3 text-sm">
                  {flags.map((flag) => (
                    <div
                      key={flag.label}
                      className={`rounded-2xl border px-4 py-3 ${flag.severity === "high"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : flag.severity === "medium"
                          ? "border-amber-200 bg-amber-50 text-amber-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                    >
                      {flag.label}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
                <h2 className="text-xl font-semibold">Holdings snapshot</h2>
                <p className="text-sm text-slate-500">
                  Filtered holdings with key metrics.
                </p>
                <div className="mt-4 overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-400">
                      <tr>
                        <th className="px-3 py-2 font-medium">Asset</th>
                        <th className="px-3 py-2 font-medium">Class</th>
                        <th className="px-3 py-2 font-medium">Value</th>
                        <th className="px-3 py-2 font-medium">P&L</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredHoldings.slice(0, 8).map((holding) => (
                        <tr
                          key={holding.id}
                          className="border-b border-slate-100"
                        >
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-800">
                              {holding.asset_name}
                            </p>
                            <p className="text-xs text-slate-400">
                              {holding.ticker || holding.currency}
                            </p>
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {holding.asset_class}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {formatCompact(
                              holding.market_value * holding.fx_to_base,
                              baseCurrency,
                            )}
                          </td>
                          <td
                            className={`px-3 py-2 font-medium ${(holding.unrealized_pnl || 0) >= 0
                              ? "text-emerald-600"
                              : "text-rose-600"
                              }`}
                          >
                            {holding.unrealized_pnl !== undefined
                              ? formatCompact(
                                holding.unrealized_pnl * holding.fx_to_base,
                                baseCurrency,
                              )
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-4 text-xs text-slate-400">
                  Showing {Math.min(filteredHoldings.length, 8)} of{" "}
                  {filteredHoldings.length} holdings.
                </p>
              </div>
            </div>

            <div className="print-only rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
              <h2 className="text-xl font-semibold">Executive summary</h2>
              <p className="text-sm text-slate-500">
                Prepared for quick offline review.
              </p>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                {metrics.byAssetClass.slice(0, 3).map(([assetClass, value]) => (
                  <div
                    key={assetClass}
                    className="rounded-2xl border border-slate-200 p-4"
                  >
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                      {assetClass}
                    </p>
                    <p className="mt-2 text-lg font-semibold text-slate-800">
                      {formatCompact(value, baseCurrency)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
