"""Check real Chrome layouts and capture fully painted report sections."""

from __future__ import annotations

import csv
import json
import re
import tempfile
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from typing import Any
from zipfile import ZipFile

from playwright.sync_api import Browser, Page, expect, sync_playwright

from creditvintage.review_bundle import (
    compare_review_bundles,
    verify_comparison_receipt,
    verify_review_bundle,
)
from creditvintage.reviews import initialize_reviews, record_review
from creditvintage.workbench import create_workbench_server


class PreviewHandler(SimpleHTTPRequestHandler):
    def log_message(self, message: str, *args: Any) -> None:
        pass


def check_landing(browser: Browser, base_url: str) -> None:
    page = browser.new_page(viewport={"width": 320, "height": 900})
    try:
        for label, locale in (
            ("Try the 1,000-loan comparison", "en"),
            ("中文交互速览", "zh-CN"),
        ):
            page.goto(base_url)
            if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
                raise ValueError("The report index overflows a 320 px viewport")
            page.get_by_role("link", name=label, exact=True).click()
            expect(page.locator("html")).to_have_attribute("lang", locale)
            expect(page).to_have_url(re.compile(r"#capacity=10$"))
            expect(page.locator('article[data-method="logistic"] .captured')).to_have_text("26")
            expect(page.locator('article[data-method="isotonic"] .captured')).to_have_text("24")
            expect(page.get_by_role("link", name="GitHub", exact=True)).to_have_attribute(
                "href", "https://github.com/dev-belly/CreditVintage"
            )
    finally:
        page.close()


def check_brief(
    browser: Browser, root: Path, destination: Path, locale: str, base_url: str
) -> dict[str, object]:
    """Compare the rendered cards to independently ranked held-out predictions."""
    report_url = base_url + "/sba-brief/" + ("en/" if locale == "en" else "")
    copied_text = "Link copied" if locale == "en" else "链接已复制"
    fallback_text = "address-bar" if locale == "en" else "请复制地址栏"
    with (root / "_site" / "sba-credit" / "predictions.csv").open(
        encoding="utf-8", newline=""
    ) as handle:
        predictions = list(csv.DictReader(handle))
    events = sum(int(row["chargeoff_24m"]) for row in predictions)
    expected = {}
    for method in ("constant", "logistic", "isotonic"):
        ranking = sorted(predictions, key=lambda row: (-float(row[method]), row["record_id"]))
        for capacity in (5, 10, 20):
            reviewed = len(predictions) * capacity // 100
            captured = sum(int(row["chargeoff_24m"]) for row in ranking[:reviewed])
            expected[method, capacity] = (reviewed, captured)
    errors: list[str] = []
    context = browser.new_context()
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    checked = 0
    observed_widths = []
    for width, height, label in ((1440, 1100, "desktop"), (390, 1500, "mobile")):
        page.set_viewport_size({"width": width, "height": height})
        page.goto(report_url, wait_until="load")
        expect(page.locator("html")).to_have_attribute("lang", locale)
        observed_widths.append(page.evaluate("window.innerWidth"))
        if observed_widths[-1] != width:
            raise ValueError("The actual brief viewport differs from the requested size")
        for capacity in (5, 10, 20):
            page.locator(f'button[data-capacity="{capacity}"]').click()
            expect(page.locator(f'button[data-capacity="{capacity}"]')).to_have_attribute(
                "aria-pressed", "true"
            )
            for method in ("constant", "logistic", "isotonic"):
                reviewed, captured = expected[method, capacity]
                card = page.locator(f'article[data-method="{method}"]')
                expect(card.locator(".captured")).to_have_text(str(captured))
                expect(card.locator(".precision")).to_have_text(f"{captured / reviewed:.2%}")
                expect(card.locator(".capture")).to_have_text(f"{captured / events:.2%}")
                expect(card.locator(".outside")).to_contain_text(str(events - captured))
                if card.locator("meter").evaluate("meter => meter.value") != captured:
                    raise ValueError("The brief's event meter differs from its count")
                checked += 1
            expect(page.locator("#selection-status")).to_contain_text(f"{reviewed:,}")
            expect(page.locator("#denominator-explanation")).to_contain_text(f"/ {events}")
            if page.evaluate("location.hash") != f"#capacity={capacity}":
                raise ValueError("The selected capacity is absent from the scenario URL")
            expect(page.locator("[data-language-link]")).to_have_attribute(
                "href", re.compile(f"#capacity={capacity}$")
            )
            tool_url = f"{base_url}/score-compare/?example=sba&slots={reviewed}"
            expect(page.locator("#open-score-tool")).to_have_attribute(
                "href", tool_url + ("#zh" if locale == "zh-CN" else "")
            )
        page.locator('button[data-capacity="10"]').focus()
        page.keyboard.press("Space")
        expect(page.locator('article[data-method="logistic"] .captured')).to_have_text("26")
        page.locator("#all-comparisons summary").click()
        if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
            raise ValueError("The interactive brief overflows the viewport")
        page.locator("#all-comparisons summary").click()
        page.screenshot(path=str(destination / f"brief-{locale}-{label}.png"), full_page=True)
    # Direct links restore a comparison, including subsequent hash navigation.
    page.goto(report_url + "#capacity=20", wait_until="load")
    expect(page.locator('button[data-capacity="20"]')).to_have_attribute("aria-pressed", "true")
    page.evaluate("location.hash = 'capacity=5'")
    expect(page.locator('button[data-capacity="5"]')).to_have_attribute("aria-pressed", "true")
    # Actual HTTP navigation checks both relative language links and retained state.
    for language in ("zh-CN", "en") if locale == "en" else ("en", "zh-CN"):
        page.locator("[data-language-link]").click()
        expect(page.locator("html")).to_have_attribute("lang", language)
        expect(page.locator('button[data-capacity="5"]')).to_have_attribute("aria-pressed", "true")
    page.goto(report_url + "#capacity=999", wait_until="load")
    expect(page.locator('button[data-capacity="10"]')).to_have_attribute("aria-pressed", "true")
    # Test both clipboard paths without writing to a runner's actual clipboard.
    page.evaluate(
        "Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{"
        "writeText:async text => {window.copiedScenario = text}}})"
    )
    page.locator("#copy-scenario").click()
    expect(page.locator("#share-status")).to_contain_text(copied_text)
    if not page.evaluate("window.copiedScenario.endsWith('#capacity=10')"):
        raise ValueError("The copied scenario has the wrong capacity")
    shared = ""
    for capacity in (5, 20):
        page.locator(f'button[data-capacity="{capacity}"]').click()
        page.locator("#copy-result").click()
        expect(page.locator("#share-status")).to_contain_text(
            "Result and demo link copied" if locale == "en" else "当前结果和演示链接已复制"
        )
        shared = page.evaluate("window.copiedScenario")
        public_url = "https://dev-belly.github.io/CreditVintage/sba-brief/"
        language_path = "en/" if locale == "en" else ""
        reviewed, raw = expected["logistic", capacity]
        _, calibrated = expected["isotonic", capacity]
        if (
            not shared.endswith(f"\n{public_url}{language_path}#capacity={capacity}")
            or f"{reviewed:,}" not in shared
            or f"{raw}/{events}" not in shared
            or f"{calibrated}/{events}" not in shared
        ):
            raise ValueError("The copied result differs from the selected comparison")
    page.evaluate(
        "Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{"
        "writeText:async () => {throw new Error('clipboard unavailable')}}})"
    )
    page.locator("#copy-result").click()
    expect(page.locator("#share-result")).to_be_focused()
    expect(page.locator("#share-result")).to_have_value(shared)
    page.locator("#copy-scenario").click()
    expect(page.locator("#share-result")).to_be_hidden()
    expect(page.locator("#share-status")).to_contain_text(fallback_text)
    # A slow copy of an older capacity must not announce success for a newer view.
    page.evaluate(
        "Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{"
        "writeText:() => new Promise(resolve => {window.finishCopy = resolve})}})"
    )
    page.locator("#copy-scenario").click()
    page.locator('button[data-capacity="5"]').click()
    page.evaluate("window.finishCopy()")
    expect(page.locator("#share-status")).to_have_text("")
    if errors:
        raise ValueError(f"Brief JavaScript errors: {errors}")
    context.close()
    plain = browser.new_context(java_script_enabled=False, viewport={"width": 390, "height": 1500})
    page = plain.new_page()
    page.goto(report_url, wait_until="load")
    expect(page.locator('button[data-capacity="10"]')).to_be_disabled()
    expect(page.locator("#copy-result")).to_be_disabled()
    expect(page.locator('article[data-method="logistic"] .captured')).to_have_text("26")
    page.locator("#all-comparisons summary").click()
    rows = page.locator("#all-comparisons tbody tr")
    if rows.count() != 9:
        raise ValueError("The no-script table must retain every fixed comparison")
    for index, (method, capacity) in enumerate(expected):
        reviewed, captured = expected[method, capacity]
        cells = rows.nth(index).locator("td")
        expect(cells.nth(2)).to_have_text(f"{reviewed:,}")
        expect(cells.nth(3)).to_have_text(f"{captured} / {events}")
        expect(cells.nth(4)).to_have_text(f"{captured / reviewed:.2%}")
        expect(cells.nth(5)).to_have_text(f"{captured / events:.2%}")
    plain.close()
    return {
        "language": locale,
        "card_selections": checked,
        "observed_viewport_widths": observed_widths,
        "copied_link_and_fallback": True,
        "copied_result_and_fallback": True,
        "stale_clipboard_result_ignored": True,
        "without_javascript_comparisons": 9,
        "language_round_trip_preserves_capacity": True,
        "javascript_errors": errors,
    }


