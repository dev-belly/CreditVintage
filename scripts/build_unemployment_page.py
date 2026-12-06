"""Build the bilingual reading pages from refitted SBA unemployment evidence."""

from __future__ import annotations

import json
import shutil
from datetime import date
from html import escape
from pathlib import Path
from string import Template
from tempfile import TemporaryDirectory
from typing import Any

from creditvintage.sba_credit import METRICS
from creditvintage.sba_source import WINDOWS
from creditvintage.sba_unemployment import (
    METHODS,
    load_releases,
    verify_unemployment_benchmark,
    write_unemployment_benchmark,
)

TEMPLATE = Path(__file__).with_name("templates") / "sba_unemployment.html"
EXAMPLE_DATE = date(2013, 10, 22)

COPY = {
    "en": {
        "title": "Does published unemployment improve the SBA credit model?",
        "back": "All CreditVintage reports",
        "language": "简体中文",
        "lead": "Both models predict recorded charge-off within 24 months of first disbursement. "
        "The extension adds the latest national unemployment rate published before funding.",
        "comparison": "Held-out model results",
        "cohort_label": "Funding cohort",
        "pooled": "2016–2017 combined",
        "loans": "loans",
        "events": "recorded charge-offs",
        "model": "Model",
        "average_precision": "Average precision",
        "metric_guide": "Higher AUC and average precision are better. Lower Brier is better.",
        "pooled_heading": "2016–2017 combined results",
        "interval": "Logistic AUC change and paired 95% interval",
        "includes_zero": "The interval includes zero, so the AUC change remains uncertain.",
        "excludes_zero": "The interval excludes zero.",
        "calibration": "Logistic Brier was {base} for the baseline "
        "and {augmented} for the extension.",
        "budget": "At the combined review budget of {slots} loans, the baseline captures "
        "{base} of {total} charge-offs and the model with unemployment captures {augmented}.",
        "open_score_tool": "Compare the combined review lists in your browser",
        "audit": "Which release was available at funding?",
        "rule": "Select a historical date. Only releases strictly earlier than the funding day "
        "qualify. On a publication day the lookup uses the preceding release.",
        "date_label": "First disbursement date",
        "month": "Observation month",
        "published": "Publication date",
        "rate": "Published rate",
        "source": "Open the original BLS release",
        "invalid": "Choose a date from 2006 through 2017 to look up a release.",
        "offline": "The page shows the combined cohort and a sample date with scripts disabled. "
        "The downloadable evidence retains each year and the full publication calendar.",
        "coverage": "The evidence traces {matched} loans to {releases} archived releases. "
        "For {same_day} loans funded on release days, the join uses the preceding release.",
        "scope": "The publication cutoff applies to the BLS input. SBA approval fields and "
        "charge-offs come from the final retrospective snapshot.",
        "evidence": "Evidence",
        "download": "Download evidence ZIP",
        "predictions": "Download scores CSV",
        "summary": "Results and protocol JSON",
        "methods": "Method and offline verification",
    },
    "zh-CN": {
        "title": "加入已公布的失业率，SBA 信贷模型表现如何？",
        "back": "CreditVintage 全部报告",
        "language": "English",
        "lead": "两组模型均预测首次放款后 24 个月内记录的核销事件。"
        "扩展模型加入放款前最近一次公布的美国全国失业率。",
        "comparison": "独立测试集表现",
        "cohort_label": "放款年份",
        "pooled": "2016–2017 年合计",
        "loans": "笔贷款",
        "events": "笔记录核销",
        "model": "模型",
        "average_precision": "平均精确率",
        "metric_guide": "AUC 和平均精确率越高越好，Brier 分数越低越好。",
        "pooled_heading": "2016–2017 年合并结果",
        "interval": "Logistic AUC 变化及配对 95% 区间",
        "includes_zero": "该区间包含 0，AUC 变化的方向仍不确定。",
        "excludes_zero": "该区间不包含 0。",
        "calibration": "Logistic 的 Brier 分数从基线的 {base} 变为加入失业率后的 {augmented}。",
        "budget": "在合计 {slots} 个复核名额下，两个 Logistic 模型分别捕获 "
        "{base} 和 {augmented} 笔核销，测试集共 {total} 笔核销。",
        "open_score_tool": "在浏览器对比合并测试组的复核名单",
        "audit": "放款当天可以使用哪期公告？",
        "rule": "选择历史日期，页面仅匹配在放款日之前发布的公告。"
        "若放款日恰逢公告发布，则使用上一期。",
        "date_label": "首次放款日期",
        "month": "统计月份",
        "published": "公告发布日期",
        "rate": "公告失业率",
        "source": "打开美国劳工统计局原始公告",
        "invalid": "请选择 2006 至 2017 年的日期以查询公告。",
        "offline": "关闭脚本时可查看合并测试集及示例日期。"
        "下载证据包可查阅各年的结果和完整公告日历。",
        "coverage": "证据包将 {matched} 笔贷款关联到 {releases} 份存档公告。"
        "其中 {same_day} 笔贷款与公告同日放款，匹配的是此前一期。",
        "scope": "发布日期规则用于美国劳工统计局的数据。SBA 审批字段和核销结果取自最终回顾性快照。",
        "evidence": "研究证据",
        "download": "下载证据 ZIP",
        "predictions": "下载评分 CSV",
        "summary": "结果与研究口径 JSON",
        "methods": "研究方法与离线验证",
    },
}

