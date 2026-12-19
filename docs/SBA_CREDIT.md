# Observed SBA loans across funding cohorts

This is **retrospective funding-cohort validation**, using real reported dates
and a native outcome. It complements the synthetic event-time pipeline and
static UCI experiments. The approval features come from the final SBA
snapshot, which lacks their first-publication times and historical revisions.
The [unemployment comparison](SBA_UNEMPLOYMENT.md) adds a macroeconomic
feature with its own dated BLS releases to these same cohorts.

[Public report](https://dev-belly.github.io/CreditVintage/sba-credit/) ·
[Frozen source and license](../src/creditvintage/data/sba_credit/SOURCE.md) ·
[Protocol](../src/creditvintage/data/sba_credit/protocol.json) ·
[Conversion audit](../src/creditvintage/data/sba_credit/audit.json).

## Run the installed release

Python 3.12+ in a virtual environment; installation needs internet. Evaluation
and refitting then work offline, without PITBridge or a source checkout.

```text
python -m pip install https://github.com/dev-belly/CreditVintage/releases/download/v0.9.0/creditvintage_research-0.9.0-py3-none-any.whl
python -m creditvintage sba-benchmark --out outputs/sba-credit
python -m creditvintage verify-sba outputs/sba-credit
```

Open `outputs/sba-credit/index.html`. Verification returns `status: verified`,
`refitted: true`, 35,000 source / 10,000 test records, **89 recorded test events**
and zero repeated borrower group keys. Exit 0 means execution/verification
succeeded; exit 2 means invalid input, evidence or output. Choose a new output
directory on repeat; prior evidence is never overwritten.

### Verify the published evidence

Save the public evidence ZIP as `sba-evidence/evidence.zip` in a new
`sba-evidence` directory. Run both commands from its parent directory with
the installed release. [Download evidence.zip](https://dev-belly.github.io/CreditVintage/sba-credit/evidence.zip).

```text
python -m zipfile -e sba-evidence/evidence.zip sba-evidence
python -m creditvintage verify-sba sba-evidence
```

Keep the original archive next to the extracted `manifest.json`. The verifier
checks both when it refits the models.

To practice the same fixed-budget calculations in SQL, use the current
checkout's [SQLite exercise](SBA_REVIEW_SQL.md). It checks all nine policy rows
and all 3,000 queue members after full evidence verification; the example
files are separate from the published wheel's installed commands.

## Source conversion before modeling

The official [SBA catalogue](https://data.sba.gov/dataset/7a-504-foia) lists
quarterly FOIA files and U.S. Government Works licensing. This study pins the
2026-06-30 files for FY2000–2009 and FY2010–2019, totaling **1,236,084 logical
records**. Original file and dictionary SHA256 values are in the source notice.

Eligibility requires valid approval/funding/outcome dates, usable recorded
status, a mature 24-calendar-month horizon, finite approval amounts and usable
recorded grouping fields. Unknown CHGOFF dates are excluded, not assigned zero.
Missing initial rates remain missing. The audit counts every exclusion and
retains eligible sizes before and after recorded-identity grouping.

Normalize recorded borrower name/state/ZIP, then hash the combined key. Retain
the earliest eligible loan per key across all three windows; break date ties
by original record ID. Per stage, take the lowest SHA256 of original-file digest
and logical row ordinal. Labels never enter sampling priority. This fixed
protocol retains 35,000 rows without outcome balancing. Grouping is heuristic:
name/address changes can evade matching; normalization can merge distinct firms.
The exported key is pseudonymous, linkable to the public original, not anonymous.

| Stage | Funding dates | Loans | 24-month events | Missing initial rate | Latest horizon |
| --- | --- | ---: | ---: | ---: | --- |
| Train | 2006-01-05–2010-12-30 | 20,000 | 816 (4.08%) | 15,250 | 2012-12-30 |
| Calibration | 2013-01-01–2013-12-31 | 5,000 | 42 (0.84%) | 15 | 2015-12-31 |
| Test | 2016-01-01–2017-12-31 | 10,000 | 89 (0.89%) | 0 | 2019-12-31 |

Training outcomes mature before calibration funding, and calibration outcomes
mature before test funding. Gaps are **calendar periods**, not a fixed number
of rows as in `TimeSeriesSplit(gap=...)`. Both event rates and missing-rate
coverage change substantially; do not describe the cohorts as exchangeable.

### Rebuild the exact sample from originals

From the source checkout after installing the project:

```text
python scripts/prepare_sba.py --source-dir sba-raw --download --out outputs/sba-rebuilt --verify-frozen
```

The optional download is about **574 MB**. Existing originals are reused only
when their hashes match. The converter scans both complete CSVs twice, checks
logical record counts, derives group membership and hash priorities, and
compares canonical decompressed CSV bytes, protocol and audit to the frozen
resources. Wrong snapshots fail before output creation. A changed official
file requires a reviewed dataset/protocol revision; never silently update pins.

## Target and model protocol

The target is **recorded SBA charge-off within 24 calendar months of first
disbursement**, inclusive of the anniversary, with leap-day month-end clamping.
A later lifetime charge-off is zero for this horizon. EXEMPT is the source's
disclosure status; absence of a recorded date is not independent adjudication
that no default occurred. This is neither 180-day delinquency nor UCI's native
classification. No monetary savings or recoveries are estimated.

Only four approval inputs enter modeling:

- `log1p(gross approval USD)`;
- SBA guaranteed share of approval;
- initial interest rate percent;
- approval processing method.

Training-only median imputation with missing indicators, standard scaling and
one-hot encoding handle these fields. Unseen categories are ignored. The final
status, current term, charge-off/paid dates and amounts, borrower keys, dates,
stage IDs, business age, jobs and collateral are excluded from predictors.

Logistic regression uses C=1, lbfgs, max_iter=2,000, no class weighting and no
hyperparameter search. The constant baseline uses training event rate. Isotonic
calibration fits **only the 2013 calibration labels**, on raw probabilities
rounded to six decimals; published probabilities have ten decimals. Missingness
and transformation parameters, coefficients and isotonic thresholds remain in
`summary.json`. Test outcomes never fit or select transformations or models.

## Retain all results

| Method | Test AUC ↑ | AP ↑ | Brier ↓ | Events in 1,000 review slots |
| --- | ---: | ---: | ---: | ---: |
| Constant train rate | 0.500000 | 0.008900 | 0.009838 | 7 / 89 |
| Logistic | 0.672341 | 0.018470 | 0.009011 | 26 / 89 |
| Isotonic | 0.658399 | 0.016661 | 0.008819 | 24 / 89 |

Calibration improves Brier and reduces AUC/AP. At 1,000 slots, it captures two
fewer events under the saved score-and-ID ordering.
The logistic 10% queue captures **29.21%** of recorded events at **2.60%**
precision. This is descriptive historical concentration, not a prevented-loss
estimate or an operational lending rule. Constant-score ties use record ID,
so that method's queue is an arbitrary ordering.

There are only **89 held-out events**. AUC's paired funding-month bootstrap
95% interval is **0.6246–0.7175** for logistic regression. All three methods use
the same 300 resampled sets of the 24 test months; all 900 rows are retained.
One-class replicates keep counts and Brier; unavailable AUC/AP have explicit
nulls and per-metric valid counts. Intervals condition on this sample and
these fitted models; they do not cover source revisions, training uncertainty,
hyperparameter selection or broader populations. Both test years remain visible.

### Compare against the calibration rate

How much better is the calibrated model than giving every loan the same
probability from a more recent cohort? Use the 2013 calibration rate of
42 / 5,000 (0.84%). Those outcomes matured before any of the test loans
were funded. This is a **post-hoc sensitivity check**. It leaves the frozen
training-rate benchmark, predictions and review queues unchanged.

| Test Brier score or difference | Value |
| --- | ---: |
| Constant 2013 rate | 0.008821040 |
| Isotonic | 0.008818629 |
| Isotonic minus constant 2013 rate | −0.000002411 |
| Paired 95% interval by funding month | [−0.000049270, +0.000046385] |

The isotonic fit beats raw Logistic on this loss, but its advantage over the
updated constant is small and the interval spans zero. A single rate cannot
prioritize one loan over another. Evaluate the review queue separately.

The [notebook](../examples/sba_review_budget.ipynb) recomputes the point
estimate from individual predictions. To check the interval, put the
[published evidence ZIP](https://dev-belly.github.io/CreditVintage/sba-credit/evidence.zip)
in the working directory as `evidence.zip` and run the following with Python
3.12. Each resample uses the **same** repeated months for both losses. Only
the event and record counts are needed for the constant loss. The 2013 rate
stays fixed across all 300 draws, so this interval describes test-month
variation conditional on the fitted scores and the chosen baseline.

```python
import csv
import json
from io import TextIOWrapper
from statistics import quantiles
from zipfile import ZipFile

with ZipFile("evidence.zip") as bundle:
    summary = json.loads(bundle.read("summary.json"))
    with TextIOWrapper(bundle.open("bootstrap.csv"), encoding="utf-8") as stream:
        draws = [r for r in csv.DictReader(stream) if r["method"] == "isotonic"]

cal = summary["cohorts"]["calibration"]
p = cal["events"] / cal["records"]

def constant_brier(events, n):
    return (events * (1 - p)**2 + (n - events) * p**2) / n

test = summary["cohorts"]["test"]
baseline = constant_brier(test["events"], test["records"])
delta = summary["test_metrics"]["isotonic"]["brier"] - baseline
paired = [float(r["brier"]) - constant_brier(int(r["events"]), int(r["records"]))
          for r in draws]
assert len(paired) == summary["bootstrap"]["requested_replicates"] == 300
q = quantiles(paired, n=40, method="inclusive")
print(f"Rate {p:.2%}  Brier {baseline:.9f}  Difference {delta:+.9f}")
print(f"Paired 95% interval [{q[0]:+.9f}, {q[-1]:+.9f}]")
```

### Ties at the review cutoff

The reference review lists use descending score and ascending record ID. When the final
slots cut through a group of equal scores, the chosen ordering can change the
number of recorded events captured at the same budget.

| Review slots | Logistic reported | Logistic possible | Isotonic reported | Isotonic possible |
| ---: | ---: | ---: | ---: | ---: |
| 500 | 14 | 14–15 | 17 | 0–24 |
| 1,000 | 26 | 26 | 24 | 24–38 |
| 2,000 | 38 | 38 | 37 | 24–38 |

The counts refer to 89 recorded events in the same 10,000 held-out loans. At
1,000 slots, 916 loans rank above the isotonic cutoff and contain 24 events.
Another 1,173 loans have the cutoff score, including 14 events. Only 84 of
those loans enter the list. The saved ID order includes zero of the tied
events. Other tie orders can include anywhere from zero to all 14.

For a cutoff group of size `g` with `e` observed events and `k` slots left, the
group contributes between `max(0, k - (g - e))` and `min(k, e)` events. Add
the events with strictly higher scores to both ends. These bounds enumerate
score-consistent selections on the held-out cohort using observed outcomes.
The browser comparator recalculates them as the budget changes and exports
the counts in `cutoffAudit`, alongside the actual ranked record IDs.

### Break calibrated ties with the original score

Isotonic calibration can assign equal probabilities to loans with different
raw scores. For the frozen SBA predictions, sort by calibrated probability,
then raw Logistic probability, then record ID. This uses the raw score only
within a calibrated tie and reproduces the full 10,000-loan Logistic ranking.
The calibrated Brier score stays **0.008819** because the probabilities stay
the same. [scikit-learn's calibration guide](https://scikit-learn.org/stable/modules/calibration.html).

| Review slots | Isotonic with ID ties | Isotonic with raw score then ID | Shared with Logistic after using raw score |
| ---: | ---: | ---: | ---: |
| 500 | 17 | 14 | 500 |
| 1,000 | 24 | 26 | 1,000 |
| 2,000 | 37 | 38 | 2,000 |

The experiment holds the same scores, outcomes and cohort fixed. In the
comparator, choose **Higher Raw Logistic, then record ID** for isotonic ties.
Share links and saved JSON keep that rule so the ordered queue can be reproduced.
[Open the 1,000-slot experiment](https://dev-belly.github.io/CreditVintage/score-compare/?example=sba&slots=1000&b-ties=score-a) · [中文](https://dev-belly.github.io/CreditVintage/score-compare/?example=sba&slots=1000&b-ties=score-a#zh) · [Notebook](../examples/sba_review_budget.ipynb).

## Portable evidence and verifier

The complete bundle contains frozen source/protocol/audit/license notice,
10,000 test predictions, nine same-budget policy rows, 3,000 outcome-free
queue rows, six year/method rows, 900 bootstrap rows, summary and HTML.
`manifest.json` binds every file; `evidence.zip` contains the same inventory.

`verify-sba` checks frozen bytes and numerical versions, refits the models,
recomputes outputs and checks score/order/count contracts, HTML and ZIP bytes.
Predictions use absolute tolerance 1e-8; summary/derived metrics use 1e-6 for
small OS/library fit differences. Identities, counts, source and protocol are
exact. From v0.8.1, oversized numeric claims and malformed ZIP streams return
exit 2 with a diagnostic and leave the evidence untouched. Valid 0.8.0 bundles
remain compatible. This verifies internal consistency, not source truth or independent use.
The release gate also rejects a false AUC after its file hash is recomputed.
Linux-built evidence is replayed on Windows/Python 3.12 and Ubuntu/Python 3.13.

An [actual-run feedback form](https://github.com/dev-belly/CreditVintage/issues/new?template=sba_reproduction.yml)
asks for version, environment, exact commands, observed result and obstacles.
Providing the form and running CI do not establish independent adoption.

## Relationship to established tools

The [scikit-learn leakage guide](https://scikit-learn.org/1.8/common_pitfalls.html#data-leakage)
recommends splitting before learning preprocessing and using pipelines.
The [TimeSeriesSplit documentation](https://scikit-learn.org/1.8/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)
describes time-ordered splits and a sample-count gap. This implementation uses
real calendar maturity gaps and separate calibration, preserving these
principles without pretending a row gap is a 24-month waiting period.

This is a fixed research case. The synthetic event pipeline demonstrates
publication and revision handling. The [unemployment comparison](SBA_UNEMPLOYMENT.md)
uses observed publication dates for its national macroeconomic series. A
historical audit of the individual SBA approval fields would require their
own first-publication and revision records.