def check_unemployment(browser: Browser, site: Path, base_url: str) -> None:
    directory = site / "sba-unemployment"
    summary = json.loads((directory / "summary.json").read_text(encoding="utf-8"))
    cohorts = {
        "all": {**summary["cohorts"]["test"], "metrics": summary["test_metrics"]},
        **summary["test_by_year"],
    }
    errors: list[str] = []
    for language, width in (("en", 1440), ("en", 320), ("zh-CN", 390), ("zh-CN", 320)):
        page = browser.new_page(viewport={"width": width, "height": 1100})
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            page.goto(base_url + "/sba-unemployment/" + ("zh/" if language == "zh-CN" else ""))
            expect(page.locator("html")).to_have_attribute("lang", language)
            for year, expected in cohorts.items():
                page.locator("#cohort").select_option(year)
                expect(page.locator("#records")).to_have_text(f"{expected['records']:,}")
                expect(page.locator("#events")).to_have_text(str(expected["events"]))
                for model, scores in expected["metrics"].items():
                    row = page.locator(f'[data-model="{model}"]')
                    for name, value in scores.items():
                        cell = row.locator(f'[data-metric="{name}"]')
                        expect(cell).to_have_text("—" if value is None else f"{value:.6f}")
            if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
                raise ValueError(f"The {language} unemployment report overflows at {width}px")

            date_input = page.locator("#funding-date")
            for funding, released, month, rate in (
                ("2013-10-23", "2013-10-22", "2013-09", "7.2%"),
                ("2013-10-22", "2013-09-06", "2013-08", "7.3%"),
            ):
                date_input.fill(funding)
                expect(page.locator("#published")).to_have_text(released)
                expect(page.locator("#observation-month")).to_have_text(month)
                expect(page.locator("#published-rate")).to_have_text(rate)
                year, release_month, day = released.split("-")
                expect(page.locator("#release-source")).to_have_attribute(
                    "href",
                    f"https://www.bls.gov/news.release/archives/empsit_{release_month}{day}{year}.htm",
                )
            date_input.fill("")
            expect(page.locator("#date-hint")).to_be_visible()
            expect(page.locator("#release-source")).to_be_hidden()

            with page.expect_download() as pending:
                page.locator('a[download="evidence.zip"]').click()
            if pending.value.path().read_bytes() != (directory / "evidence.zip").read_bytes():
                raise ValueError("The unemployment download differs from the verified evidence ZIP")

            page.locator("#cohort").select_option("2017")
            date_input.fill("2013-10-23")
            expect(page).to_have_url(re.compile(r"#year=2017&funded=2013-10-23$"))
            page.reload()
            expect(page.locator("#cohort")).to_have_value("2017")
            expect(date_input).to_have_value("2013-10-23")
            page.locator("a[hreflang]").click()
            expect(page.locator("html")).to_have_attribute(
                "lang", "en" if language == "zh-CN" else "zh-CN"
            )
            expect(page.locator("#records")).to_have_text(f"{cohorts['2017']['records']:,}")
            expect(page.locator("#cohort")).to_have_value("2017")
            expect(date_input).to_have_value("2013-10-23")
            expect(page.locator("#published")).to_have_text("2013-10-22")
            page.go_back()
            expect(page.locator("html")).to_have_attribute("lang", language)
            expect(page.locator("#cohort")).to_have_value("2017")
            expect(date_input).to_have_value("2013-10-23")

            page.evaluate("location.hash = 'year=__proto__&funded=2013-02-29'")
            expect(page.locator("#cohort")).to_have_value("all")
            expect(date_input).to_have_value("2013-10-22")
            expect(page.locator("#published")).to_have_text("2013-09-06")
            baseline_brier = summary["test_metrics"]["logistic_base"]["brier"]
            extended_brier = summary["test_metrics"]["logistic_bls"]["brier"]
            expect(page.locator("#pooled-summary")).to_contain_text(f"{baseline_brier:.6f}")
            expect(page.locator("#pooled-summary")).to_contain_text(f"{extended_brier:.6f}")
            if width == 320:
                page.add_style_tag(content=":root { font-size: 200%; }")
                if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
                    raise ValueError(f"The {language} report overflows at 200% text size")
                metrics = page.locator("#metric-table")
                if metrics.evaluate("element => element.scrollWidth > element.clientWidth"):
                    metrics.focus()
                    page.keyboard.press("ArrowRight")
                    page.wait_for_function(
                        "element => element.scrollLeft > 0", arg=metrics.element_handle()
                    )
            if errors:
                raise ValueError(f"Unemployment report JavaScript errors: {errors}")
        finally:
            page.close()

    page = browser.new_page()
    try:
        local_page = (directory / "index.html").resolve().as_uri()
        page.goto(local_page + "#year=2017&funded=2013-10-23")
        for language in ("zh-CN", "en"):
            page.locator("a[hreflang]").click()
            expect(page.locator("html")).to_have_attribute("lang", language)
            expect(page.locator("#cohort")).to_have_value("2017")
            expect(page.locator("#funding-date")).to_have_value("2013-10-23")
            expect(page.locator("#published")).to_have_text("2013-10-22")
        page.locator("header nav a").first.click()
        expect(page).to_have_url((site / "index.html").resolve().as_uri())
    finally:
        page.close()


