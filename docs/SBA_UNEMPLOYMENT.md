# SBA funding cohorts with published unemployment

This comparison adds one nationally reported feature to the
[SBA charge-off study](SBA_CREDIT.md). Both models use the same 20,000 training
loans from 2006–2010, 5,000 calibration loans from 2013, and 10,000 test loans
from 2016–2017. The target is recorded charge-off within 24 months of first
disbursement. The added input is the U.S. seasonally adjusted unemployment
rate from the latest archived release available before first disbursement.

## Publication cutoff and provenance

The [frozen input](../src/creditvintage/data/bls_unemployment/releases.csv)
retains 145 observation months from November 2005 through November 2017. Each
row links to its BLS release and records the publication date shown in the
embargo header. The rate comes from the current-month seasonally adjusted
column for the total civilian population in Table A-1. See the
[source and attribution notice](../src/creditvintage/data/bls_unemployment/SOURCE.md).

A release qualifies only when `month_end < released_on < funded_at`. The
funding data have day precision, so the 801 loans funded on a release date
use the preceding release. For example, the September 2013 rate of 7.2%
first qualifies for funding on October 23, after its October 22 release. The
offline output has one lineage row per loan with both dates, the rate and a
direct link to the selected release. All 35,000 loans match a qualifying row.

## Held-out comparison

Both variants fit preprocessing and logistic regression on the training
cohort and fit their isotonic calibrators separately on the 2013 cohort.
The baseline uses the four SBA fields from the original study. The extended
model adds the published rate as a scaled numeric input. The fixed queue
ranks scores with record ID as the tiebreaker.

| Method | AUC ↑ | Average precision ↑ | Brier ↓ | Events in 1,000 slots |
| --- | ---: | ---: | ---: | ---: |
| Logistic baseline | 0.672341 | 0.018470 | 0.009011 | 26 / 89 |
| Logistic with unemployment | 0.673903 | 0.018708 | 0.009105 | 26 / 89 |
| Isotonic baseline | 0.658399 | 0.016661 | 0.008819 | 24 / 89 |
| Isotonic with unemployment | 0.666674 | 0.017088 | 0.008982 | 24 / 89 |

[Compare the review lists](https://dev-belly.github.io/CreditVintage/score-compare/?example=sba-unemployment&slots=1000)
· [中文](https://dev-belly.github.io/CreditVintage/score-compare/?example=sba-unemployment&slots=1000#zh)
· [Download the exact score CSV](https://dev-belly.github.io/CreditVintage/sba-unemployment/predictions.csv).

Logistic AUC falls slightly in 2016 and rises in 2017. The pooled AUC change
is +0.00156, with a paired 95% funding-month bootstrap interval of
−0.00313 to +0.00601. The logistic Brier score rises by 0.0000934, with an
interval of +0.0000663 to +0.000122, indicating less accurate probabilities
on this sample. Both variants capture 26 of the 89 events at the same review
budget. The intervals use 300 paired resamples of the 24 held-out funding
months and condition on the fitted models and frozen cohorts.

The timing check applies to the national BLS input at first disbursement.
The SBA approval inputs and outcomes still come from the final retrospective
snapshot. The observed differences describe these funding cohorts and a
single national series.

## Refit from the source checkout

Use Python 3.12 or newer in a virtual environment. Install from the current
source checkout, then both commands run offline.

```text
python -m pip install .
creditvintage sba-unemployment --out outputs/sba-unemployment
creditvintage verify-sba-unemployment outputs/sba-unemployment
```

Use a fresh destination for each run. `summary.json` retains pooled and
year-by-year metrics, paired intervals, fit parameters and coverage counts.
`feature_lineage.csv` traces all loans and `predictions.csv` holds four scores
per test loan. `evidence.zip` contains both frozen inputs, the results and the
SHA-256 manifest. To verify a received copy, extract the ZIP into a directory,
place the original `evidence.zip` beside the extracted files in that directory,
and run `verify-sba-unemployment` on it. The verifier rebuilds the lineage
and refits the models from the two frozen inputs, then checks the retained
results and archive.