MODEL_LABELS = {
    "en": (
        "Logistic baseline",
        "Logistic + unemployment",
        "Isotonic baseline",
        "Isotonic + unemployment",
    ),
    "zh-CN": ("Logistic 基线", "Logistic + 失业率", "保序校准基线", "保序校准 + 失业率"),
}


def build_unemployment_page(destination: Path) -> dict[str, Any]:
    template = Template(TEMPLATE.read_text(encoding="utf-8"))
    score_tool_exists = (destination.parent / "score-compare" / "index.html").is_file()
    with TemporaryDirectory() as temporary:
        evidence = Path(temporary) / "evidence"
        summary = write_unemployment_benchmark(evidence)
        checked: dict[str, Any] = verify_unemployment_benchmark(evidence)
        releases = load_releases((evidence / "releases.csv").read_bytes())
        example = next(
            release for release in reversed(releases) if release.released_on < EXAMPLE_DATE
        )

        cohorts = {
            "all": {**summary["cohorts"]["test"], "metrics": summary["test_metrics"]},
            **summary["test_by_year"],
        }
        cohort_data = {
            key: {
                "records": cohort["records"],
                "events": cohort["events"],
                "metrics": {
                    method: {
                        metric: "—" if value is None else f"{value:.6f}"
                        for metric, value in scores.items()
                    }
                    for method, scores in cohort["metrics"].items()
                },
            }
            for key, cohort in cohorts.items()
        }
        payload = json.dumps(
            {
                "cohorts": cohort_data,
                "releases": [
                    {
                        "month_end": entry.month_end.isoformat(),
                        "released_on": entry.released_on.isoformat(),
                        "rate": entry.unemployment_rate_pct,
                        "source": entry.source_url,
                    }
                    for entry in releases
                ],
            },
            separators=(",", ":"),
        ).replace("<", "\\u003c")

        destination.mkdir()
        for name in ("evidence.zip", "summary.json", "predictions.csv"):
            shutil.copyfile(evidence / name, destination / name)
        pooled = cohort_data["all"]
        budget = summary["test_review_budget"]
        same_day = sum(
            cohort["release_day_loans_using_older_data"] for cohort in summary["cohorts"].values()
        )
        auc_min, auc_max = summary["test_paired_bootstrap"]["metrics"]["roc_auc"]["interval_95"]
        tests = summary["test_metrics"]
        auc_delta = tests["logistic_bls"]["roc_auc"] - tests["logistic_base"]["roc_auc"]
        for language, copy in COPY.items():
            is_english = language == "en"
            directory = destination if is_english else destination / "zh"
            directory.mkdir(exist_ok=True)
            prefix = "" if is_english else "../"
            rows = []
            for method, label in zip(METHODS, MODEL_LABELS[language], strict=True):
                cells = "".join(
                    f'<td data-metric="{metric}">{pooled["metrics"][method][metric]}</td>'
                    for metric in METRICS
                )
                rows.append(
                    f'<tr data-model="{method}"><th scope="row">{escape(label)}</th>{cells}</tr>'
                )
            labels = {key: escape(value) for key, value in copy.items()}
            labels["coverage"] = labels["coverage"].format(
                matched=f"{checked['matched_records']:,}",
                releases=checked["archived_releases"],
                same_day=f"{same_day:,}",
            )
            labels["budget"] = labels["budget"].format(
                slots=f"{budget['slots']:,}",
                base=budget["captured"]["logistic_base"],
                augmented=budget["captured"]["logistic_bls"],
                total=pooled["events"],
            )
            labels["calibration"] = labels["calibration"].format(
                base=pooled["metrics"]["logistic_base"]["brier"],
                augmented=pooled["metrics"]["logistic_bls"]["brier"],
            )
            score_tool_link = ""
            if score_tool_exists:
                fragment = "" if is_english else "#zh"
                href = (
                    f"{prefix}../score-compare/?example=sba-unemployment"
                    f"&slots={budget['slots']}{fragment}"
                )
                score_tool_link = (
                    f'<p><a id="open-score-tool" href="{escape(href)}">'
                    f"{labels['open_score_tool']}</a></p>"
                )
            values = template.substitute(
                labels,
                lang=language,
                other_language="zh-CN" if is_english else "en",
                other_path="zh/index.html" if is_english else "../index.html",
                evidence_path=prefix + "evidence.zip",
                predictions_path=prefix + "predictions.csv",
                summary_path=prefix + "summary.json",
                score_tool_link=score_tool_link,
                home_path="../index.html" if is_english else "../../index.html",
                records=f"{pooled['records']:,}",
                chargeoffs=pooled["events"],
                years="".join(
                    f'<option value="{year}">{year}</option>' for year in summary["test_by_year"]
                ),
                rows="\n".join(rows),
                auc_interval=f"{auc_delta:+.6f} ({auc_min:+.6f}, {auc_max:+.6f})",
                interval_result=labels[
                    "includes_zero" if auc_min <= 0 <= auc_max else "excludes_zero"
                ],
                min_date=WINDOWS["train"][0],
                max_date=WINDOWS["test"][1],
                example_date=EXAMPLE_DATE,
                example_month=example.month_end.isoformat()[:7],
                example_release=example.released_on,
                example_rate=escape(example.unemployment_rate_pct),
                example_source=escape(example.source_url),
                payload=payload,
            )
            (directory / "index.html").write_text(values, encoding="utf-8")
    return checked
