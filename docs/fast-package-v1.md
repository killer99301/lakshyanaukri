# Fast Package v1: one prepared text, one Smart intake save

A prepared recruitment package is pasted into Smart intake as **Research**, with **Prepared by AI or a person** and **Use prepared text without AI** ticked. Code reads it (no AI request). Values that pass the package checks (C7) start ticked; everything else stays for the reviewer, with its reason.

Optionally, add the official notice as a second source:
- kind **Official notification**, text pasted, with its address and an "I copied this myself" note;
- tick **Keep as evidence only**.

It's kept with the job (text, fingerprint, address), and its address becomes the notification link. Its text is **not** read again.

## Format

```
<Title line>

Basic Information
Organisation: <name>
Advertisement No.: <as printed>

Important Dates
Online Application Starts: 20 Nov 2026
Last Date to Apply: 10 Dec 2026
Last Date for Fee Payment: 10 Dec 2026

Vacancy table:
| Post | SC | ST | OBC | EWS | UR | Total |
| <Post A> | 0 | 0 | 0 | 0 | 2 | 2 |
| <Post B> | 2 | 1 | 1 | 1 | 9 | 14 |
| Total | 2 | 1 | 1 | 1 | 11 | 16 |

Post-wise age limit
Name of Post | Age Limit
1. <Post A> 27-37 years
2. <Post B> 26-36 years

Eligibility
Qualification (All posts): <common qualification>; <second item>
Qualification (<Post A>): <only for this post>
Experience (<Post A>): <as written>
Experience (<Post B>): <as written>
   — or a table —
| Post | Qualification | Experience |
| <Post A> | <…>; <…> | <…> |

Fees and Pay
Application Fee: General/EWS/OBC Rs. 750, SC/ST/PwBD Nil, Women Exempted
Pay Scale (<Post A>): <as printed>
Pay Scale (<Post B>): <as printed>

Selection Process
Online Written Test:
Interview:

How to Apply
1. …
2. …

Listing Qualification: Graduate          (10th Pass | 12th Pass | ITI | Diploma | Graduate | Post Graduate)
Listing Category: Banking                (Government | SSC | Banking | Railway | Defence | Teaching | State PSC | Courts | PSU | University | Research)
Listing Location: All India
Short Description: <at most 300 characters>

Important Links
Official Website: <url>
Apply Online: <label> | <url>
```

## Rules

1. **Vacancies.**
   - Give the vacancy table, with post names written exactly as in the eligibility and age lines.
   - Don't also write a separate "Total Vacancies" line or a category split. The total is calculated from the table; if a total is written and disagrees, neither is ticked.
   - A single-post job without a table may write `Total Vacancies: 60 (SC-9, ST-4, …)`.
2. **Ages that differ by post** go in the post-wise age table. One `Age Limit:` line is for one age that applies to every post.
3. **Notes.** Private notes go at the top under "Notes for review (private, not for publication)". Don't use field labels (Selection:, Qualification:, Category:) inside notes.
4. **Facts only.**
   - Write only what the evidence states. Leave a section out when it's unknown.
   - Missing details stay visible in the publication review.
5. **Updates to a live job** use LN Update v1 (`docs/ln-update-v1-gpt-instructions.md`), not this format:
   - keep the `Source:` line short;
   - write `Notice number: None` when the notice's own file number is not the job's.
6. **Never paste an official notice as a source to be read** next to a package. Keep it as evidence only.