def check_unemployment_scores(page: Page, site: Path, base_url: str) -> None:
    with ZipFile(site / "sba-unemployment" / "evidence.zip") as evidence:
        scores = evidence.read("predictions.csv")
        summary = json.loads(evidence.read("summary.json"))
    budget = summary["test_review_budget"]
    example_url = f"{base_url}/score-compare/?example=sba-unemployment"
    for path, language, fragment in (("", "en", ""), ("zh/", "zh-CN", "#zh")):
        page.goto(f"{base_url}/sba-unemployment/{path}")
        expect(page.locator('a[download="sba-unemployment-predictions.csv"]')).to_have_attribute(
            "href", "../predictions.csv" if path else "predictions.csv"
        )
        page.locator("#open-score-tool").click()
        expect(page).to_have_url(f"{example_url}&slots={budget['slots']}{fragment}")
        expect(page.locator("html")).to_have_attribute("lang", language)
        expect(page.locator("#unemployment-pair")).to_have_value("logistic")
        expect(page.locator("#slots")).to_have_value(str(budget["slots"]))
        expect(page.locator("#a-captured")).to_have_text(str(budget["captured"]["logistic_base"]))
        expect(page.locator("#b-captured")).to_have_text(str(budget["captured"]["logistic_bls"]))

    page.locator("#unemployment-pair").select_option("isotonic")
    expect(page.locator("#slots")).to_have_value(str(budget["slots"]))
    expect(page.locator("#a-captured")).to_have_text(str(budget["captured"]["isotonic_base"]))
    expect(page.locator("#b-captured")).to_have_text(str(budget["captured"]["isotonic_bls"]))
    expect(page.locator("#cutoff-a-range")).to_contain_text("24–38 / 89")
    expect(page.locator("#cutoff-b-range")).to_contain_text("18–29 / 89")
    page.locator("#slots").fill("750")
    page.locator("#slots").press("Tab")
    expect(page).to_have_url(f"{example_url}&slots=750&pair=isotonic#zh")
    page.reload()
    expect(page.locator("#both")).to_have_text("585")
    expect(page.locator("#unemployment-pair")).to_have_value("isotonic")
    expect(page.locator("#slots")).to_have_value("750")
    page.route(f"{base_url}/sba-unemployment/predictions.csv", lambda route: route.abort(), times=1)
    page.reload()
    expect(page.locator("#notice")).to_contain_text("同一研究重试")
    page.locator("#slots").fill("750")
    page.locator("#slots").press("Tab")
    expect(page.locator("#notice")).to_contain_text("1 到 12")
    page.locator("#load-unemployment").click()
    expect(page.locator("#unemployment-pair")).to_have_value("isotonic")
    expect(page.locator("#slots")).to_have_value("750")
    if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
        raise ValueError("The unemployment comparison overflows a 320 px viewport")

    with page.expect_download() as pending:
        page.locator("#download-public").click()
    if pending.value.path().read_bytes() != scores:
        raise ValueError("The browser download differs from the verified evidence CSV")

    with page.expect_download() as pending:
        page.locator("#download-results").click()
    exported = json.loads(pending.value.path().read_text(encoding="utf-8"))
    rows = list(csv.DictReader(scores.decode("utf-8").splitlines()))
    for model, field in (("a", "isotonic_base"), ("b", "isotonic_bls")):
        ranked = sorted(rows, key=lambda row: (-float(row[field]), row["record_id"]))
        if exported["selectedIds"][model] != [row["record_id"] for row in ranked[:750]]:
            raise ValueError("The shared comparison did not restore the same review list")
    if exported["input"]["source"] != f"{base_url}/sba-unemployment/predictions.csv":
        raise ValueError("The exported comparison must identify its published score file")


