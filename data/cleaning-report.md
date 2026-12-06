# Sahulat Data Quality Report

Generated: 2026-12-06T09:16:24.922Z

## Canonical dataset

| Collection | Source file | Original rows | Unique IDs | Missing fields |
|---|---|---:|---:|---:|
| customers | clean/customers.csv | 1200 | 1200 | 0 |
| services | clean/services.csv | 17 | 17 | 0 |
| providers | clean/providers.csv | 180 | 180 | 0 |
| bookings | clean/bookings.csv | 8073 | 8073 | 0 |
| payments | clean/payments.csv | 5088 | 5088 | 0 |
| reviews | clean/reviews.csv | 2274 | 2274 | 0 |
| provider_availability | clean/provider_availability.csv | 3166 | null | 0 |

## Relationships

| Reference | Orphan records |
|---|---:|
| bookings.customer_id -> customers.customer_id | 0 |
| bookings.provider_id -> providers.provider_id | 0 |
| bookings.service_id -> services.service_id | 0 |
| providers.service_id -> services.service_id | 0 |
| payments.booking_id -> bookings.booking_id | 0 |
| reviews.booking_id -> bookings.booking_id | 0 |
| provider_availability.provider_id -> providers.provider_id | 0 |

## Provider enrichment reconciliation

- providers.csv: 180 records; providers.json: 180 records.
- ID mismatches: 0; service-name mismatches: 0; category mismatches: 0; price mismatches: 0.
- Reconciliation: matched; JSON enrichment agrees with services.csv.

## Canonical field ranges and categories

### customers

- gender values: F, M
- city values: Karachi
- signup_date (date): 2025-01-01T00:00:00.000Z to 2026-06-25T00:00:00.000Z
- preferred_language values: English, Roman Urdu, Urdu

### services

- category values: Bills & Top-ups, Education, Health, Home Services
- service_name values: AC Repair, Carpenter, Coding Class, Deep Cleaning, Dental Check-up, Electrician, Electricity Bill, Gas Bill, GP Consultation, Home Tutor (Math), Internet Bill, Lab Test at Home, Mobile Top-up, Pest Control, Physiotherapy Session, Plumber, Quran Tutor
- min_price_pkr (number): 100 to 4000
- max_price_pkr (number): 2000 to 25000

### providers

- category values: Bills & Top-ups, Education, Health, Home Services
- rating_avg (number): 3.21 to 4.94
- years_experience (integer): 1 to 18
- verified values: False, True
- joined_date (date): 2025-01-03T00:00:00.000Z to 2026-02-02T00:00:00.000Z

### bookings

- area values: Clifton, DHA, FB Area, Gulistan-e-Johar, Gulshan-e-Iqbal, Korangi, Lyari, Malir, Nazimabad, North Nazimabad, PECHS, Saddar
- booked_at (datetime): 2025-01-01T08:45:00.000Z to 2026-12-01T20:45:00.000Z
- scheduled_for (date): 2025-01-01T00:00:00.000Z to 2026-12-05T00:00:00.000Z
- status values: Cancelled, Completed, In Progress, No-show, Pending
- quoted_price_pkr (number): 100 to 24940
- channel values: AI Assistant, App, Web

### payments

- method values: Card, Cash on Service, Easypaisa, JazzCash, Raast, Sahulat Wallet
- amount_pkr (number): 100 to 113550
- paid_at (datetime): 2025-01-01T10:45:00.000Z to 2026-12-03T15:00:00.000Z
- is_flagged_fraud values: 0, 1

### reviews

- rating (number): 1 to 5
- reviewed_at (datetime): 2025-01-04T00:00:00.000Z to 2026-12-06T00:00:00.000Z

### provider_availability

- date (date): 2026-12-06T00:00:00.000Z to 2026-12-12T00:00:00.000Z
- slot values: 09:00, 11:00, 13:00, 15:00, 17:00, 19:00

## Workbook inspection

- clean/customer_requests.xlsx: 40 records, 6 columns (Customer Name, Email, Booking ID, Subject, Message, Date). Inspected as a support-request workbook; not a profile or transactional import source.
- clean/bookings_lookup.xlsx: 60 records, 12 columns (booking_id, customer_id, provider_id, service_id, area, booked_at, scheduled_for, status, quoted_price_pkr, channel, service_name, refund_eligible). Inspected as a booking lookup workbook; canonical booking data remains bookings.csv.

## Messy dataset cleaning

| Dataset | Original rows | Cleaned rows | Rejected rows | Duplicate rows | Corrections |
|---|---:|---:|---:|---:|---:|
| customers_messy | 1225 | 1200 | 25 | 25 | 72 |
| bookings_messy | 8133 | 7873 | 260 | 60 | 8157 |
| payments_messy | 5088 | 5088 | 0 | 0 | 10256 |

## Finding and correction ledger

Every corrected field and rejected row is retained in `cleaning-report.json`; rejected source rows are also written under `data/cleaned-messy/rejected/`.

### customers_messy

