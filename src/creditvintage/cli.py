"""Generate, evaluate and verify a point-in-time credit cohort experiment."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from pathlib import Path

from creditvintage.artifacts import verify_result, write_result
from creditvintage.benchmark import benchmark, verify_benchmark, write_benchmark
from creditvintage.business import verify_analysis, write_analysis
from creditvintage.card_credit import verify_card_benchmark, write_card_benchmark
from creditvintage.configuration import load_config, preflight
from creditvintage.core import (
    DataContractError,
    load_csv_bundle,
    load_feature_csvs,
    parse_calendar_date,
)
from creditvintage.feature_monitoring import (
    monitor_features,
    verify_feature_monitor,
    write_feature_monitor,
)
from creditvintage.feature_policy import (
    check_feature_quality,
    initialize_policy,
    verify_feature_check,
)
from creditvintage.feature_quality import (
    monitor_feature_quality,
    verify_feature_quality,
    write_feature_quality,
)
from creditvintage.inputs import check_inputs, initialize_inputs
from creditvintage.lineage import verify_lineage, write_demo
from creditvintage.model import evaluate
from creditvintage.monitoring import monitor, preflight_monitor, verify_monitor, write_monitor
from creditvintage.public_credit import verify_public_benchmark, write_public_benchmark
from creditvintage.review_bundle import (
    compare_review_bundles,
    comparison_receipt,
    export_reviews,
    verify_comparison_receipt,
    verify_review_bundle,
)
from creditvintage.reviews import initialize_reviews, record_review, review_status
from creditvintage.sample import generate, generate_feature_quality
from creditvintage.sba_credit import verify_sba_benchmark, write_sba_benchmark
from creditvintage.sba_unemployment import (
    verify_unemployment_benchmark,
    write_unemployment_benchmark,
)


def _calendar_date_argument(value: str) -> date:
    try:
        return parse_calendar_date(value, "--as-of")
    except DataContractError as exc:
        raise argparse.ArgumentTypeError(str(exc)) from exc


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="creditvintage")
    commands = parser.add_subparsers(dest="command", required=True)

    starter = commands.add_parser("init-inputs", help="Create an editable synthetic CSV input case")
    starter.add_argument("--out", type=Path, required=True)
    diagnose = commands.add_parser(
        "check-inputs", help="Locate input errors by file and line without fitting"
    )
    diagnose.add_argument("directory", type=Path)
    diagnose.add_argument("--max-issues", type=int, default=100)

    def data_arguments(
        command: argparse.ArgumentParser, default_out: str | None, *, outcomes: bool = True
    ) -> None:
        if default_out is not None:
            command.add_argument("--out", type=Path, default=Path(default_out))
        command.add_argument("--config", type=Path, help="JSON with all seven calendar dates")
        command.add_argument("--seed", type=int, help="Override the config's random seed")
        command.add_argument("--per-vintage", type=int, default=80)
        command.add_argument("--applications", type=Path)
        command.add_argument("--features", type=Path)
        if outcomes:
            command.add_argument("--performance", type=Path)

    run = commands.add_parser("run", help="Run a fixed synthetic or supplied event experiment")
    data_arguments(run, "outputs/latest")
    inspect = commands.add_parser(
        "preflight", help="Check evaluation or label-free monitoring inputs without fitting"
    )
    data_arguments(inspect, None)
    inspect.add_argument(
        "--as-of",
        type=_calendar_date_argument,
        help="Check monitoring inputs at this YYYY-MM-DD cutoff instead of mature evaluation",
    )
    public = commands.add_parser(
        "public-benchmark", help="Run the separate frozen UCI static credit experiment"
    )
    public.add_argument("--out", type=Path, default=Path("outputs/public-credit"))
    verify_public = commands.add_parser("verify-public", help="Refit the UCI experiment offline")
    verify_public.add_argument("directory", type=Path)
    card = commands.add_parser(
        "card-benchmark", help="Compare models on 30,000 observed UCI accounts"
    )
    card.add_argument("--out", type=Path, default=Path("outputs/card-credit"))
    verify_card = commands.add_parser(
        "verify-card", help="Refit and replay all five card-data splits"
    )
    verify_card.add_argument("directory", type=Path)
    sba = commands.add_parser(
        "sba-benchmark", help="Validate observed SBA funding cohorts across time"
    )
    sba.add_argument("--out", type=Path, default=Path("outputs/sba-credit"))
    verify_sba = commands.add_parser("verify-sba", help="Refit the frozen SBA time-separated study")
    verify_sba.add_argument("directory", type=Path)
    unemployment = commands.add_parser(
        "sba-unemployment", help="Compare SBA models with published unemployment at funding"
    )
    unemployment.add_argument("--out", type=Path, default=Path("outputs/sba-unemployment"))
    verify_unemployment = commands.add_parser(
        "verify-sba-unemployment", help="Recheck BLS release joins and refit both SBA models"
    )
    verify_unemployment.add_argument("directory", type=Path)
    compare = commands.add_parser(
        "benchmark", help="Compare frozen policies at equal review budgets"
    )
    data_arguments(compare, "outputs/benchmark")
    compare.add_argument("--capacities", type=float, nargs="+", default=[0.05, 0.10, 0.20])
    compare.add_argument("--review-cost-usd", type=float, default=5.0)
    check_benchmark = commands.add_parser("verify-benchmark", help="Recompute comparison evidence")
    check_benchmark.add_argument("directory", type=Path)
    early = commands.add_parser("monitor", help="Monitor score drift before current labels mature")
    data_arguments(early, "outputs/monitor")
    early.add_argument(
        "--as-of", type=_calendar_date_argument, required=True, help="Cutoff in YYYY-MM-DD format"
    )
    check = commands.add_parser(
        "verify", help="Check output digests and independently recompute metrics"
    )
    check.add_argument("directory", type=Path)
    check_monitor = commands.add_parser(
        "verify-monitor", help="Check score-monitoring digests and recompute PSI"
    )
    check_monitor.add_argument("directory", type=Path)
    feature_monitor = commands.add_parser(
        "monitor-features",
        help="Compare decision-time input distributions without labels or fitting",
    )
    data_arguments(feature_monitor, "outputs/feature-monitor", outcomes=False)
    feature_monitor.add_argument("--as-of", type=_calendar_date_argument, required=True)
    check_features = commands.add_parser(
        "verify-feature-monitor", help="Rebuild feature-monitor evidence from retained events"
    )
    check_features.add_argument("directory", type=Path)
    feature_quality = commands.add_parser(
        "monitor-feature-quality", help="Diagnose decision-time feature gaps and visible delays"
    )
    data_arguments(feature_quality, "outputs/feature-quality", outcomes=False)
    feature_quality.add_argument("--as-of", type=_calendar_date_argument, required=True)
    check_quality = commands.add_parser(
        "verify-feature-quality", help="Replay feature-coverage diagnostics from input events"
    )
    check_quality.add_argument("directory", type=Path)
    policy_init = commands.add_parser("init-feature-policy", help="Create editable coverage rules")
    policy_init.add_argument("--out", type=Path, required=True)
    policy_check = commands.add_parser(
        "check-feature-quality", help="Check verified feature coverage against explicit rules"
    )
    policy_check.add_argument("directory", type=Path)
    policy_check.add_argument("--policy", type=Path, required=True)
    policy_check.add_argument("--out", type=Path, required=True)
    policy_verify = commands.add_parser(
        "verify-feature-check", help="Rebuild a policy check from retained rules and input events"
    )
    policy_verify.add_argument("directory", type=Path)
    policy_verify.add_argument("--expected-policy-sha256")
    business = commands.add_parser("analyze", help="Run verified SQL cohort and review analysis")
    business.add_argument("report", type=Path)
    business.add_argument("--out", type=Path, default=Path("outputs/analysis"))
    check_business = commands.add_parser("verify-analysis", help="Replay a portable SQL analysis")
    check_business.add_argument("directory", type=Path)
    review_init = commands.add_parser("review-init", help="Create a label-free review workspace")
    review_init.add_argument("analysis", type=Path)
    review_init.add_argument("--db", type=Path, required=True)
    review_event = commands.add_parser("review", help="Record one transactional review action")
    review_event.add_argument("database", type=Path)
    review_event.add_argument("application_id")
    review_event.add_argument("action", choices=("claim", "release", "resolve", "reopen"))
    review_event.add_argument("--actor", required=True)
    review_event.add_argument("--version", type=int, required=True)
    review_event.add_argument("--request-id", required=True)
    review_event.add_argument("--note", default="")
    review_event.add_argument("--evidence", default="")
    review_event.add_argument("--outcome", default="")
    review_check = commands.add_parser("review-status", help="Replay review events and count work")
    review_check.add_argument("database", type=Path)
    review_export = commands.add_parser("review-export", help="Deliver portable review evidence")
    review_export.add_argument("database", type=Path)
    review_export.add_argument("--out", type=Path, required=True)
    review_export.add_argument(
        "--through-event", type=int, help="Last journal event to include (0 for the initial queue)"
    )
    review_export.add_argument("--expected-sha256", help="Trusted digest of the requested delivery")
    review_verify = commands.add_parser("verify-reviews", help="Replay portable review evidence")
    review_verify.add_argument("evidence", type=Path, help="Evidence directory or ZIP file")
    review_verify.add_argument("--expected-sha256", help="Trusted digest saved outside this bundle")
    review_compare = commands.add_parser(
        "compare-reviews", help="Verify two review deliveries and summarize appended actions"
    )
    review_compare.add_argument("baseline", type=Path, help="Earlier evidence directory or ZIP")
    review_compare.add_argument("current", type=Path, help="Later evidence directory or ZIP")
    review_compare.add_argument("--baseline-sha256", help="Trusted digest of the baseline delivery")
    review_compare.add_argument("--current-sha256", help="Trusted digest of the current delivery")
    compare_output = review_compare.add_mutually_exclusive_group()
    compare_output.add_argument(
        "--include-actions",
        action="store_true",
        help="Include newly recorded notes and evidence references",
    )
    compare_output.add_argument(
        "--receipt", action="store_true", help="Output a portable comparison receipt"
    )
    review_compare.add_argument(
        "--check-receipt", type=Path, help="Verify a saved receipt against both deliveries"
    )
    lineage = commands.add_parser(
        "lineage-demo", help="Connect PITBridge sources to credit evaluation"
    )
    lineage.add_argument("--out", type=Path, default=Path("outputs/lineage"))
    lineage.add_argument("--seed", type=int, default=20260927)
    lineage.add_argument("--per-vintage", type=int, default=20)
    check_lineage = commands.add_parser(
        "verify-lineage", help="Replay source features and refit the model"
    )
    check_lineage.add_argument("directory", type=Path)
    web = commands.add_parser("review-web", help="Open the local review workbench or read a ZIP")
    web.add_argument("database", type=Path, nargs="?", help="SQLite workspace to review")
    web.add_argument("--port", type=int, default=8765)
    args = parser.parse_args(argv)
    if args.command == "review-web":
        from creditvintage.workbench import serve

        try:
            if not 0 <= args.port <= 65535:
                raise ValueError("Port must be between 0 and 65535")
            serve(args.database, args.port)
        except (OSError, ValueError) as exc:
            print(str(exc), file=sys.stderr)
            return 2
        return 0

    try:
        if args.command == "init-inputs":
            print(json.dumps(initialize_inputs(args.out), indent=2))
            return 0
        if args.command == "check-inputs":
            diagnosis = check_inputs(args.directory, max_issues=args.max_issues)
            print(json.dumps(diagnosis, indent=2))
            return 0 if diagnosis["status"] == "ready_for_evaluation" else 2
        if args.command == "sba-benchmark":
            sba_result = write_sba_benchmark(args.out)
            print(
                json.dumps(
                    {"out": str(args.out), "test_metrics": sba_result["test_metrics"]}, indent=2
                )
            )
            return 0
        if args.command == "verify-sba":
            print(json.dumps(verify_sba_benchmark(args.directory), indent=2))
            return 0
        if args.command == "sba-unemployment":
            summary = write_unemployment_benchmark(args.out)
            print(
                json.dumps(
                    {"out": str(args.out), "test_metrics": summary["test_metrics"]}, indent=2
                )
            )
            return 0
        if args.command == "verify-sba-unemployment":
            print(json.dumps(verify_unemployment_benchmark(args.directory), indent=2))
            return 0
        if args.command == "card-benchmark":
            summary = write_card_benchmark(args.out)
            print(json.dumps({"out": str(args.out), "results": summary["results"]}, indent=2))
            return 0
        if args.command == "verify-card":
            print(json.dumps(verify_card_benchmark(args.directory), indent=2))
            return 0
        if args.command == "public-benchmark":
            summary = write_public_benchmark(args.out)
            print(json.dumps({"out": str(args.out), **summary["test_metrics"]}, indent=2))
            return 0
        if args.command == "verify-public":
            print(json.dumps(verify_public_benchmark(args.directory), indent=2))
            return 0
        if args.command == "review-export":
            receipt = export_reviews(
                args.database,
                args.out,
                through_event=args.through_event,
                expected_sha256=args.expected_sha256,
            )
            print(json.dumps(receipt, indent=2))
            return 0
        if args.command == "verify-reviews":
            print(
                json.dumps(
                    verify_review_bundle(args.evidence, expected_sha256=args.expected_sha256),
                    indent=2,
                )
            )
            return 0
        if args.command == "compare-reviews":
            delivery_comparison = compare_review_bundles(
                args.baseline,
                args.current,
                baseline_sha256=args.baseline_sha256,
                current_sha256=args.current_sha256,
                include_actions=args.include_actions,
            )
            if args.check_receipt is not None:
                verify_comparison_receipt(args.check_receipt, delivery_comparison)
                delivery_comparison["receipt_verified"] = True
            output = (
                comparison_receipt(delivery_comparison) if args.receipt else delivery_comparison
            )
            print(json.dumps(output, indent=2))
            return 0
        if args.command == "verify-benchmark":
            print(json.dumps(verify_benchmark(args.directory), indent=2))
            return 0
        if args.command == "review-init":
            print(json.dumps(initialize_reviews(args.analysis, args.db), indent=2))
            return 0
        if args.command == "review":
            print(
                json.dumps(
                    record_review(
                        args.database,
                        args.application_id,
                        args.action,
                        args.actor,
                        args.version,
                        args.request_id,
                        note=args.note,
                        evidence=args.evidence,
                        outcome=args.outcome,
                    ),
                    indent=2,
                )
            )
            return 0
        if args.command == "review-status":
            print(json.dumps(review_status(args.database), indent=2))
            return 0
        if args.command == "analyze":
            print(json.dumps(write_analysis(args.report, args.out), indent=2))
            return 0
        if args.command == "verify-analysis":
            print(json.dumps(verify_analysis(args.directory), indent=2))
            return 0
        if args.command == "lineage-demo":
            print(json.dumps(write_demo(args.out, args.seed, args.per_vintage), indent=2))
            return 0
        if args.command == "verify-lineage":
            print(json.dumps(verify_lineage(args.directory), indent=2))
            return 0
        if args.command == "verify":
            print(json.dumps(verify_result(args.directory), indent=2))
            return 0
        if args.command == "verify-monitor":
            print(json.dumps(verify_monitor(args.directory), indent=2))
            return 0
        if args.command == "verify-feature-monitor":
            print(json.dumps(verify_feature_monitor(args.directory), indent=2))
            return 0
        if args.command == "verify-feature-quality":
            print(json.dumps(verify_feature_quality(args.directory), indent=2))
            return 0
        if args.command == "init-feature-policy":
            print(json.dumps(initialize_policy(args.out), indent=2))
            return 0
        if args.command == "check-feature-quality":
            verdict = check_feature_quality(args.directory, args.policy, args.out)
            print(json.dumps({"out": str(args.out), **verdict}, indent=2))
            return 0 if verdict["status"] == "pass" else 3
        if args.command == "verify-feature-check":
            print(
                json.dumps(
                    verify_feature_check(
                        args.directory, expected_policy_sha256=args.expected_policy_sha256
                    ),
                    indent=2,
                )
            )
            return 0
        config = load_config(args.config, seed=args.seed)
        if args.command in {"monitor-features", "monitor-feature-quality"}:
            supplied = (args.applications, args.features)
            if any(path is not None for path in supplied) and not all(
                path is not None for path in supplied
            ):
                raise DataContractError("Supply both application and feature CSV files together")
            if all(path is not None for path in supplied):
                applications, features = load_feature_csvs(*supplied)
                data_kind = "user_supplied"
            else:
                if args.command == "monitor-feature-quality":
                    applications, features = generate_feature_quality(config.seed, args.per_vintage)
                else:
                    applications, features, _ = generate(config.seed, args.per_vintage)
                data_kind = "synthetic"
            if args.command == "monitor-feature-quality":
                quality = monitor_feature_quality(
                    applications, features, args.as_of, config, data_kind=data_kind
                )
                write_feature_quality(quality, args.out)
                print(json.dumps({"out": str(args.out), **quality.summary}, indent=2))
                return 0
            featured = monitor_features(
                applications, features, args.as_of, config, data_kind=data_kind
            )
            write_feature_monitor(featured, args.out)
            print(json.dumps({"out": str(args.out), **featured.summary}, indent=2))
            return 0
        inputs = (args.applications, args.features, args.performance)
        if any(path is not None for path in inputs) and not all(
            path is not None for path in inputs
        ):
            raise DataContractError("Supply all three CSV files together")
        if all(path is not None for path in inputs):
            applications, features, performance = load_csv_bundle(*inputs)
            data_kind = "user_supplied"
        else:
            applications, features, performance = generate(config.seed, args.per_vintage)
            data_kind = "synthetic"
        if args.command == "preflight":
            if args.as_of is None:
                checked = preflight(
                    applications, features, performance, config, data_kind=data_kind
                )
            else:
                checked = preflight_monitor(
                    applications, features, performance, args.as_of, config, data_kind=data_kind
                )
            print(json.dumps(checked, indent=2))
            return 0
        if args.command == "benchmark":
            compared = benchmark(
                applications,
                features,
                performance,
                config,
                data_kind=data_kind,
                capacities=tuple(args.capacities),
                review_cost_usd=args.review_cost_usd,
            )
            write_benchmark(compared, args.out)
            print(json.dumps({"out": str(args.out), **compared.summary["test_metrics"]}, indent=2))
        elif args.command == "monitor":
            monitored = monitor(
                applications,
                features,
                performance,
                args.as_of,
                config,
                data_kind=data_kind,
            )
            write_monitor(monitored, args.out)
            print(json.dumps({"out": str(args.out), **monitored.summary}, indent=2))
        else:
            result = evaluate(
                applications,
                features,
                performance,
                config,
                data_kind=data_kind,
            )
            write_result(result, args.out)
            print(json.dumps({"out": str(args.out), **result.summary["test_metrics"]}, indent=2))
    except (DataContractError, OSError, ValueError) as exc:
        print(f"creditvintage: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