def check_score_compare(browser: Browser, site: Path, destination: Path, base_url: str) -> None:
    with (site / "sba-credit" / "policy_metrics.csv").open(encoding="utf-8", newline="") as file:
        policies = {
            (row["method"], int(row["reviewed"])): int(row["captured"])
            for row in csv.DictReader(file)
        }
    page = browser.new_page(viewport={"width": 1440, "height": 1100})
    errors: list[str] = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    app_url = f"{base_url}/score-compare/"
    try:
        page.goto(base_url)
        page.get_by_role("link", name="Compare two risk scores with your own CSV ↗").click()
        expect(page.locator("#source-summary")).to_contain_text("Synthetic example")
        expect(page.locator("#public-example-link")).to_be_hidden()
        expect(page.locator("#a-captured")).to_have_text("2")
        expect(page.locator("#b-captured")).to_have_text("1")
        page.locator("#load-sba").click()
        expect(page.locator("#source-summary")).to_contain_text("10,000 records")
        expect(page.locator("#slots")).to_have_value("1000")
        for slots, bounds in ((500, "0–24"), (1000, "24–38"), (2000, "24–38")):
            page.locator("#slots").fill(str(slots))
            page.locator("#slots").press("Tab")
            expect(page.locator("#a-captured")).to_have_text(str(policies["logistic", slots]))
            expect(page.locator("#b-captured")).to_have_text(str(policies["isotonic", slots]))
            expect(page.locator("#cutoff-b-range")).to_contain_text(f"{bounds} of 89")
            expect(page.locator("#public-example-link")).to_have_attribute(
                "href", f"{app_url}?example=sba&slots={slots}"
            )
        page.locator("#slots").fill("1000")
        page.locator("#slots").press("Tab")
        expect(page.locator("#a-brier")).to_have_text("0.009011")
        expect(page.locator("#b-brier")).to_have_text("0.008819")
        expect(page.locator("#cutoff-a-range")).to_contain_text("26 of 89")
        expect(page.locator("#cutoff-b-group")).to_contain_text("84 of 1,173 equal-score records")
        page.screenshot(path=str(destination / "score-compare-desktop.png"), full_page=True)
        with page.expect_download() as pending:
            page.locator("#download-results").click()
        sba_receipt = pending.value.path()
        sba_scores = site / "sba-credit" / "predictions.csv"
        downloaded = json.loads(sba_receipt.read_text(encoding="utf-8"))
        if downloaded["input"]["csvSha256"] != sha256(sba_scores.read_bytes()).hexdigest():
            raise ValueError("The saved SBA comparison has the wrong CSV fingerprint")
        both = set(downloaded["selectedIds"]["a"]) & set(downloaded["selectedIds"]["b"])
        if downloaded["slots"] != 1000 or len(both) != downloaded["inBoth"]:
            raise ValueError("The saved comparison differs from the selected SBA lists")
        if downloaded["cutoffAudit"]["b"] != {
            "score": 0.0199203187,
            "higherScoreRecords": 916,
            "higherScoreOutcomes": 24,
            "equalScoreRecords": 1173,
            "equalScoreOutcomes": 14,
            "equalScoreSlots": 84,
            "minimumCaptured": 24,
            "maximumCaptured": 38,
        }:
            raise ValueError("The comparison export differs from the observed SBA cutoff group")

        page.locator("#changes summary").click()
        for key in ("a", "b"):
            page.locator("#change-list").select_option(key)
            expected = [item for item in downloaded["selectedIds"][key] if item not in both]
            ids = page.locator("#changed-rows td:first-child")
            expect(ids).to_have_text(expected[:10])
            page.locator("#change-next").click()
            expect(ids).to_have_text(expected[10:20])
        expect(page.locator("#switch-impact")).to_contain_text("Net change: -2")

        page.locator("#b-ties").select_option("score-a")
        expect(page.locator("#b-ties-score-a")).to_have_text("Higher Raw Logistic, then record ID")
        expect(page.locator("#b-captured")).to_have_text("26")
        expect(page.locator("#changes")).to_be_hidden()
        expect(page.locator("#changed-rows tr")).to_have_count(0)
        expect(page.locator("#both-events")).to_have_text("Outcomes: 26")
        expect(page.locator("#both")).to_have_text("1,000")
        expect(page.locator("#b-brier")).to_have_text("0.008819")
        expect(page.locator("#cutoff-b-range")).to_contain_text("24–38 of 89")
        with page.expect_download() as pending:
            page.locator("#download-results").click()
        retied_receipt = pending.value.path()
        retied = json.loads(retied_receipt.read_text(encoding="utf-8"))
        if (
            retied["bTieBreak"] != "score_a"
            or retied["selectedIds"]["b"] != downloaded["selectedIds"]["a"]
            or retied["cutoffAudit"] != downloaded["cutoffAudit"]
        ):
            raise ValueError("The saved Score A tie order does not reproduce the expected queue")
        page.locator("#b-ties").select_option("record-id")
        expect(page.locator("#b-captured")).to_have_text("24")

        page.set_viewport_size({"width": 320, "height": 900})
        page.locator("#lang-zh").click()
        expect(page.locator("html")).to_have_attribute("lang", "zh-CN")
        expect(page.locator("#source-summary")).to_contain_text("SBA 独立测试组")
        expect(page.locator("#slots")).to_have_value("1000")
        expect(page.locator("#cutoff-title")).to_have_text("复核分界同分审计")
        expect(page.locator("#cutoff-b-range")).to_contain_text("24–38 / 89")
        expect(page.locator("#public-example-link")).to_have_attribute(
            "href", f"{app_url}?example=sba&slots=1000#zh"
        )
        expect(page.locator("#change-range")).to_have_text("1–10 / 80")
        expect(page.locator("#switch-impact")).to_contain_text("净变化为 -2 条")
        if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
            raise ValueError("The Chinese score comparator overflows a 320 px viewport")
        page.screenshot(path=str(destination / "score-compare-zh-mobile.png"), full_page=True)
        page.locator("#b-ties").select_option("score-a")
        share = f"{app_url}?example=sba&slots=1000&b-ties=score-a#zh"
        expect(page.locator("#public-example-link")).to_have_attribute("href", share)
        expect(page).to_have_url(share)
        page.reload()
        expect(page).to_have_url(share)
        expect(page.locator("#source-summary")).to_contain_text("SBA 独立测试组")
        expect(page.locator("#b-ties")).to_have_value("score-a")
        expect(page.locator("#b-ties-label")).to_have_text("独立保序校准的同分排序")
        expect(page.locator("#b-captured")).to_have_text("26")
        expect(page.locator("#study-link")).to_contain_text("同分按编号排序")

        page.goto(f"{base_url}/sba-brief/#capacity=5")
        page.locator("#open-score-tool").click()
        expect(page).to_have_url(f"{app_url}?example=sba&slots=500#zh")
        expect(page.locator("#source-summary")).to_contain_text("SBA 独立测试组")
        expect(page.locator("#slots")).to_have_value("500")
        expect(page.locator("#a-captured")).to_have_text(str(policies["logistic", 500]))
        expect(page.locator("#b-captured")).to_have_text(str(policies["isotonic", 500]))
        page.locator("#study-link").click()
        expect(page.locator('button[data-capacity="5"]')).to_have_attribute("aria-pressed", "true")
        expect(page.locator('article[data-method="isotonic"] .captured')).to_have_text(
            str(policies["isotonic", 500])
        )
        page.locator("#open-score-tool").click()
        expect(page.locator("#slots")).to_have_value("500")
        page.locator("#slots").fill("2000")
        page.locator("#slots").press("Tab")
        page.locator("#public-example-link").click()
        expect(page).to_have_url(f"{app_url}?example=sba&slots=2000#zh")
        expect(page.locator("#source-summary")).to_contain_text("SBA 独立测试组")
        expect(page.locator("#slots")).to_have_value("2000")
        expect(page.locator("#a-captured")).to_have_text(str(policies["logistic", 2000]))
        expect(page.locator("#b-captured")).to_have_text(str(policies["isotonic", 2000]))
        page.locator("#lang-en").click()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        page.locator("#study-link").click()
        expect(page.locator("html")).to_have_attribute("lang", "en")
        expect(page.locator('button[data-capacity="20"]')).to_have_attribute("aria-pressed", "true")
        expect(page.locator('article[data-method="logistic"] .captured')).to_have_text(
            str(policies["logistic", 2000])
        )
        page.goto(f"{app_url}?example=sba&slots=10001")
        expect(page.locator("#source-summary")).to_contain_text("10,000 records")
        expect(page.locator("#slots")).to_have_value("1000")
        expect(page).to_have_url(f"{app_url}?example=sba&slots=1000")
        page.locator("#budget-range").press("ArrowRight")
        expect(page).to_have_url(f"{app_url}?example=sba&slots=1001")
        expect(page.locator("#study-link")).to_contain_text("1,000 slots")
        expect(page.locator("#study-link")).to_have_attribute("href", re.compile(r"#capacity=10$"))
        page.locator("#upload").set_input_files(
            {
                "name": "private-sample.csv",
                "mimeType": "text/csv",
                "buffer": b"record_id,outcome,score_a,score_b\nA,1,.9,.2\n",
            }
        )
        expect(page.locator("#source-summary")).to_contain_text("private-sample.csv")
        expect(page.locator("#public-example-link")).to_be_hidden()
        expect(page.locator("#download-public")).to_be_hidden()
        expect(page.locator("#study-link")).to_have_attribute("href", "../sba-brief/en/index.html")
        expect(page).to_have_url(f"{app_url}?example=sba&slots=1001")

        check_unemployment_scores(page, site, base_url)
        offline = (site / "score-compare" / "index.html").as_uri()
        page.goto(offline)
        requests: list[str] = []
        page.on("request", lambda request: requests.append(request.url))
        page.locator("#upload").set_input_files(
            {
                "name": "cohort.csv",
                "mimeType": "text/csv",
                "buffer": b"record_id,outcome,score_a,score_b\nA,1,0.9,0.1\nB,0,0.8,0.7\n",
            }
        )
        expect(page.locator("#source-summary")).to_contain_text("cohort.csv")
        expect(page.locator("#a-captured")).to_have_text("1")
        expect(page.locator("#b-captured")).to_have_text("0")
        page.locator("#upload").set_input_files(
            {
                "name": "invalid.csv",
                "mimeType": "text/csv",
                "buffer": b"record_id,outcome,score_a,score_b\nA,2,.9,.1\n",
            }
        )
        expect(page.locator("#notice")).to_contain_text("Line 2")
        expect(page.locator("#source-summary")).to_contain_text("cohort.csv")

        archive_path = site / "sba-unemployment" / "evidence.zip"
        with ZipFile(archive_path) as archive:
            scores = archive.read("predictions.csv")
            benchmark = json.loads(archive.read("summary.json"))["test_review_budget"]
        page.locator("#upload").set_input_files(
            {"name": "unemployment-predictions.csv", "mimeType": "text/csv", "buffer": scores}
        )
        expect(page.locator("#column-mapping")).to_be_visible()
        expect(page.locator("#map-id")).to_have_value("0")
        expect(page.locator("#map-outcome")).to_have_value("2")
        page.locator("#map-a").select_option("3")
        page.locator("#map-b").select_option("3")
        page.get_by_role("button", name="Compare selected columns").click()
        expect(page.locator("#notice")).to_contain_text("Choose four different columns")
        expect(page.locator("#source-summary")).to_contain_text("cohort.csv")
        page.locator("#map-b").select_option("4")
        page.locator("#lang-zh").click()
        expect(page.locator("#map-b")).to_have_value("4")
        if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
            raise ValueError("The CSV column picker overflows a 320 px viewport")
        page.get_by_role("button", name="比较所选字段").click()
        expect(page.locator("#column-mapping")).to_be_hidden()
        expect(page.locator("#source-summary")).to_contain_text("unemployment-predictions.csv")
        expect(page.locator("#slots")).to_have_value(str(benchmark["slots"]))
        expect(page.locator("#a-captured")).to_have_text(
            str(benchmark["captured"]["logistic_base"])
        )
        expect(page.locator("#b-captured")).to_have_text(str(benchmark["captured"]["logistic_bls"]))
        page.locator("#slots").fill("500")
        page.locator("#slots").press("Tab")
        page.locator("#edit-mapping").click()
        expect(page.locator("#map-a")).to_have_value("3")
        page.locator("#map-a").select_option("5")
        page.locator("#map-b").select_option("6")
        page.get_by_role("button", name="比较所选字段").click()
        expect(page.locator("#slots")).to_have_value("500")
        expect(page.locator("#model-a h2")).to_contain_text("isotonic_base")
        expect(page.locator("#model-b h2")).to_contain_text("isotonic_bls")
        with page.expect_download() as pending:
            page.locator("#download-results").click()
        mapped_receipt = pending.value.path()
        remapped = json.loads(mapped_receipt.read_text(encoding="utf-8"))
        if (
            remapped["sourceColumns"]["score_a"] != {"header": "isotonic_base", "column": 6}
            or remapped["sourceColumns"]["score_b"] != {"header": "isotonic_bls", "column": 7}
            or len(remapped["selectedIds"]["a"]) != 500
            or len(remapped["selectedIds"]["b"]) != 500
            or remapped["input"]["csvSha256"] != sha256(scores).hexdigest()
        ):
            raise ValueError("The mapped export lost its source fingerprint, columns or budget")

        page.get_by_text("复验已保存的比较", exact=True).click()
        verification = page.locator("#verification-status")
        page.locator("#verify-csv").set_input_files(sba_scores)
        page.locator("#verify-json").set_input_files(sba_receipt)
        page.locator("#verify-submit").click()
        expect(verification).to_contain_text("两份有序名单和指标均一致")
        expect(verification).to_contain_text("CSV 的 SHA-256 指纹一致")
        if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
            raise ValueError("The saved comparison verifier overflows a 320 px viewport")
        page.locator("#lang-en").click()
        expect(verification).to_contain_text("The cutoff audit matches.")
        page.locator("#verify-json").set_input_files(retied_receipt)
        page.locator("#verify-submit").click()
        expect(verification).to_contain_text("Both ordered review lists and the metrics match")

        downloaded["cutoffAudit"]["b"]["maximumCaptured"] -= 1
        page.locator("#verify-json").set_input_files(
            {
                "name": "changed.json",
                "mimeType": "application/json",
                "buffer": json.dumps(downloaded).encode(),
            }
        )
        page.locator("#verify-submit").click()
        expect(verification).to_contain_text("cutoffAudit.b.maximumCaptured")
        expect(verification).to_have_attribute("data-error", "true")
        page.locator("#verify-csv").set_input_files(
            {"name": "unemployment-predictions.csv", "mimeType": "text/csv", "buffer": scores}
        )
        page.locator("#verify-json").set_input_files(mapped_receipt)
        page.locator("#verify-submit").click()
        expect(verification).to_contain_text("The CSV SHA-256 matches.")
        expect(page.locator("#slots")).to_have_value("500")
        expect(page.locator("#model-a h2")).to_contain_text("isotonic_base")
        if requests:
            raise ValueError("Opening or replaying a local CSV triggered a network request")
        if errors:
            raise ValueError(f"Score comparator JavaScript errors: {errors}")
    finally:
        page.close()