- Original rows: 1225
- Cleaned rows: 1200
- Rejected rows: 25
- Duplicate records: 25
- Field corrections: 72
- Warnings requiring review: 42 (details in JSON)
- C00322 · city: "KHI" → "Karachi" (conflicting_duplicate_resolved_using_clean_canonical_record)
- C00221 · area: " Malir " → "Malir" (conflicting_duplicate_resolved_using_clean_canonical_record)
- C00684 · email: "" → "fahad.memon684@example.pk" (conflicting_duplicate_resolved_using_clean_canonical_record)
- C00665 · email: "" → "danish.khan665@example.pk" (conflicting_duplicate_resolved_using_clean_canonical_record)
- C01153 · area: " Clifton " → "Clifton" (trim_leading_trailing_whitespace)
- C00421 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00147 · area: " PECHS " → "PECHS" (trim_leading_trailing_whitespace)
- C01157 · area: "lyari" → "Lyari" (canonicalize_karachi_area)
- C00960 · area: " PECHS " → "PECHS" (trim_leading_trailing_whitespace)
- C00192 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00685 · area: " North Nazimabad " → "North Nazimabad" (trim_leading_trailing_whitespace)
- C00402 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00660 · area: "LYARI" → "Lyari" (canonicalize_karachi_area)
- C00519 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C01030 · area: " Malir " → "Malir" (trim_leading_trailing_whitespace)
- C01065 · area: "MALIR" → "Malir" (canonicalize_karachi_area)
- C00249 · area: " Lyari " → "Lyari" (trim_leading_trailing_whitespace)
- C00138 · area: " North Nazimabad " → "North Nazimabad" (trim_leading_trailing_whitespace)
- C00693 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00359 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00466 · area: "dha" → "DHA" (canonicalize_karachi_area)
- C01144 · area: "pechs" → "PECHS" (canonicalize_karachi_area)
- C00738 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C01037 · area: "clifton" → "Clifton" (canonicalize_karachi_area)
- C00652 · area: "clifton" → "Clifton" (canonicalize_karachi_area)
- C00902 · area: "Gulshan e Iqbal" → "Gulshan-e-Iqbal" (canonicalize_karachi_area)
- C00655 · area: "CLIFTON" → "Clifton" (canonicalize_karachi_area)
- C00694 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00903 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00986 · area: "dha" → "DHA" (canonicalize_karachi_area)
- C01174 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00629 · area: "NAZIMABAD" → "Nazimabad" (canonicalize_karachi_area)
- C00923 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00334 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00733 · area: "Gulistan e Johar" → "Gulistan-e-Johar" (canonicalize_karachi_area)
- C00650 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00068 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00581 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C01078 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C01141 · area: "GULISTAN-E-JOHAR" → "Gulistan-e-Johar" (canonicalize_karachi_area)
- C00294 · area: "nazimabad" → "Nazimabad" (canonicalize_karachi_area)
- C00497 · area: "pechs" → "PECHS" (canonicalize_karachi_area)
- C00048 · area: "saddar" → "Saddar" (canonicalize_karachi_area)
- C00234 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00772 · area: " DHA " → "DHA" (trim_leading_trailing_whitespace)
- C00420 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00962 · area: "gulistan-e-johar" → "Gulistan-e-Johar" (canonicalize_karachi_area)
- C01076 · area: " North Nazimabad " → "North Nazimabad" (trim_leading_trailing_whitespace)
- C00944 · area: "korangi" → "Korangi" (canonicalize_karachi_area)
- C00285 · area: "SADDAR" → "Saddar" (canonicalize_karachi_area)
- C00368 · area: " Gulistan-e-Johar " → "Gulistan-e-Johar" (trim_leading_trailing_whitespace)
- C00552 · area: "saddar" → "Saddar" (canonicalize_karachi_area)
- C00760 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00750 · area: "gulistan-e-johar" → "Gulistan-e-Johar" (canonicalize_karachi_area)
- C00499 · area: "malir" → "Malir" (canonicalize_karachi_area)
- C00734 · area: " Lyari " → "Lyari" (trim_leading_trailing_whitespace)
- C00406 · area: "pechs" → "PECHS" (canonicalize_karachi_area)
- C01024 · area: " North Nazimabad " → "North Nazimabad" (trim_leading_trailing_whitespace)
- C01140 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00111 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00414 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00280 · area: " Lyari " → "Lyari" (trim_leading_trailing_whitespace)
- C00705 · area: " Lyari " → "Lyari" (trim_leading_trailing_whitespace)
- C00162 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C01071 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00165 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00883 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00314 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C01002 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00140 · city: "KHI" → "Karachi" (city_alias_khi_to_karachi)
- C00062 · area: "GULSHAN-E-IQBAL" → "Gulshan-e-Iqbal" (canonicalize_karachi_area)
- C00669 · area: " Nazimabad " → "Nazimabad" (trim_leading_trailing_whitespace)
- Rejected C00322: duplicate_customer_id
- Rejected C00637: duplicate_customer_id
- Rejected C00229: duplicate_customer_id
- Rejected C00307: duplicate_customer_id
- Rejected C01034: duplicate_customer_id
- Rejected C00190: duplicate_customer_id
- Rejected C01044: duplicate_customer_id
- Rejected C00191: duplicate_customer_id
- Rejected C00221: duplicate_customer_id, conflicting_duplicate_resolved_deterministically
- Rejected C01007: duplicate_customer_id
- Rejected C00336: duplicate_customer_id
- Rejected C00569: duplicate_customer_id
- Rejected C00315: duplicate_customer_id
- Rejected C00538: duplicate_customer_id
- Rejected C00240: duplicate_customer_id
- Rejected C00818: duplicate_customer_id
- Rejected C01084: duplicate_customer_id
- Rejected C01093: duplicate_customer_id
- Rejected C00481: duplicate_customer_id
- Rejected C00839: duplicate_customer_id
- Rejected C00136: duplicate_customer_id
- Rejected C00684: duplicate_customer_id
- Rejected C01147: duplicate_customer_id
- Rejected C00665: duplicate_customer_id
- Rejected C00284: duplicate_customer_id

### bookings_messy

