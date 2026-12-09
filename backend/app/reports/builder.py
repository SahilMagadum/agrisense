"""Experiment report builders (CSV, JSON, and self-contained HTML with inline SVG)."""

from __future__ import annotations

import csv
import html
import io
import json
from typing import Iterable

from app.schemas import ExperimentAggregateRow, ExperimentDetailResponse


def build_csv_report(detail: ExperimentDetailResponse) -> str:
    """Serialize per-run experiment results into CSV text."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "experiment_id",
            "seed",
            "mechanism",
            "missing_pct",
            "effective_missing_pct",
            "algorithm",
            "repeat",
            "accuracy",
            "precision_macro",
            "recall_macro",
            "f1_macro",
            "imputation_rmse",
            "fit_ms",
            "infer_ms",
            "mean_entropy",
            "mean_margin",
            "coverage",
            "selective_accuracy",
            "abstain_rate",
        ]
    )
    for r in detail.results:
        writer.writerow(
            [
                detail.experiment_id,
                detail.seed,
                detail.config.mechanism.value,
                r.missing_pct,
                f"{r.effective_missing_pct:.2f}",
                r.algorithm.value,
                r.repeat,
                f"{r.accuracy:.6f}",
                f"{r.precision_macro:.6f}",
                f"{r.recall_macro:.6f}",
                f"{r.f1_macro:.6f}",
                "" if r.imputation_rmse is None else f"{r.imputation_rmse:.6f}",
                f"{r.fit_ms:.3f}",
                f"{r.infer_ms:.3f}",
                f"{r.mean_entropy:.6f}",
                f"{r.mean_margin:.6f}",
                f"{r.coverage:.6f}",
                "" if r.selective_accuracy is None else f"{r.selective_accuracy:.6f}",
                f"{r.abstain_rate:.6f}",
            ]
        )
    return buf.getvalue()


def build_json_report(detail: ExperimentDetailResponse, dataset_sha256: str = "") -> str:
    """Serialize full experiment detail + provenance metadata into JSON."""
    payload = detail.model_dump(mode="json")
    payload["provenance"] = {
        "dataset_sha256": dataset_sha256,
        "limitations": [
            "Crop Recommendation models suitability patterns across 22 crops, not yield.",
            "Simulated MCAR and whole-feature dropout assume controlled missingness.",
            "Image and tabular crop recommendation are independent streams (no fusion).",
        ],
    }
    return json.dumps(payload, indent=2)


def _render_accuracy_svg(summary: Iterable[ExperimentAggregateRow]) -> str:
    rows = list(summary)
    if not rows:
        return "<p>No summary rows available.</p>"

    width, height = 720, 260
    pad_l, pad_r, pad_t, pad_b = 55, 20, 24, 38
    plot_w = width - pad_l - pad_r
    plot_h = height - pad_t - pad_b

    colors = {
        "mean": "#38bdf8",
        "median": "#f59e0b",
        "knn": "#10b981",
        "available_only": "#a78bfa",
    }
    by_algo: dict[str, list[ExperimentAggregateRow]] = {}
    for row in rows:
        by_algo.setdefault(row.algorithm.value, []).append(row)

    grid_lines = []
    for pct in [0, 25, 50, 75, 100]:
        y = pad_t + plot_h * (1.0 - pct / 100.0)
        grid_lines.append(
            f'<line x1="{pad_l}" y1="{y:.1f}" x2="{width - pad_r}" y2="{y:.1f}" '
            'stroke="#334155" stroke-dasharray="3,3" />'
            f'<text x="{pad_l - 8}" y="{y + 4:.1f}" fill="#94a3b8" '
            f'font-size="11" text-anchor="end">{pct}%</text>'
        )

    for x_pct in [0, 10, 20, 40, 60, 80]:
        x = pad_l + (x_pct / 80.0) * plot_w
        grid_lines.append(
            f'<text x="{x:.1f}" y="{height - 12}" fill="#94a3b8" '
            f'font-size="11" text-anchor="middle">{x_pct}%</text>'
        )

    polylines = []
    legend = []
    for idx, (algo, grp) in enumerate(sorted(by_algo.items())):
        grp_sorted = sorted(grp, key=lambda r: r.missing_pct)
        pts = []
        color = colors.get(algo, "#cbd5e1")
        for r in grp_sorted:
            x = pad_l + (r.missing_pct / 80.0) * plot_w
            y = pad_t + (1.0 - r.accuracy_mean) * plot_h
            pts.append(f"{x:.1f},{y:.1f}")
        polylines.append(
            f'<polyline fill="none" stroke="{color}" stroke-width="2.5" points="{" ".join(pts)}" />'
        )
        lx = pad_l + idx * 140
        legend.append(
            f'<rect x="{lx}" y="4" width="12" height="12" fill="{color}" rx="2" />'
            f'<text x="{lx + 18}" y="14" fill="#e2e8f0" font-size="12">{html.escape(algo)}</text>'
        )

    return (
        f'<svg viewBox="0 0 {width} {height}" width="100%" height="{height}" '
        f'style="background:#0f172a;border-radius:10px;border:1px solid #1e293b">'
        f'{"".join(legend)}{"".join(grid_lines)}{"".join(polylines)}</svg>'
    )


def build_html_report(
    detail: ExperimentDetailResponse,
    *,
    dataset_sha256: str = "",
    model_version: str = "tabular-v1.0.0",
) -> str:
    """Build a self-contained HTML benchmark report with tables, SVG chart, and limitations."""
    rows_html = []
    for r in detail.summary:
        rmse_str = (
            "N/A"
            if r.imputation_rmse_mean is None
            else f"{r.imputation_rmse_mean:.4f} ± {(r.imputation_rmse_std or 0.0):.4f}"
        )
        sel_str = (
            "N/A"
            if r.selective_accuracy_mean is None
            else f"{r.selective_accuracy_mean:.3f} ± {(r.selective_accuracy_std or 0.0):.3f}"
        )
        rows_html.append(
            "<tr>"
            f"<td>{r.missing_pct}%</td>"
            f"<td>{r.effective_missing_pct_mean:.2f}%</td>"
            f"<td><code>{html.escape(r.algorithm.value)}</code></td>"
            f"<td>{r.accuracy_mean:.3f} ± {r.accuracy_std:.3f}</td>"
            f"<td>{r.f1_macro_mean:.3f} ± {r.f1_macro_std:.3f}</td>"
            f"<td>{rmse_str}</td>"
            f"<td>{r.coverage_mean:.3f}</td>"
            f"<td>{sel_str}</td>"
            f"<td>{r.fit_ms_mean:.1f} ms</td>"
            f"<td>{r.infer_ms_mean:.1f} ms</td>"
            "</tr>"
        )

    svg = _render_accuracy_svg(detail.summary)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>AgriSense Benchmark Report — {html.escape(detail.experiment_id)}</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; background:#0b1220;
         color:#e2e8f0; margin:24px; line-height:1.5; }}
  .card {{ background:#111827; border:1px solid #1f2937; border-radius:12px;
           padding:18px; margin-bottom:18px; }}
  table {{ width:100%; border-collapse:collapse; font-size:13px; }}
  th, td {{ border-bottom:1px solid #1f2937; padding:8px 10px; text-align:left; }}
  th {{ color:#10b981; font-weight:600; }}
  code {{ color:#34d399; }}
</style>
</head>
<body>
  <h1>AgriSense Missing-Data Benchmark Report</h1>
  <div class="card">
    <p><strong>Experiment ID:</strong> <code>{html.escape(detail.experiment_id)}</code> |
       <strong>Status:</strong> {html.escape(detail.status.value)} |
       <strong>Mechanism:</strong> {html.escape(detail.config.mechanism.value)} |
       <strong>Seed:</strong> {detail.seed} |
       <strong>Repeats:</strong> {detail.config.n_repeats}</p>
    <p><strong>Config Hash:</strong> <code>{html.escape(detail.config_hash)}</code> |
       <strong>Model Version:</strong> <code>{html.escape(model_version)}</code> |
       <strong>Dataset SHA-256:</strong>
       <code>{html.escape(dataset_sha256 or 'unavailable')}</code></p>
  </div>
  <div class="card">
    <h2>Accuracy vs Nominal Missingness</h2>
    {svg}
  </div>
  <div class="card">
    <h2>Aggregated Results (Mean ± Std)</h2>
    <table>
      <thead>
        <tr>
          <th>Nominal %</th><th>Effective %</th><th>Algorithm</th>
          <th>Accuracy</th><th>Macro F1</th><th>Imputation RMSE (z)</th>
          <th>Coverage</th><th>Selective Acc</th><th>Fit ms</th><th>Infer ms</th>
        </tr>
      </thead>
      <tbody>{"".join(rows_html)}</tbody>
    </table>
  </div>
  <div class="card">
    <h2>Scientific Limitations</h2>
    <ul>
      <li>Crop Recommendation models suitability across 22 crops, not agricultural yield.</li>
      <li>Missingness is simulated via MCAR or column dropout on held-out splits.</li>
      <li>Confidence and selective accuracy are indicators, not a promise of real-world correctness.</li>
      <li>Image and tabular crop recommendation are strictly independent streams.</li>
    </ul>
  </div>
</body>
</html>"""