def check_comparison_receipt(page: Page, comparison: dict[str, Any]) -> None:
    with page.expect_download() as pending:
        page.get_by_role("button", name="Download comparison receipt").click()
    download = pending.value
    baseline = comparison["baseline"]["bundle_sha256"][:12]
    current = comparison["current"]["bundle_sha256"][:12]
    if download.suggested_filename != f"creditvintage-{baseline}-{current}-comparison.json":
        raise ValueError("The receipt name differs from the two snapshot checkpoints")
    verify_comparison_receipt(download.path(), comparison)


def check_review_demo(browser: Browser, destination: Path, base_url: str) -> None:
    errors: list[str] = []
    for width in (1440, 390, 320):
        page = browser.new_page(viewport={"width": width, "height": 1050})
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base_url + "/review/")
        expect(page.locator("#count-queued")).to_have_text("48")
        expect(page.locator("#case-status")).to_have_text("Queued")
        expect(page.get_by_role("heading", name="Replay a completed case")).to_be_visible()
        page.get_by_text("Inspect recorded actions", exact=True).click()
        expect(page.locator("#example-events li")).to_have_count(2)
        expect(page.locator("#example-events")).to_contain_text(
            "Evidence · synthetic-doc:income-001"
        )
        page.get_by_text("Replay the downloaded evidence", exact=True).click()
        expect(page.get_by_text("creditvintage review-web", exact=True)).to_be_visible()
        command = page.locator("#evidence-command").inner_text()
        digest = command.rsplit(" ", 1)[-1]
        with page.expect_download() as pending:
            page.get_by_role("link", name="Download example ZIP").click()
        with tempfile.TemporaryDirectory() as temporary:
            advertised = "creditvintage-" + digest + ".zip"
            download = pending.value
            if download.suggested_filename != advertised:
                raise ValueError("The download name differs from the verified example link")
            archive = Path(temporary) / advertised
            download.save_as(archive)
            result = verify_review_bundle(archive, expected_sha256=digest)
            page.get_by_text("Compare deliveries", exact=True).click()
            expect(page.locator("#compare-summary")).to_have_text("1 new action across 1 case.")
            row = page.locator("#compare-rows tr")
            expect(row).to_have_count(1)
            expect(row.locator("td").nth(0)).to_have_text("In review · v1")
            expect(row.locator("td").nth(1)).to_have_text("Resolved · Escalated · v2")
            page.get_by_text("Snapshot checkpoints", exact=True).click()
            baseline_digest = page.locator("#compare-baseline-digest").inner_text()
            expect(page.locator("#compare-current-digest")).to_have_text(digest)
            with page.expect_download() as earlier:
                page.get_by_role("link", name="Download baseline ZIP").click()
            baseline = Path(temporary) / f"creditvintage-{baseline_digest}.zip"
            if earlier.value.suggested_filename != baseline.name:
                raise ValueError("The baseline ZIP name differs from the displayed checkpoint")
            earlier.value.save_as(baseline)
            comparison = compare_review_bundles(
                baseline,
                archive,
                baseline_sha256=baseline_digest,
                current_sha256=digest,
                include_actions=True,
            )
            if len(comparison["changed_cases"]) != 1 or comparison["added_events"] != 1:
                raise ValueError("The downloaded pair does not replay the displayed comparison")
            check_comparison_receipt(page, comparison)
            expect(row.locator("th")).to_have_text(comparison["changed_cases"][0]["application_id"])
            page.get_by_text("Inspect new actions", exact=True).click()
            actions = page.locator("#compare-events li")
            expect(actions).to_have_count(1)
            event = comparison["new_actions"][0]
            expect(actions.first).to_contain_text(f"Event {event['sequence']}")
            expect(actions.first).to_contain_text(event["note"])
            expect(actions.first).to_contain_text(event["evidence"])
        expected_counts = {"queued": 47, "in_review": 0, "resolved": 1}
        if result["events"] != 2 or result["counts"] != expected_counts:
            raise ValueError("The downloaded example does not replay the shown counts")
        example = next(case for case in result["cases"] if case["status"] == "resolved")
        expect(page.locator("#evidence-description")).to_contain_text(example["application_id"])
        expect(page.locator("#count-resolved")).to_have_text("0")
        if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
            raise ValueError("The review demo overflows the viewport")
        if width != 320:
            page.screenshot(path=str(destination / f"review-{width}.png"), full_page=True)
        page.get_by_role("link", name="Open this case in practice").click()
        expect(page.locator("#case-title")).to_have_text(example["application_id"])
        expect(page.locator("#empty-history")).to_be_visible()
        page.locator("#search").fill("no-match")
        expect(page.locator("#empty-queue")).to_be_visible()
        page.locator("#search").clear()
        page.locator("#submit").click()
        expect(page.locator("#case-status")).to_have_text("In review")
        page.locator("#note").fill("The sample record was inspected.")
        page.locator("#reference").fill("synthetic-doc:sample")
        page.locator("#outcome").select_option("escalated")
        page.locator("#submit").click()
        expect(page.locator("#count-resolved")).to_have_text("1")
        expect(page.locator("#history")).to_contain_text("Evidence · synthetic-doc:sample")
        page.reload()
        expect(page.locator("#case-status")).to_have_text("Resolved")
        expect(page.locator("#event-count")).to_have_text("2 actions")
        page.locator("#note").fill("Request a second review.")
        page.locator("#submit").click()
        expect(page.locator("#case-status")).to_have_text("Queued")
        page.on("dialog", lambda dialog: dialog.accept())
        page.locator("#reset").click()
        expect(page.locator("#empty-history")).to_be_visible()
        if errors:
            raise ValueError(f"Review demo JavaScript errors: {errors}")
        page.close()