- Original rows: 8133
- Cleaned rows: 7873
- Rejected rows: 260
- Duplicate records: 60
- Field corrections: 8157
- Finding · mixed_slash_date_format_normalized: 402
- Finding · missing_quoted_price_pkr: 149
- Finding · orphan_customer_id: 26
- Finding · booking_status_case_normalized: 81
- Finding · negative_quoted_price_pkr: 20
- Finding · extreme_quoted_price_pkr_over_100000: 10
- B003411 · quoted_price_pkr: "" → "1220" (conflicting_duplicate_resolved_using_clean_canonical_record)
- B000958 · booked_at: "08/04/2025 20:00" → "2025-04-08 20:00:00" (conflicting_duplicate_resolved_using_clean_canonical_record)
- B003814 · customer_id: "C99999" → "C00697" (conflicting_duplicate_resolved_using_clean_canonical_record)
- B006743 · booked_at: "03/08/2026 21:00" → "2026-08-03 21:00:00" (conflicting_duplicate_resolved_using_clean_canonical_record)
- B000637 · status: "cancelled" → "Cancelled" (conflicting_duplicate_resolved_using_clean_canonical_record)
- B001911 · booked_at: "2025-06-17 12:45:00" → "2025-06-17T12:45:00Z" (normalize_mixed_date_format_to_iso)
- B004429 · booked_at: "2026-01-24 17:00:00" → "2026-01-24T17:00:00Z" (normalize_mixed_date_format_to_iso)
- B001376 · booked_at: "2025-05-13 18:45:00" → "2025-05-13T18:45:00Z" (normalize_mixed_date_format_to_iso)
- B000954 · booked_at: "2025-04-08 21:00:00" → "2025-04-08T21:00:00Z" (normalize_mixed_date_format_to_iso)
- B007811 · booked_at: "2026-11-02 19:00:00" → "2026-11-02T19:00:00Z" (normalize_mixed_date_format_to_iso)
- B006446 · booked_at: "2026-07-15 15:30:00" → "2026-07-15T15:30:00Z" (normalize_mixed_date_format_to_iso)
- B002795 · booked_at: "16/08/2025 19:00" → "2025-08-16T19:00:00Z" (normalize_mixed_date_format_to_iso)
- B005768 · booked_at: "2026-05-31 16:45:00" → "2026-05-31T16:45:00Z" (normalize_mixed_date_format_to_iso)
- B001797 · booked_at: "2025-06-11 16:15:00" → "2025-06-11T16:15:00Z" (normalize_mixed_date_format_to_iso)
- B005923 · booked_at: "2026-06-09 12:45:00" → "2026-06-09T12:45:00Z" (normalize_mixed_date_format_to_iso)
- B007907 · booked_at: "2026-11-13 17:30:00" → "2026-11-13T17:30:00Z" (normalize_mixed_date_format_to_iso)
- B002210 · booked_at: "2025-07-08 10:45:00" → "2025-07-08T10:45:00Z" (normalize_mixed_date_format_to_iso)
- B006207 · booked_at: "2026-06-28 10:45:00" → "2026-06-28T10:45:00Z" (normalize_mixed_date_format_to_iso)
- B003369 · booked_at: "2025-10-03 12:15:00" → "2025-10-03T12:15:00Z" (normalize_mixed_date_format_to_iso)
- B004194 · booked_at: "2025-12-30 16:45:00" → "2025-12-30T16:45:00Z" (normalize_mixed_date_format_to_iso)
- B006798 · booked_at: "2026-08-06 21:45:00" → "2026-08-06T21:45:00Z" (normalize_mixed_date_format_to_iso)
- B006297 · booked_at: "2026-07-05 20:45:00" → "2026-07-05T20:45:00Z" (normalize_mixed_date_format_to_iso)
- B001645 · booked_at: "2025-05-31 21:45:00" → "2025-05-31T21:45:00Z" (normalize_mixed_date_format_to_iso)
- B001932 · booked_at: "19/06/2025 21:30" → "2025-06-19T21:30:00Z" (normalize_mixed_date_format_to_iso)
- B004546 · booked_at: "2026-02-06 18:00:00" → "2026-02-06T18:00:00Z" (normalize_mixed_date_format_to_iso)
- B005911 · booked_at: "2026-06-08 11:15:00" → "2026-06-08T11:15:00Z" (normalize_mixed_date_format_to_iso)
- B005521 · booked_at: "2026-05-14 11:15:00" → "2026-05-14T11:15:00Z" (normalize_mixed_date_format_to_iso)
- B007448 · booked_at: "2026-09-27 13:45:00" → "2026-09-27T13:45:00Z" (normalize_mixed_date_format_to_iso)
- B004421 · booked_at: "2026-01-24 09:45:00" → "2026-01-24T09:45:00Z" (normalize_mixed_date_format_to_iso)
- B002605 · booked_at: "04/08/2025 21:15" → "2025-08-04T21:15:00Z" (normalize_mixed_date_format_to_iso)
- B004547 · booked_at: "2026-02-06 18:30:00" → "2026-02-06T18:30:00Z" (normalize_mixed_date_format_to_iso)
- B001563 · booked_at: "2025-05-26 11:00:00" → "2025-05-26T11:00:00Z" (normalize_mixed_date_format_to_iso)
- B006554 · booked_at: "2026-07-22 10:45:00" → "2026-07-22T10:45:00Z" (normalize_mixed_date_format_to_iso)
- B003407 · booked_at: "2025-10-06 16:15:00" → "2025-10-06T16:15:00Z" (normalize_mixed_date_format_to_iso)
- B005594 · booked_at: "2026-05-19 20:15:00" → "2026-05-19T20:15:00Z" (normalize_mixed_date_format_to_iso)
- B005518 · booked_at: "2026-05-14 15:15:00" → "2026-05-14T15:15:00Z" (normalize_mixed_date_format_to_iso)
- B003397 · booked_at: "2025-10-05 14:45:00" → "2025-10-05T14:45:00Z" (normalize_mixed_date_format_to_iso)
- B006322 · booked_at: "2026-07-08 20:00:00" → "2026-07-08T20:00:00Z" (normalize_mixed_date_format_to_iso)
- B007373 · booked_at: "2026-09-20 13:45:00" → "2026-09-20T13:45:00Z" (normalize_mixed_date_format_to_iso)
- B003038 · booked_at: "2025-08-30 15:00:00" → "2025-08-30T15:00:00Z" (normalize_mixed_date_format_to_iso)
- B005650 · booked_at: "2026-05-23 17:45:00" → "2026-05-23T17:45:00Z" (normalize_mixed_date_format_to_iso)
- B005850 · booked_at: "2026-06-05 09:45:00" → "2026-06-05T09:45:00Z" (normalize_mixed_date_format_to_iso)
- B005386 · booked_at: "2026-05-05 17:45:00" → "2026-05-05T17:45:00Z" (normalize_mixed_date_format_to_iso)
- B003898 · booked_at: "2025-11-30 09:30:00" → "2025-11-30T09:30:00Z" (normalize_mixed_date_format_to_iso)
- B003053 · booked_at: "2025-09-01 11:00:00" → "2025-09-01T11:00:00Z" (normalize_mixed_date_format_to_iso)
- B007869 · booked_at: "2026-11-08 09:00:00" → "2026-11-08T09:00:00Z" (normalize_mixed_date_format_to_iso)
- B002638 · booked_at: "2025-08-06 13:15:00" → "2025-08-06T13:15:00Z" (normalize_mixed_date_format_to_iso)
- B005444 · booked_at: "2026-05-09 13:00:00" → "2026-05-09T13:00:00Z" (normalize_mixed_date_format_to_iso)
- B002290 · booked_at: "2025-07-13 16:45:00" → "2025-07-13T16:45:00Z" (normalize_mixed_date_format_to_iso)
- B001891 · booked_at: "2025-06-16 15:45:00" → "2025-06-16T15:45:00Z" (normalize_mixed_date_format_to_iso)
- B002054 · booked_at: "2025-06-27 09:30:00" → "2025-06-27T09:30:00Z" (normalize_mixed_date_format_to_iso)
- B001069 · booked_at: "2025-04-20 20:00:00" → "2025-04-20T20:00:00Z" (normalize_mixed_date_format_to_iso)
- B005542 · booked_at: "2026-05-16 20:15:00" → "2026-05-16T20:15:00Z" (normalize_mixed_date_format_to_iso)
- B001801 · booked_at: "2025-06-11 09:30:00" → "2025-06-11T09:30:00Z" (normalize_mixed_date_format_to_iso)
- B002216 · booked_at: "2025-07-08 11:45:00" → "2025-07-08T11:45:00Z" (normalize_mixed_date_format_to_iso)
- B000249 · booked_at: "2025-01-25 10:15:00" → "2025-01-25T10:15:00Z" (normalize_mixed_date_format_to_iso)
- B007151 · booked_at: "2026-08-30 21:15:00" → "2026-08-30T21:15:00Z" (normalize_mixed_date_format_to_iso)
- B000943 · booked_at: "2025-04-07 10:00:00" → "2025-04-07T10:00:00Z" (normalize_mixed_date_format_to_iso)
- B007582 · booked_at: "2026-10-11 21:30:00" → "2026-10-11T21:30:00Z" (normalize_mixed_date_format_to_iso)
- B007013 · booked_at: "2026-08-22 18:45:00" → "2026-08-22T18:45:00Z" (normalize_mixed_date_format_to_iso)
- B002194 · booked_at: "2025-07-06 12:45:00" → "2025-07-06T12:45:00Z" (normalize_mixed_date_format_to_iso)
- B005376 · booked_at: "2026-05-04 12:15:00" → "2026-05-04T12:15:00Z" (normalize_mixed_date_format_to_iso)
- B007206 · booked_at: "2026-09-05 14:45:00" → "2026-09-05T14:45:00Z" (normalize_mixed_date_format_to_iso)
- B006992 · booked_at: "2026-08-20 11:30:00" → "2026-08-20T11:30:00Z" (normalize_mixed_date_format_to_iso)
- B003261 · booked_at: "2025-09-21 21:45:00" → "2025-09-21T21:45:00Z" (normalize_mixed_date_format_to_iso)
- B003922 · booked_at: "2025-12-01 10:00:00" → "2025-12-01T10:00:00Z" (normalize_mixed_date_format_to_iso)
- B002115 · booked_at: "2025-07-01 09:45:00" → "2025-07-01T09:45:00Z" (normalize_mixed_date_format_to_iso)
- B004438 · booked_at: "2026-01-25 14:45:00" → "2026-01-25T14:45:00Z" (normalize_mixed_date_format_to_iso)
- B003368 · booked_at: "2025-10-03 12:00:00" → "2025-10-03T12:00:00Z" (normalize_mixed_date_format_to_iso)
- B001281 · booked_at: "2025-05-08 19:15:00" → "2025-05-08T19:15:00Z" (normalize_mixed_date_format_to_iso)
- B003861 · booked_at: "2025-11-26 13:45:00" → "2025-11-26T13:45:00Z" (normalize_mixed_date_format_to_iso)
- B004864 · booked_at: "2026-03-09 21:45:00" → "2026-03-09T21:45:00Z" (normalize_mixed_date_format_to_iso)
- B000015 · booked_at: "2025-01-02 16:30:00" → "2025-01-02T16:30:00Z" (normalize_mixed_date_format_to_iso)
- B006232 · booked_at: "2026-06-30 08:45:00" → "2026-06-30T08:45:00Z" (normalize_mixed_date_format_to_iso)
- B000351 · booked_at: "2025-02-02 11:00:00" → "2025-02-02T11:00:00Z" (normalize_mixed_date_format_to_iso)
- B000369 · booked_at: "2025-02-05 13:15:00" → "2025-02-05T13:15:00Z" (normalize_mixed_date_format_to_iso)
- B005784 · booked_at: "2026-05-31 09:15:00" → "2026-05-31T09:15:00Z" (normalize_mixed_date_format_to_iso)
- B002516 · booked_at: "2025-07-29 17:30:00" → "2025-07-29T17:30:00Z" (normalize_mixed_date_format_to_iso)
- B000633 · booked_at: "2025-03-05 09:15:00" → "2025-03-05T09:15:00Z" (normalize_mixed_date_format_to_iso)
- B001446 · booked_at: "2025-05-18 16:15:00" → "2025-05-18T16:15:00Z" (normalize_mixed_date_format_to_iso)
- B001412 · booked_at: "2025-05-16 20:00:00" → "2025-05-16T20:00:00Z" (normalize_mixed_date_format_to_iso)
- B006804 · booked_at: "2026-08-07 16:00:00" → "2026-08-07T16:00:00Z" (normalize_mixed_date_format_to_iso)
- B005629 · booked_at: "2026-05-21 13:00:00" → "2026-05-21T13:00:00Z" (normalize_mixed_date_format_to_iso)
- B001991 · booked_at: "2025-06-22 20:00:00" → "2025-06-22T20:00:00Z" (normalize_mixed_date_format_to_iso)
- B000908 · booked_at: "2025-04-03 19:45:00" → "2025-04-03T19:45:00Z" (normalize_mixed_date_format_to_iso)
- B004964 · booked_at: "2026-03-20 18:45:00" → "2026-03-20T18:45:00Z" (normalize_mixed_date_format_to_iso)
- B004607 · booked_at: "2026-02-12 17:45:00" → "2026-02-12T17:45:00Z" (normalize_mixed_date_format_to_iso)
- B005440 · booked_at: "2026-05-09 19:00:00" → "2026-05-09T19:00:00Z" (normalize_mixed_date_format_to_iso)
- B001849 · booked_at: "2025-06-14 16:15:00" → "2025-06-14T16:15:00Z" (normalize_mixed_date_format_to_iso)
- B007721 · booked_at: "2026-10-24 21:45:00" → "2026-10-24T21:45:00Z" (normalize_mixed_date_format_to_iso)
- B005224 · booked_at: "2026-04-18 13:45:00" → "2026-04-18T13:45:00Z" (normalize_mixed_date_format_to_iso)
- B003719 · booked_at: "2025-11-10 16:00:00" → "2025-11-10T16:00:00Z" (normalize_mixed_date_format_to_iso)
- B001523 · booked_at: "2025-05-23 18:45:00" → "2025-05-23T18:45:00Z" (normalize_mixed_date_format_to_iso)
- B005547 · booked_at: "2026-05-16 14:45:00" → "2026-05-16T14:45:00Z" (normalize_mixed_date_format_to_iso)
- B007788 · booked_at: "2026-10-31 13:45:00" → "2026-10-31T13:45:00Z" (normalize_mixed_date_format_to_iso)
- B002272 · booked_at: "2025-07-12 15:15:00" → "2025-07-12T15:15:00Z" (normalize_mixed_date_format_to_iso)
- B004930 · booked_at: "17/03/2026 17:30" → "2026-03-17T17:30:00Z" (normalize_mixed_date_format_to_iso)
- B000563 · booked_at: "2025-02-25 15:45:00" → "2025-02-25T15:45:00Z" (normalize_mixed_date_format_to_iso)
- B004965 · booked_at: "2026-03-20 15:00:00" → "2026-03-20T15:00:00Z" (normalize_mixed_date_format_to_iso)
- B000806 · booked_at: "2025-03-23 08:15:00" → "2025-03-23T08:15:00Z" (normalize_mixed_date_format_to_iso)
- … 8057 further corrections are listed in the JSON report.
- Rejected B003397: duplicate_booking_id
- Rejected B004864: duplicate_booking_id
- Rejected B002516: duplicate_booking_id
- Rejected B000656: duplicate_booking_id
- Rejected B005044: duplicate_booking_id
- Rejected B001371: duplicate_booking_id
- Rejected B001937: duplicate_booking_id
- Rejected B008027: duplicate_booking_id
- Rejected B006010: duplicate_booking_id
- Rejected B007385: duplicate_booking_id
- Rejected B008064: duplicate_booking_id
- Rejected B004303: duplicate_booking_id
- Rejected B001793: duplicate_booking_id
- Rejected B000800: duplicate_booking_id
- Rejected B003411: duplicate_booking_id
- Rejected B002961: duplicate_booking_id
- Rejected B002514: duplicate_booking_id
- Rejected B007127: duplicate_booking_id
- Rejected B004449: duplicate_booking_id
- Rejected B006135: duplicate_booking_id
- Rejected B006093: duplicate_booking_id
- Rejected B002462: duplicate_booking_id
- Rejected B006915: duplicate_booking_id
- Rejected B007828: duplicate_booking_id
- Rejected B000973: duplicate_booking_id
- Rejected B004726: duplicate_booking_id
- Rejected B006953: duplicate_booking_id
- Rejected B000958: duplicate_booking_id
- Rejected B005950: duplicate_booking_id
- Rejected B001193: duplicate_booking_id
- Rejected B004799: duplicate_booking_id
- Rejected B003326: duplicate_booking_id
- Rejected B003814: duplicate_booking_id
- Rejected B000126: duplicate_booking_id
- Rejected B003190: duplicate_booking_id
- Rejected B006628: duplicate_booking_id
- Rejected B004098: duplicate_booking_id
- Rejected B006242: duplicate_booking_id
- Rejected B003011: duplicate_booking_id
- Rejected B003491: duplicate_booking_id
- Rejected B001998: duplicate_booking_id
- Rejected B001907: duplicate_booking_id
- Rejected B004800: duplicate_booking_id
- Rejected B007334: duplicate_booking_id
- Rejected B005272: duplicate_booking_id
- Rejected B000194: duplicate_booking_id
- Rejected B006743: duplicate_booking_id
- Rejected B002672: duplicate_booking_id
- Rejected B002665: duplicate_booking_id
- Rejected B007754: duplicate_booking_id
- Rejected B000637: duplicate_booking_id
- Rejected B002563: duplicate_booking_id
- Rejected B007039: duplicate_booking_id
- Rejected B006807: duplicate_booking_id
- Rejected B006253: duplicate_booking_id
- Rejected B004785: duplicate_booking_id
- Rejected B004684: duplicate_booking_id
- Rejected B005976: duplicate_booking_id
- Rejected B008056: duplicate_booking_id
- Rejected B001420: duplicate_booking_id
- Rejected B002290: missing_quoted_price_pkr
- Rejected B001523: orphan_customer_id
- Rejected B001658: missing_quoted_price_pkr
- Rejected B000744: negative_quoted_price_pkr
- Rejected B007064: missing_quoted_price_pkr
- Rejected B005107: orphan_customer_id
- Rejected B007848: missing_quoted_price_pkr
- Rejected B002132: missing_quoted_price_pkr
- Rejected B004598: orphan_customer_id
- Rejected B001927: missing_quoted_price_pkr
- Rejected B000924: missing_quoted_price_pkr
- Rejected B004798: missing_quoted_price_pkr
- Rejected B002596: missing_quoted_price_pkr
- Rejected B003560: missing_quoted_price_pkr
- Rejected B005278: missing_quoted_price_pkr
- Rejected B007728: missing_quoted_price_pkr
- Rejected B004434: missing_quoted_price_pkr
- Rejected B004742: missing_quoted_price_pkr
- Rejected B003579: extreme_quoted_price_pkr_over_100000
- Rejected B001728: missing_quoted_price_pkr
- Rejected B001880: orphan_customer_id
- Rejected B006820: missing_quoted_price_pkr
- Rejected B004524: missing_quoted_price_pkr
- Rejected B006374: missing_quoted_price_pkr
- Rejected B003649: missing_quoted_price_pkr
- Rejected B002427: missing_quoted_price_pkr
- Rejected B000512: missing_quoted_price_pkr
- Rejected B000712: missing_quoted_price_pkr
- Rejected B003242: missing_quoted_price_pkr
- Rejected B006824: orphan_customer_id
- Rejected B001866: missing_quoted_price_pkr
- Rejected B005508: missing_quoted_price_pkr
- Rejected B003706: missing_quoted_price_pkr
- Rejected B005829: missing_quoted_price_pkr
- Rejected B007544: missing_quoted_price_pkr
- Rejected B001008: missing_quoted_price_pkr
- Rejected B001268: orphan_customer_id
- Rejected B007181: missing_quoted_price_pkr
- Rejected B003780: missing_quoted_price_pkr
- Rejected B003946: extreme_quoted_price_pkr_over_100000
- Rejected B000707: missing_quoted_price_pkr
- Rejected B006559: missing_quoted_price_pkr
- Rejected B005213: orphan_customer_id
- Rejected B002295: missing_quoted_price_pkr
- Rejected B001368: missing_quoted_price_pkr
- Rejected B003142: orphan_customer_id
- Rejected B000719: negative_quoted_price_pkr
- Rejected B002764: negative_quoted_price_pkr
- Rejected B006845: negative_quoted_price_pkr
- Rejected B000522: missing_quoted_price_pkr
- Rejected B007321: missing_quoted_price_pkr
- Rejected B000171: missing_quoted_price_pkr
- Rejected B001803: missing_quoted_price_pkr
- Rejected B000575: extreme_quoted_price_pkr_over_100000
- Rejected B002147: orphan_customer_id
- Rejected B000230: missing_quoted_price_pkr
- Rejected B002944: missing_quoted_price_pkr
- Rejected B002433: negative_quoted_price_pkr
- Rejected B002925: negative_quoted_price_pkr
- Rejected B007230: missing_quoted_price_pkr
- Rejected B005302: missing_quoted_price_pkr
- Rejected B004154: extreme_quoted_price_pkr_over_100000
- Rejected B001360: missing_quoted_price_pkr
- Rejected B006119: missing_quoted_price_pkr
- Rejected B001966: orphan_customer_id
- Rejected B006871: orphan_customer_id
- Rejected B000342: missing_quoted_price_pkr
- Rejected B006618: missing_quoted_price_pkr
- Rejected B003911: negative_quoted_price_pkr
- Rejected B001415: missing_quoted_price_pkr
- Rejected B004784: missing_quoted_price_pkr
- Rejected B002323: missing_quoted_price_pkr
- Rejected B004496: missing_quoted_price_pkr
- Rejected B002234: missing_quoted_price_pkr
- Rejected B001003: negative_quoted_price_pkr
- Rejected B004229: missing_quoted_price_pkr
- Rejected B004879: missing_quoted_price_pkr
- Rejected B004988: negative_quoted_price_pkr
- Rejected B003811: missing_quoted_price_pkr
- Rejected B004584: missing_quoted_price_pkr
- Rejected B003003: missing_quoted_price_pkr
- Rejected B006050: missing_quoted_price_pkr
- Rejected B000378: missing_quoted_price_pkr
- Rejected B001452: missing_quoted_price_pkr
- Rejected B006527: missing_quoted_price_pkr
- Rejected B005317: missing_quoted_price_pkr
- Rejected B005124: orphan_customer_id
- Rejected B001586: missing_quoted_price_pkr
- Rejected B002701: missing_quoted_price_pkr
- Rejected B006890: missing_quoted_price_pkr
- Rejected B000840: extreme_quoted_price_pkr_over_100000
- Rejected B000747: missing_quoted_price_pkr
- Rejected B001825: extreme_quoted_price_pkr_over_100000
- Rejected B004686: missing_quoted_price_pkr
- Rejected B007896: missing_quoted_price_pkr
- Rejected B007859: missing_quoted_price_pkr
- Rejected B000793: missing_quoted_price_pkr
- Rejected B001901: negative_quoted_price_pkr
- Rejected B007298: missing_quoted_price_pkr
- Rejected B002204: missing_quoted_price_pkr
- Rejected B001717: missing_quoted_price_pkr
- Rejected B007983: missing_quoted_price_pkr
- Rejected B001470: missing_quoted_price_pkr
- Rejected B001792: missing_quoted_price_pkr
- Rejected B004037: negative_quoted_price_pkr
- Rejected B006473: missing_quoted_price_pkr
- Rejected B001270: missing_quoted_price_pkr
- Rejected B002159: negative_quoted_price_pkr
- Rejected B003052: orphan_customer_id
- Rejected B006994: missing_quoted_price_pkr
- Rejected B001095: missing_quoted_price_pkr
- Rejected B004360: missing_quoted_price_pkr
- Rejected B001009: missing_quoted_price_pkr
- Rejected B005157: missing_quoted_price_pkr
- Rejected B000519: orphan_customer_id
- Rejected B002170: negative_quoted_price_pkr
- Rejected B007461: missing_quoted_price_pkr
- Rejected B001050: orphan_customer_id
- Rejected B000877: missing_quoted_price_pkr
- Rejected B003863: missing_quoted_price_pkr
- Rejected B002508: missing_quoted_price_pkr
- Rejected B003871: missing_quoted_price_pkr
- Rejected B001527: missing_quoted_price_pkr
- Rejected B003138: missing_quoted_price_pkr
- Rejected B003026: missing_quoted_price_pkr
- Rejected B000632: missing_quoted_price_pkr
- Rejected B002882: missing_quoted_price_pkr
- Rejected B006115: missing_quoted_price_pkr
- Rejected B001450: missing_quoted_price_pkr
- Rejected B000536: missing_quoted_price_pkr
- Rejected B007368: negative_quoted_price_pkr
- Rejected B004318: extreme_quoted_price_pkr_over_100000
- Rejected B007985: negative_quoted_price_pkr
- Rejected B004593: missing_quoted_price_pkr
- Rejected B002856: negative_quoted_price_pkr
- Rejected B006538: missing_quoted_price_pkr, orphan_customer_id
- Rejected B001017: missing_quoted_price_pkr
- Rejected B002100: missing_quoted_price_pkr
- Rejected B001864: negative_quoted_price_pkr
- Rejected B002143: missing_quoted_price_pkr
- Rejected B006434: missing_quoted_price_pkr
- Rejected B000690: missing_quoted_price_pkr
- Rejected B000460: orphan_customer_id
- Rejected B004780: missing_quoted_price_pkr
- Rejected B001122: missing_quoted_price_pkr
- Rejected B007081: negative_quoted_price_pkr
- Rejected B004796: missing_quoted_price_pkr
- Rejected B007845: missing_quoted_price_pkr
- Rejected B002853: missing_quoted_price_pkr
- Rejected B002717: missing_quoted_price_pkr
- Rejected B006797: orphan_customer_id
- Rejected B005957: extreme_quoted_price_pkr_over_100000
- Rejected B000211: orphan_customer_id
- Rejected B002735: extreme_quoted_price_pkr_over_100000
- Rejected B003758: missing_quoted_price_pkr
- Rejected B005273: missing_quoted_price_pkr
- Rejected B007965: missing_quoted_price_pkr
- Rejected B006352: missing_quoted_price_pkr
- Rejected B000421: missing_quoted_price_pkr
- Rejected B000433: missing_quoted_price_pkr
- Rejected B000572: missing_quoted_price_pkr
- Rejected B000650: missing_quoted_price_pkr
- Rejected B004018: missing_quoted_price_pkr
- Rejected B006629: missing_quoted_price_pkr
- Rejected B006966: orphan_customer_id
- Rejected B005234: missing_quoted_price_pkr
- Rejected B004897: missing_quoted_price_pkr
- Rejected B007490: missing_quoted_price_pkr
- Rejected B001606: orphan_customer_id
- Rejected B007367: missing_quoted_price_pkr
- Rejected B003844: orphan_customer_id
- Rejected B007576: missing_quoted_price_pkr
- Rejected B005192: missing_quoted_price_pkr
- Rejected B000006: missing_quoted_price_pkr
- Rejected B000153: orphan_customer_id
- Rejected B002214: missing_quoted_price_pkr
- Rejected B003645: missing_quoted_price_pkr
- Rejected B006305: missing_quoted_price_pkr
- Rejected B001842: missing_quoted_price_pkr
- Rejected B003288: missing_quoted_price_pkr
- Rejected B001548: extreme_quoted_price_pkr_over_100000
- Rejected B001715: missing_quoted_price_pkr
- Rejected B005498: missing_quoted_price_pkr
- Rejected B005878: missing_quoted_price_pkr
- Rejected B004543: missing_quoted_price_pkr
- Rejected B003836: missing_quoted_price_pkr
- Rejected B004251: orphan_customer_id
- Rejected B002578: missing_quoted_price_pkr
- Rejected B004906: missing_quoted_price_pkr
- Rejected B007543: missing_quoted_price_pkr
- Rejected B001114: missing_quoted_price_pkr
- Rejected B000596: missing_quoted_price_pkr
- Rejected B004395: missing_quoted_price_pkr
- Rejected B002927: negative_quoted_price_pkr
- Rejected B003264: negative_quoted_price_pkr
- Rejected B005921: missing_quoted_price_pkr
- Rejected B000605: missing_quoted_price_pkr
- Rejected B007920: missing_quoted_price_pkr
- Rejected B005465: missing_quoted_price_pkr
- Rejected B002668: missing_quoted_price_pkr

