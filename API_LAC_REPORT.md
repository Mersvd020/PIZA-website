# API LAC Report — Missing endpoints and fields

This file lists API endpoints and response/query fields that the Next.js frontend needs but that do **not** exist in `API_REPORT.md`. Nothing here was invented in the frontend.

**Current status:** No missing endpoints or fields remain. All items from the previous version of this report are now in `API_REPORT.md` and are wired in the frontend.

## Resolved items

1. **Property search endpoint** — `GET /api/properties/search` is in `API_REPORT.md` (§16b). Wired in `src/components/landing/fixedBar/FixedBard.tsx` (query params, optional Bearer, `{ houses, totalCount }` response).
2. **Canceled bookings count** — `bookings.canceledBookings` is in `GET /api/dashboard/summary` (§15). Already mapped in `src/app/(dashboard)/dashboard/page.tsx` and `ReservationChartCard.tsx`.
3. **Seller financial summary** — `GET /api/payments/seller-summary` is in `API_REPORT.md` (§11). Wired in `src/util/service/api/DashboardApis/seller_payments_api.tsx` and `src/app/(dashboard)/dashboard/sellerPayment_managment/page.tsx`.
4. **House photo removal** — `PUT /api/houses/:id` now honors `existingPhotos`. Already sent by `Step4Images.tsx` → `Step5Review.tsx` → `submitAction` in `src/util/service/addAndEditHouseAction/action.ts`.
5. **Get single payment by id** — `GET /api/payments/:id` is in `API_REPORT.md` (§11). Wired in both receipt pages (`buyerPayment/receipt/[id]` and `sellerPayment_managment/receipt/[id]`) and their API helpers.
6. **House status and enable/disable** — `House.status` / `House.isActive` and `PATCH /api/houses/:id/status` are in `API_REPORT.md` (§5). Wired in `houseTable.tsx`, `houseTableCard.tsx`, `dropDownHouse.tsx`, `houseManageApi.ts`, and `statusAction`.
7. **Area filter query params** — `minArea` / `maxArea` are in `GET /api/houses` and `GET /api/houses/seller/user` (§5). Already sent by the filter UI and list pages.
8. **Wallet endpoints** — `GET /api/wallet`, `POST /api/wallet/top-up`, `POST /api/wallet/withdraw` are in `API_REPORT.md` (§16c). Wired in `src/util/service/api/DashboardApis/wallet_api.ts`, `sidebarWidgets.tsx`, and `UserProfileMenu.tsx`.
9. **Contact form fields** — `email` and `fullname` are accepted by `POST /api/contact-us` (§14). Wired in `contactApi.ts` and `contactUsAction/action.ts`.
10. **Discount code / guest count in reservations** — `discountCode` and `personCount` are accepted by `POST /api/bookings` (§10). Wired in `reserve-type.ts`, `reserveAction/action.ts`, `submitForm.tsx`, and `userInfoCom.tsx`.