def check_workspace_comparison(browser: Browser, analysis: Path) -> None:
    """Exercise a downloaded ZIP and a subsequent review action in the live workbench."""
    with tempfile.TemporaryDirectory(prefix="creditvintage-browser-") as temporary:
        root = Path(temporary)
        workspace = root / "reviews.sqlite"
        initialize_reviews(analysis, workspace)
        with create_workbench_server(workspace, 0) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            page = browser.new_page(viewport={"width": 390, "height": 1000})
            errors: list[str] = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                page.goto(f"http://127.0.0.1:{server.server_port}/")
                expect(page.locator("#case-status")).to_have_text("Queued")
                with page.expect_download() as pending:
                    page.get_by_role("button", name="Download workspace ZIP").click()
                baseline = root / "baseline.zip"
                pending.value.save_as(baseline)
                page.get_by_text("Replay the downloaded evidence", exact=True).click()
                checkpoint = page.locator("#evidence-command").inner_text().rsplit(" ", 1)[-1]
                page.locator("#actor").fill("Demo analyst")
                page.get_by_role("button", name="Save review").click()
                expect(page.locator("#case-status")).to_have_text("In review")

                page.get_by_text("Compare deliveries", exact=True).click()
                page.get_by_label("Earlier workspace ZIP").set_input_files(baseline)
                page.get_by_label("Saved baseline checkpoint").fill("0" * 64)
                compare = page.get_by_role("button", name="Compare with workspace")
                compare.click()
                expect(page.locator("#compare-message")).to_contain_text("checkpoint mismatch")
                page.get_by_label("Saved baseline checkpoint").fill(checkpoint)
                compare.click()
                expect(page.locator("#compare-summary")).to_have_text("1 new action across 1 case.")
                expect(page.locator("#compare-rows td").nth(1)).to_have_text("In review · v1")

                result = page.locator("#compare-result")
                refresh = page.get_by_role("button", name="Refresh", exact=True)
                refresh.click()
                expect(page.locator("#message")).to_have_text("Workspace refreshed.")
                expect(result).to_be_visible()

                page.get_by_label("Reason").fill("The synthetic evidence was checked.")
                page.get_by_label("Evidence reference").fill("synthetic-doc:sample")
                page.get_by_role("button", name="Save review").click()
                expect(page.locator("#case-status")).to_have_text("Resolved")
                expect(result).to_be_hidden()
                expect(page.locator("#compare-message")).to_contain_text("Workspace changed")
                compare.click()
                expect(page.locator("#compare-summary")).to_have_text(
                    "2 new actions across 1 case."
                )
                page.get_by_text("Inspect new actions", exact=True).click()
                expect(page.locator("#compare-events li")).to_have_count(2)
                expect(page.locator("#compare-events li").last).to_contain_text(
                    "The synthetic evidence was checked."
                )
                page.get_by_text("Snapshot checkpoints", exact=True).click()
                expect(page.locator("#compare-current-label")).to_contain_text("through event 2")
                compared_digest = page.locator("#compare-current-digest").inner_text()

                identity = page.locator("#case-title").inner_text()
                record_review(
                    workspace,
                    identity,
                    "reopen",
                    "Demo analyst",
                    2,
                    "external-reopen",
                    note="Request a second look at the synthetic evidence.",
                )
                with page.expect_download() as compared_download:
                    page.get_by_role("button", name="Download compared workspace ZIP").click()
                compared_zip = root / compared_download.value.suggested_filename
                compared_download.value.save_as(compared_zip)
                captured = verify_review_bundle(compared_zip, expected_sha256=compared_digest)
                if captured["events"] != 2 or captured["counts"]["resolved"] != 1:
                    raise ValueError("The compared download must reproduce event 2 after event 3")
                check_comparison_receipt(page, compare_review_bundles(baseline, compared_zip))
                refresh.click()
                expect(page.locator("#case-status")).to_have_text("Queued")
                expect(result).to_be_hidden()
                compare.click()
                expect(page.locator("#compare-summary")).to_have_text(
                    "3 new actions across 1 case."
                )
                expect(page.locator("#compare-rows td").nth(1)).to_have_text("Queued · v3")
                if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
                    raise ValueError("The workspace comparison overflows the viewport")
                page.get_by_role("link", name="Open a delivered ZIP").click()
                expect(page.get_by_role("heading", name="Review evidence")).to_be_visible()
                expect(page.locator("#case-title")).to_be_hidden()
                if errors:
                    raise ValueError(f"Workspace comparison JavaScript errors: {errors}")
            finally:
                page.close()
                server.shutdown()
                thread.join()