### payments_messy

- Original rows: 5088
- Cleaned rows: 5088
- Rejected rows: 0
- Duplicate records: 0
- Field corrections: 10256
- Finding · payment_method_spelling_normalized: 50
- Finding · textual_pkr_amount_normalized: 30
- Warnings requiring review: 1 (details in JSON)
- T005378 · paid_at: "2026-05-06 04:45:00" → "2026-05-06T04:45:00Z" (normalize_payment_date_to_iso)
- T005378 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003704 · paid_at: "2025-11-09 17:45:00" → "2025-11-09T17:45:00Z" (normalize_payment_date_to_iso)
- T003704 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T002685 · paid_at: "2025-08-11 06:15:00" → "2025-08-11T06:15:00Z" (normalize_payment_date_to_iso)
- T002685 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T005998 · paid_at: "2026-06-18 14:45:00" → "2026-06-18T14:45:00Z" (normalize_payment_date_to_iso)
- T005998 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007559 · paid_at: "2026-10-11 06:30:00" → "2026-10-11T06:30:00Z" (normalize_payment_date_to_iso)
- T007559 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T006322 · paid_at: "2026-07-11 19:00:00" → "2026-07-11T19:00:00Z" (normalize_payment_date_to_iso)
- T006322 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T005024 · paid_at: "2026-03-27 07:45:00" → "2026-03-27T07:45:00Z" (normalize_payment_date_to_iso)
- T005024 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T006498 · paid_at: "2026-07-19 01:45:00" → "2026-07-19T01:45:00Z" (normalize_payment_date_to_iso)
- T006498 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003910 · paid_at: "2025-12-01 23:45:00" → "2025-12-01T23:45:00Z" (normalize_payment_date_to_iso)
- T003910 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003558 · paid_at: "2025-10-26 12:30:00" → "2025-10-26T12:30:00Z" (normalize_payment_date_to_iso)
- T003558 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003576 · paid_at: "2025-10-27 15:45:00" → "2025-10-27T15:45:00Z" (normalize_payment_date_to_iso)
- T003576 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007278 · paid_at: "2026-09-14 08:30:00" → "2026-09-14T08:30:00Z" (normalize_payment_date_to_iso)
- T007278 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T002396 · paid_at: "2025-07-23 08:15:00" → "2025-07-23T08:15:00Z" (normalize_payment_date_to_iso)
- T002396 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T002736 · paid_at: "2025-08-14 19:15:00" → "2025-08-14T19:15:00Z" (normalize_payment_date_to_iso)
- T002736 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003639 · paid_at: "2025-11-01 22:00:00" → "2025-11-01T22:00:00Z" (normalize_payment_date_to_iso)
- T003639 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T001590 · paid_at: "2025-05-30 12:45:00" → "2025-05-30T12:45:00Z" (normalize_payment_date_to_iso)
- T001590 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007385 · paid_at: "2026-09-22 12:00:00" → "2026-09-22T12:00:00Z" (normalize_payment_date_to_iso)
- T007385 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T005064 · paid_at: "2026-04-03 13:15:00" → "2026-04-03T13:15:00Z" (normalize_payment_date_to_iso)
- T005064 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T002955 · paid_at: "2025-08-28 04:30:00" → "2025-08-28T04:30:00Z" (normalize_payment_date_to_iso)
- T002955 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T004846 · paid_at: "2026-03-11 06:15:00" → "2026-03-11T06:15:00Z" (normalize_payment_date_to_iso)
- T004846 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T000426 · paid_at: "2025-02-14 10:15:00" → "2025-02-14T10:15:00Z" (normalize_payment_date_to_iso)
- T000426 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003957 · paid_at: "2025-12-08 06:45:00" → "2025-12-08T06:45:00Z" (normalize_payment_date_to_iso)
- T003957 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007347 · paid_at: "2026-09-21 02:15:00" → "2026-09-21T02:15:00Z" (normalize_payment_date_to_iso)
- T007347 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T005303 · paid_at: "2026-04-29 18:15:00" → "2026-04-29T18:15:00Z" (normalize_payment_date_to_iso)
- T005303 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T000127 · paid_at: "2025-01-11 17:45:00" → "2025-01-11T17:45:00Z" (normalize_payment_date_to_iso)
- T000127 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T002404 · paid_at: "2025-07-21 21:45:00" → "2025-07-21T21:45:00Z" (normalize_payment_date_to_iso)
- T002404 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T004633 · paid_at: "2026-02-17 21:30:00" → "2026-02-17T21:30:00Z" (normalize_payment_date_to_iso)
- T004633 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T006963 · paid_at: "2026-08-19 15:45:00" → "2026-08-19T15:45:00Z" (normalize_payment_date_to_iso)
- T006963 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T006131 · paid_at: "2026-06-26 15:45:00" → "2026-06-26T15:45:00Z" (normalize_payment_date_to_iso)
- T006131 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T001992 · paid_at: "2025-06-23 01:15:00" → "2025-06-23T01:15:00Z" (normalize_payment_date_to_iso)
- T001992 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T004442 · paid_at: "2026-01-26 10:00:00" → "2026-01-26T10:00:00Z" (normalize_payment_date_to_iso)
- T004442 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T000845 · paid_at: "2025-03-28 07:30:00" → "2025-03-28T07:30:00Z" (normalize_payment_date_to_iso)
- T000845 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T005101 · paid_at: "2026-04-06 12:45:00" → "2026-04-06T12:45:00Z" (normalize_payment_date_to_iso)
- T005101 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T001970 · paid_at: "2025-06-23 09:30:00" → "2025-06-23T09:30:00Z" (normalize_payment_date_to_iso)
- T001970 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T004065 · paid_at: "2025-12-20 20:30:00" → "2025-12-20T20:30:00Z" (normalize_payment_date_to_iso)
- T004065 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007261 · paid_at: "2026-09-14 15:45:00" → "2026-09-14T15:45:00Z" (normalize_payment_date_to_iso)
- T007261 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007902 · paid_at: "2026-11-13 18:00:00" → "2026-11-13T18:00:00Z" (normalize_payment_date_to_iso)
- T007902 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T002423 · paid_at: "2025-07-24 01:15:00" → "2025-07-24T01:15:00Z" (normalize_payment_date_to_iso)
- T002423 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T006486 · paid_at: "2026-07-17 17:15:00" → "2026-07-17T17:15:00Z" (normalize_payment_date_to_iso)
- T006486 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T004567 · paid_at: "2026-02-10 04:00:00" → "2026-02-10T04:00:00Z" (normalize_payment_date_to_iso)
- T004567 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007098 · paid_at: "2026-08-29 23:15:00" → "2026-08-29T23:15:00Z" (normalize_payment_date_to_iso)
- T007098 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003278 · paid_at: "2025-09-27 08:00:00" → "2025-09-27T08:00:00Z" (normalize_payment_date_to_iso)
- T003278 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T001308 · paid_at: "2025-05-12 10:30:00" → "2025-05-12T10:30:00Z" (normalize_payment_date_to_iso)
- T001308 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007579 · paid_at: "2026-10-12 10:45:00" → "2026-10-12T10:45:00Z" (normalize_payment_date_to_iso)
- T007579 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003072 · paid_at: "2025-09-06 01:00:00" → "2025-09-06T01:00:00Z" (normalize_payment_date_to_iso)
- T003072 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T007172 · paid_at: "2026-09-02 07:00:00" → "2026-09-02T07:00:00Z" (normalize_payment_date_to_iso)
- T007172 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T001467 · paid_at: "2025-05-19 12:30:00" → "2025-05-19T12:30:00Z" (normalize_payment_date_to_iso)
- T001467 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T000107 · paid_at: "2025-01-10 06:00:00" → "2025-01-10T06:00:00Z" (normalize_payment_date_to_iso)
- T000107 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T003049 · paid_at: "2025-09-01 10:45:00" → "2025-09-01T10:45:00Z" (normalize_payment_date_to_iso)
- T003049 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- T006401 · paid_at: "2026-07-15 06:00:00" → "2026-07-15T06:00:00Z" (normalize_payment_date_to_iso)
- T006401 · is_flagged_fraud: "0" → "false" (normalize_boolean_value)
- … 10156 further corrections are listed in the JSON report.

## Handling policy

- Missing customer email is left blank; no synthetic address is generated.
- Missing, negative, or extreme booking prices are rejected for review, not imputed.
- Duplicate rows are logged with the chosen source row; conflicting duplicate customer IDs use the clean canonical row when available.
- Orphan booking references are rejected with their original ID and reason.
- The original files under `data/source/Sahulat_Data_Pack/` are never modified.
