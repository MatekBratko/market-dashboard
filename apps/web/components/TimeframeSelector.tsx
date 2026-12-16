"use client";

const TFS = ["1m", "5m", "15m", "1h", "4h", "1d", "1w"];

export function TimeframeSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex gap-1">
      {TFS.map((tf) => (
        <button
          key={tf}
          onClick={() => onChange(tf)}
          className={`px-2 py-1 text-xs rounded ${
            tf === value
              ? "bg-blue-600 text-white"
              : "bg-slate-800 text-slate-300 hover:bg-slate-700"
          }`}
        >
          {tf}
        </button>
      ))}
    </div>
  );
}