def check_review_reader(browser: Browser, demo: Path) -> None:
    """Open a published delivery with a bare reader and inspect the replay."""
    example = json.loads((demo / "queue.json").read_bytes())["example"]
    digest = example["bundle_sha256"]
    baseline = example["comparison"]["baseline"]["bundle_sha256"]
    with create_workbench_server(None, 0) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        page = browser.new_page(viewport={"width": 320, "height": 900})
        errors: list[str] = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            expect(page.get_by_role("heading", name="Review evidence")).to_be_visible()
            case = page.locator("#case-title")
            expect(case).to_be_hidden()
            file_input = page.get_by_label("Review evidence ZIP")
            file_input.set_input_files(demo / f"creditvintage-{digest}.zip")
            checkpoint = page.get_by_label("Saved checkpoint")
            button = page.get_by_role("button", name="Verify and open")
            message = page.locator("#reader-message")

            checkpoint.fill("0" * 64)
            button.click()
            expect(message).to_contain_text("checkpoint mismatch")
            expect(case).to_be_hidden()

            checkpoint.fill(digest.upper())
            button.click()
            expect(message).to_have_text("Saved checkpoint matched.")
            expect(case).to_have_text(example["application_id"])
            expect(page.locator("#case-status")).to_have_text("Resolved")
            expect(page.locator("#history li")).to_have_count(2)
            expect(page.locator("#history")).to_contain_text("Evidence · synthetic-doc:income-001")
            expect(page.get_by_role("button", name="Save review")).to_be_hidden()
            page.get_by_text("Snapshot details", exact=True).click()
            expect(page.locator("#reader-digest")).to_have_text(digest)
            expect(page.locator("#reader-events")).to_have_text("2")
            page.get_by_label("Find a case").fill("no-match")
            expect(page.locator("#empty-queue")).to_be_visible()

            file_input.set_input_files(demo / f"creditvintage-{baseline}.zip")
            expect(case).to_be_hidden()
            checkpoint.clear()
            button.click()
            expect(message).to_have_text("Internal replay verified.")
            expect(case).to_have_text(example["application_id"])
            expect(page.locator("#case-status")).to_have_text("In review")
            expect(page.locator("#history li")).to_have_count(1)

            page.get_by_text("Choose deliveries", exact=True).click()
            earlier_zip = page.get_by_label("Earlier workspace ZIP")
            later_zip = page.get_by_label("Later review ZIP")
            baseline_checkpoint = page.get_by_label("Saved baseline checkpoint")
            later_checkpoint = page.get_by_label("Saved later checkpoint")
            earlier_path = demo / f"creditvintage-{baseline}.zip"
            later_path = demo / f"creditvintage-{digest}.zip"
            earlier_zip.set_input_files(earlier_path)
            later_zip.set_input_files(later_path)
            baseline_checkpoint.fill(baseline)
            later_checkpoint.fill("0" * 64)
            compare = page.get_by_role("button", name="Compare ZIPs")
            compare.click()
            expect(page.locator("#compare-message")).to_contain_text("Current evidence")
            expect(page.locator("#compare-message")).to_contain_text("checkpoint mismatch")
            later_checkpoint.fill(digest)
            compare.click()
            expect(page.locator("#compare-summary")).to_have_text("1 new action across 1 case.")
            expect(page.locator("#compare-rows td").first).to_have_text("In review · v1")
            expect(page.locator("#compare-rows td").last).to_have_text("Resolved · Escalated · v2")
            expect(page.locator("#compare-download")).to_be_hidden()
            check_comparison_receipt(page, compare_review_bundles(earlier_path, later_path))
            page.get_by_text("Snapshot checkpoints", exact=True).click()
            expect(page.locator("#compare-baseline-label")).to_contain_text("checkpoint matched")
            expect(page.locator("#compare-current-label")).to_contain_text("checkpoint matched")
            page.get_by_text("Inspect new actions", exact=True).click()
            expect(page.locator("#compare-events")).to_contain_text("synthetic-doc:income-001")
            if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
                raise ValueError("The review reader overflows the viewport")

            earlier_zip.set_input_files(later_path)
            later_zip.set_input_files(earlier_path)
            baseline_checkpoint.clear()
            later_checkpoint.clear()
            expect(page.locator("#compare-result")).to_be_hidden()
            expect(page.locator("#compare-receipt")).to_be_hidden()
            compare.click()
            expect(page.locator("#compare-message")).to_contain_text("does not extend the baseline")
            if errors:
                raise ValueError(f"Review reader JavaScript errors: {errors}")
        finally:
            page.close()
            server.shutdown()
            thread.join()


