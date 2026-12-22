"use client";

import { useState } from "react";
import type { CoursePricingTier } from "@/lib/courses";

const PRESETS = [
  "1:1 (45 Minutes)",
  "1:1 (30 Minutes)",
  "1:2-3 (45 Minutes)",
  "1:2-3 (30 Minutes)",
  "1:5-8 (45 Minutes)",
  "1:1 (1 Hour)",
  "1:2 (1 Hour)",
  "1:1 (90 Minutes)",
];

export function CoursePricingEditor({ defaultTiers = [] }: { defaultTiers?: CoursePricingTier[] }) {
  const [tiers, setTiers] = useState<CoursePricingTier[]>(defaultTiers);

  const addTier = (presetLabel = "") => {
    setTiers((prev) => [...prev, { label: presetLabel, priceAed: "", priceUsd: "", priceInr: "" }]);
  };

  const updateTier = (idx: number, field: keyof CoursePricingTier, value: string) => {
    setTiers((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const removeTier = (idx: number) => {
    setTiers((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="manager-form-wide pricing-editor-box">
      <input type="hidden" name="pricingTiersJson" value={JSON.stringify(tiers)} />
      <div className="pricing-editor-head">
        <div>
          <strong>Course Pricing Tiers (1:1, Group, AED / USD / INR)</strong>
          <small>Optional multi-currency &amp; session-ratio fee table shown on the course page.</small>
        </div>
        <button type="button" className="button button-outline button-xs" onClick={() => addTier("")}>
          + Add tier
        </button>
      </div>

      <div className="pricing-preset-row">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            className="media-chip"
            onClick={() => addTier(preset)}
          >
            + {preset}
          </button>
        ))}
      </div>

      {tiers.length > 0 && (
        <div className="pricing-tier-list">
          {tiers.map((tier, idx) => (
            <div className="pricing-tier-row" key={idx}>
              <input
                type="text"
                maxLength={80}
                value={tier.label}
                onChange={(e) => updateTier(idx, "label", e.target.value)}
                placeholder="Ratio & Duration (e.g. 1:1 (45 Minutes))"
                aria-label="Tier label"
              />
              <input
                type="text"
                maxLength={24}
                value={tier.priceAed ?? ""}
                onChange={(e) => updateTier(idx, "priceAed", e.target.value)}
                placeholder="AED (e.g. 210.86)"
                aria-label="AED price"
              />
              <input
                type="text"
                maxLength={24}
                value={tier.priceUsd ?? ""}
                onChange={(e) => updateTier(idx, "priceUsd", e.target.value)}
                placeholder="USD (e.g. 57.40)"
                aria-label="USD price"
              />
              <input
                type="text"
                maxLength={24}
                value={tier.priceInr ?? ""}
                onChange={(e) => updateTier(idx, "priceInr", e.target.value)}
                placeholder="INR (optional)"
                aria-label="INR price"
              />
              <button
                type="button"
                className="button button-outline button-xs"
                onClick={() => removeTier(idx)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
