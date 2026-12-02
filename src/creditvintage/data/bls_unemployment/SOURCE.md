# U.S. unemployment as printed in monthly releases

The **U.S. Bureau of Labor Statistics** publishes the HTML and text releases
in its [Employment Situation archive](https://www.bls.gov/bls/news-release/empsit.htm).
`releases.csv` retains 145 observation months
from November 2005 through November 2017. Each row links directly to its own
release and retains the embargo date printed in its header, in U.S. Eastern
calendar dates.

The value, in percentage points, is the national seasonally adjusted
unemployment rate (CPS series LNS14000000). It is the current-month
seasonally adjusted column on the **Unemployment rate** row for the total
civilian population in Table A-1. The CSV retains the value printed in the
release for that observation month. `month_end` is the end of the reference
month used as a calendar boundary for the join.

An example is [September 2013](https://www.bls.gov/news.release/archives/empsit_10222013.htm).
Table A-1 shows 7.2 percent, with the release embargoed until October 22.
A loan dated October 22 still uses the preceding release because the loan
source has no time of day.

BLS makes its published data public domain unless otherwise indicated.
See the [BLS copyright and attribution notice](https://www.bls.gov/opub/copyright-information.htm).
The license identifier for this series is **LicenseRef-US-Government-Works**.