def capture() -> dict[str, object]:
    root = Path(__file__).resolve().parents[1]
    report = root / "_site" / "sba-credit" / "index.html"
    destination = root / "sba-layout"
    destination.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1200})
        page.goto(report.as_uri(), wait_until="load")
        page.screenshot(path=str(destination / "desktop.png"), full_page=True)
        page.set_viewport_size({"width": 390, "height": 2200})
        page.goto(report.as_uri(), wait_until="load")
        if page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
            raise ValueError("SBA mobile page overflows the viewport")
        if page.locator("#models tbody tr").count() != 3:
            raise ValueError("SBA model rows are missing")
        cells = page.locator("#models td")
        if cells.count() != 9 or not cells.evaluate_all(
            "cells => cells.every(cell => getComputedStyle(cell).display === 'grid' "
            "&& cell.getBoundingClientRect().width < 390)"
        ):
            raise ValueError("Mobile model metrics must all fit without horizontal scrolling")
        page.screenshot(path=str(destination / "mobile-top.png"))
        # Element captures wait for scroll/paint; fragment URLs in CLI captures
        # produced blank deep sections despite an otherwise successful build.
        for section in ("models", "evidence"):
            page.locator(f"#{section}").screenshot(
                path=str(destination / f"mobile-{section}.png"), animations="disabled"
            )
        handler = partial(PreviewHandler, directory=str(root / "_site"))
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                base_url = f"http://127.0.0.1:{server.server_port}"
                check_landing(browser, base_url)
                brief = {
                    locale: check_brief(browser, root, destination, locale, base_url)
                    for locale in ("zh-CN", "en")
                }
                check_unemployment(browser, root / "_site", base_url)
                check_score_compare(browser, root / "_site", destination, base_url)
                check_review_demo(browser, destination, base_url)
            finally:
                server.shutdown()
                thread.join()
        check_workspace_comparison(browser, root / "_site" / "analysis")
        check_review_reader(browser, root / "_site" / "review")
        browser.close()
    return {
        "status": "verified",
        "browser": "Google Chrome",
        "mobile_width": 390,
        "models": 3,
        "metric_cells": 9,
        "page_overflow": False,
        "screenshots": 12,
        "brief": brief,
        "unemployment_report_widths": {"en": [1440, 320], "zh-CN": [390, 320]},
        "score_comparison_offline_and_sba": True,
        "review_demo_widths": [1440, 390, 320],
        "local_workspace_comparison": True,
        "local_review_reader": True,
    }


if __name__ == "__main__":
    print(json.dumps(capture(), indent=2))
