# House Booking Backend — API Report

Generated from the current source code in `src/` (commit under test: working tree).  
Hand this file to the Next.js frontend as the API contract.

> Note: `graphify-out/GRAPH_REPORT.md` is stale (it describes a scent-store codebase), so this report is built from the actual `src/` files.

---

## 1. Setup for Next.js

### Base URL

| Environment | Base URL |
| --- | --- |
| Local backend | `http://localhost:4000` |
| In Docker Compose | `http://127.0.0.1:4000` (published on host) |
| All API routes are prefixed with `/api` | e.g. `http://localhost:4000/api/houses` |

Static uploaded files are served from `http://localhost:4000/uploads/...`
(Express maps `/uploads` to `src/uploads` in the project root).

### Required backend `.env`

```env
PORT=4000
BASE_URL="http://localhost:4000"
FRONTEND_URL="http://localhost:3000"          # comma-separated list allowed
JWT_ACCESS_SECRET="some-long-random-string"
DATABASE_URL="postgresql://mersad:1234@localhost:5432/scent-db?schema=public"
REDIS_URL="redis://127.0.0.1:6379"            # unused by current code
ZARINPAL_BASE=https://sandbox.zarinpal.com
ZARINPAL_MERCHANT_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

- `FRONTEND_URL` is split on `,` and passed to `cors({ origin, credentials: true })`.
  Add every Next.js origin (dev and prod), e.g. `http://localhost:3000,https://app.example.com`.
- `BASE_URL` is used for the Zarinpal payment callback default:
  `${BASE_URL}/api/payments/callback`.
- The `.env.example` file has a typo (`@schema=public`); the correct separator is `?schema=public`.
- `EMAIL_USER` / `EMAIL_PASS` exist in `.env.example` and are not required here. Verification codes are sent by `mail.util.ts` (check its config if email fails).

### Next.js CORS / cookie notes

- Backend sends `helmet` with `crossOriginResourcePolicy: "cross-origin"`, so images at `/uploads/...` load from another origin.
- CORS allows credentials. For cookie-based refresh, call `fetch(..., { credentials: "include" })`.
- The refresh cookie is set with `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `maxAge: 7 days`, `secure` only when `NODE_ENV=production`.
  - On `localhost:3000` → `localhost:4000`, `sameSite: "lax"` works (same site, different port).
  - For a frontend and backend on **different sites** in production, the `lax` cookie will not be sent; use the JSON `refreshToken` body fallback and/or proxy `/api` through Next.js rewrites.
- If you use `next/image` for `/uploads/...`, add the backend origin to `images.remotePatterns` or use plain `<img>`.
- `POST /api/auth/refresh` accepts the refresh token **either** from the cookie **or** from the JSON body `{ "refreshToken": "..." }`.

### Response envelope (important — differs from typical APIs)

Success responses are produced by `sendSuccess(res, data, { statusCode, message, meta })`:

- If `data` is a **plain object**, its fields are **spread at the top level** of the JSON body. There is **no** `{ success: true, data: {...} }` wrapper.
- If `data` is an **array** or primitive (or `null`), it is wrapped as `{ "data": ... }`.
- `message` is added at the top level **only when provided**.
- `meta` keys (if provided) are merged at the top level.
- There is **no `success: true` field** in success responses.

Example (`POST /api/auth/login`):

```json
{
  "accessToken": "...",
  "user": { "id": 1, "email": "a@b.com", "role": "buyer", "name": "Ali", "profilePicture": null, "phone": "09123456789" },
  "message": "Login done successfully"
}
```

Error responses (`global_errorHandler`) are **not** spread:

```json
{
  "success": false,
  "message": "Validation failed",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [{ "field": "body.email", "message": "invalid email" }]
  }
}
```

- Unknown routes return HTTP 404: `{ "success": false, "message": "Route not found" }`.
- Unexpected exceptions return HTTP 500 with `code: "INTERNAL_ERROR"` and `message: "Internal server error"`.
- Zod validation errors return HTTP 400 with `code: "VALIDATION_ERROR"` and `details[].field` prefixed with `body.`, `query.` or `params.`.

### Authentication conventions

- Guard types mentioned below:
  - `public` — no token needed.
  - `optional Bearer` — token is read if present (fills `isFavorite` / `favoriteId` or `userId` for contact); never throws on missing/invalid token.
  - `Bearer` — requires `Authorization: Bearer <accessToken>`. Missing/invalid/expired token → `401 UNAUTHORIZED`.
  - `Bearer seller|admin` — `authenticate` + `authorize(["seller","admin"])`. Wrong role → `403 FORBIDDEN`.
  - `Bearer admin` — `authenticate` + `authorize(["admin"])`. Wrong role → `403 FORBIDDEN`.
- Access token lifetime: **1 day** (`expiresIn: "1d"`). JWT payload: `{ id, email, role, name, profilePicture, phone }`.
- Roles: `buyer`, `seller`, `admin`.
- Refresh tokens: one row per user (logging in on a second device invalidates the first device's refresh token). Stored hashed in DB, expired after 7 days; rotated on every successful refresh.
- Public "optional Bearer" routes only need the token to personalize the response.

### Common enums

| Enum | Values |
| --- | --- |
| `role` | `buyer`, `seller`, `admin` |
| `transactionType` | `reservation`, `rental`, `mortgage`, `direct_purchase` |
| `propertyType` | `apartment`, `villa`, `land`, `commercial` |
| `yardType` (API output) | `Private yard`, `Shared yard`, `Backyard`, `No yard` (or `null`) |
| `yardType` (input accepted) | `PrivateYard`, `SharedYard`, `Backyard`, `NoYard` (also `Private yard`, `private_yard`, `privateyard`, case/spacing insensitive) |
| `BookingStatus` | `pending`, `confirmed`, `cancelled`, `completed` |
| `PaymentStatus` | `pending`, `completed`, `failed`, `refunded` |
| `gender` (traveler) | `male`, `female` (optional) |

Input normalization notes:
- `transactionType` (or `transaction_type`) accepts `sell` or `for_sale` and normalizes them to `direct_purchase`. Case/space/underscore variants are normalized (`"direct purchase"` → `direct_purchase`).
- `propertyType` accepts `"house"` and normalizes it to `"villa"`. Case/space/underscore variants are normalized.
- `yardType` / `yard_type` are both accepted as aliases in house bodies.

### Pagination conventions

There are **two** styles in this API:

1. List endpoints with `meta` (currently only `/api/locations` and `/api/categories`):
   ```json
   { "data": [...], "totalCount": 42, "page": 1, "limit": 20, "total": 42, "totalPage": 3 }
   ```
2. Most list endpoints return top-level fields:
   ```json
   { "comments": [...], "totalCount": 42, "currentPage": 1, "totalPages": 5 }
   ```
   or `houses` / `payments` / `bookings.data` / `users.data` etc. Check each endpoint below.
- All list endpoints accept `page` (default 1) and `limit` (default varies, max 100).
- `order` is `ASC` or `DESC`; anything not equal to the expected word falls back to the endpoint default (usually `DESC` for houses/comments/bookings/blogs/admin, `ASC` for locations/categories).

### Error codes used by the code

`VALIDATION_ERROR`, `FILE_REQUIRED`, `INVALID_FILE_TYPE`, `UNAUTHORIZED`, `FORBIDDEN`, `INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`, `EMAIL_ALREADY_EXISTS`, `PHONE_ALREADY_EXISTS`, `PASSWORD_MISMATCH`, `INVALID_PASSWORD`, `ALREADY_COMPLETED`, `USER_NOT_FOUND`, `EXPIRED_NOTFOUND`, `OTP_INVALID`, `EXESSIVE_EFFORT` (yes, misspelled), `REFRESHTOKEN_MISSING`, `REFRESHTOKEN_INVALID`, `JWTSECRET_UNDEFINED`, `HOUSE_NOT_FOUND`, `HOUSE_UNAVAILABLE`, `LOCATION_NOT_FOUND`, `DISCOUNT_NOT_FOUND`, `FAVORITE_NOT_FOUND`, `COMMENT_NOT_FOUND`, `BOOKING_NOT_FOUND`, `BOOKING_CANCELLED`, `INVALID_STATUS_CHANGE`, `INVALID_AMOUNT`, `INVALID_DISCOUNT_CODE`, `INSUFFICIENT_BALANCE`, `PAYMENT_NOT_FOUND`, `GATEWAY_UNAVAILABLE`, `GATEWAY_REQUEST_FAILED`, `NOTIFICATION_NOT_FOUND`, `BLOG_NOT_FOUND`, `CANNOT_DELETE_SELF`, `INTERNAL_ERROR`.

---

## 2. Utility endpoints (not under `/api`)

| Method | Path | Auth | Response |
| --- | --- | --- | --- |
| GET | `/` | public | HTML string (`200 text/html`) with a link to `/health` |
| GET | `/health` | public | `200 { "status": "ok" }` |
| GET | `/uploads/...` | public | Static files from `src/uploads` (folders: `house/`, `avatar/`) |

---

## 3. Auth — `/api/auth`

### POST `/api/auth/login`
- **Auth:** public
- **Body (JSON):**
  ```json
  { "email": "user@example.com", "password": "secret123" }
  ```
  `email` is trimmed + lowercased; `password` min 1.
- **Response `200`:**
  ```json
  {
    "accessToken": "jwt...",
    "user": { "id": 1, "email": "user@example.com", "role": "buyer", "name": "Full Name", "profilePicture": "/uploads/avatar/xxx.jpg", "phone": "09123456789" },
    "message": "Login done successfully"
  }
  ```
  Also sets cookie `refreshToken` (httpOnly, path `/`, sameSite lax, 7 days).
- **Errors:** `401 INVALID_CREDENTIALS` (unknown email or wrong password), `403 EMAIL_NOT_VERIFIED`.

### POST `/api/auth/register`
- **Auth:** public
- **Body (JSON):** `{ "email": "user@example.com" }` (trimmed + lowercased, valid email)
- **Response `201`:** `{ "tempUserId": 12, "message": "Verification code sent" }`
  - `tempUserId` is the `VerificationCode.id` to pass to `verify-email`.
  - Code expires in 10 minutes. Resending `register` overwrites the old code.
- **Errors:** `409 EMAIL_ALREADY_EXISTS` (if the email already has a password).

### POST `/api/auth/verify-email`
- **Auth:** public
- **Body (JSON):**
  ```json
  { "tempUserId": 12, "verificationCode": "123456" }
  ```
- **Response `200`:** `{ "userId": 5, "message": "Email verified successfully" }`
  - Creates the `User` with `role: "buyer"` if it does not exist, or marks the existing user verified.
- **Errors:** `400 EXPIRED_NOTFOUND`, `429 EXESSIVE_EFFORT` (max 5 wrong attempts), `400 OTP_INVALID`, `409 EMAIL_ALREADY_EXISTS`.

### POST `/api/auth/complete-registration`
- **Auth:** public
- **Body (JSON):**
  ```json
  { "userId": 5, "phoneNumber": "09123456789", "password": "secret123", "passwordRepeat": "secret123" }
  ```
  - `phoneNumber` accepts `09xxxxxxxxx` (11 digits) or `+98xxxxxxxxxx` (normalized to `0...`).
  - `password` min 6 chars; `passwordRepeat` optional, must match if sent.
- **Response `201`:** `{ "id": 5, "email": "user@example.com", "message": "Registration completed successfully" }`
- **Errors:** `400 PASSWORD_MISMATCH`, `404 USER_NOT_FOUND`, `400 ALREADY_COMPLETED`, `409 PHONE_ALREADY_EXISTS`.

### POST `/api/auth/forgot-password/request`
- **Auth:** public
- **Body (JSON):** `{ "email": "user@example.com" }`
- **Response `200`:** `{ "sent": true, "message": "If the email exists, a reset code has been sent" }`
  - Always returns `sent: true`, even if the email does not exist.

### POST `/api/auth/forgot-password/verify`
- **Auth:** public
- **Body (JSON):** `{ "email": "user@example.com", "code": "123456" }`
- **Response `200`:** `{ "verified": true, "message": "Code verified successfully" }`
- **Errors:** `400 EXPIRED_NOTFOUND`, `429 EXESSIVE_EFFORT`, `400 OTP_INVALID`.
- Verified state is valid for 15 minutes for the reset step.

### POST `/api/auth/forgot-password/reset`
- **Auth:** public
- **Body (JSON):**
  ```json
  { "email": "user@example.com", "password": "newsecret", "passwordRepeat": "newsecret" }
  ```
- **Response `200`:** `{ "reset": true, "message": "Password reset successfully" }`
  - Deletes all refresh tokens of that user (logs out all devices).
- **Errors:** `400 PASSWORD_MISMATCH`, `400 EXPIRED_NOTFOUND` (not verified or >15 min), `404 USER_NOT_FOUND`.

### POST `/api/auth/refresh`
- **Auth:** refresh token from cookie `refreshToken` **or** body `{ "refreshToken": "..." }` (body optional)
- **Body (JSON, optional):** `{ "refreshToken": "..." }`
- **Response `200`:**
  ```json
  {
    "accessToken": "jwt...",
    "user": { "id": 1, "email": "user@example.com", "role": "buyer", "name": "Full Name", "profilePicture": null, "phone": "09123456789" }
  }
  ```
  Rotates the refresh token: sets a new `refreshToken` cookie and invalidates the old one.
- **Errors:** `401 REFRESHTOKEN_MISSING`, `401 REFRESHTOKEN_INVALID` (unknown or expired).

### POST `/api/auth/logout`
- **Auth:** Bearer
- **Body:** none
- **Response `200`:** `{ "message": "Logged out successfully" }`
  - Deletes the user's refresh token row and clears the `refreshToken` cookie.

---

## 4. Users — `/api/users`

### PUT `/api/users/change-password`
- **Auth:** Bearer
- **Body (JSON):**
  ```json
  { "currentPassword": "old", "newPassword": "newsecret", "repeatNewPassword": "newsecret" }
  ```
  `repeatNewPassword` optional, must match if sent.
- **Response `200`:** `{ "changed": true, "message": "Password changed successfully" }`
  - Deletes all refresh tokens of the user (all sessions end).
- **Errors:** `400 PASSWORD_MISMATCH`, `404 USER_NOT_FOUND` (also when account has no password), `400 INVALID_PASSWORD`.

### PUT `/api/users/upload/picture`
- **Auth:** Bearer
- **Body:** `multipart/form-data`, single field **`picture`**
  - Allowed types: `image/jpeg`, `image/png`, `image/webp`; max 5 MB.
- **Response `200`:**
  ```json
  { "avatarUrl": "/uploads/avatar/<uuid>.jpg", "profilePicture": "/uploads/avatar/<uuid>.jpg", "message": "Profile picture uploaded successfully" }
  ```
- **Notes:** URL is relative — prepend `BASE_URL`. Previous avatar file under `/uploads/avatar/` is deleted.
- **Errors:** `400 FILE_REQUIRED`, `400 INVALID_FILE_TYPE`, `404 USER_NOT_FOUND`.

### GET `/api/users/:id`
- **Auth:** Bearer (any logged-in user)
- **Params:** `id` (positive integer)
- **Response `200`** (fields at top level, no wrapper):
  ```json
  {
    "id": 1,
    "email": "user@example.com",
    "phoneNumber": "09123456789",
    "firstName": "Ali",
    "lastName": "Rezaei",
    "fullName": "Ali Rezaei",
    "profilePicture": null,
    "address": "Tehran...",
    "role": "buyer",
    "additionalPercentage": 50,
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:00:00.000Z"
  }
  ```
  `additionalPercentage` is profile completeness: percentage of 6 filled fields (`email`, `phoneNumber`, `firstName`, `lastName`, `profilePicture`, `address`).
- **Errors:** `404 USER_NOT_FOUND`.

### PUT `/api/users/:id/profile`
- **Auth:** Bearer (the user themself or an `admin`; otherwise `403 FORBIDDEN`)
- **Params:** `id`
- **Body (JSON, all optional — an empty body is allowed):**
  ```json
  {
    "email": "new@example.com",
    "phone": "09123456789",
    "phoneNumber": "09123456789",
    "firstName": "Ali",
    "lastName": "Rezaei",
    "fullName": "Ali Rezaei",
    "address": "Tehran...",
    "buyingHistory": {},
    "sellingHistory": {}
  }
  ```
  - `phone` and `phoneNumber` are aliases; `phone` wins if both are sent.
  - Phone accepts `09...` or `+98...` and is normalized to `0...`.
- **Response `200`:** the same profile object as `GET /api/users/:id` plus `"message": "Profile updated successfully"`.
- **Errors:** `403 FORBIDDEN`, `404 USER_NOT_FOUND`, `409 EMAIL_ALREADY_EXISTS`, `409 PHONE_ALREADY_EXISTS`.

---

## 5. Houses — `/api/houses`

### House object shape (`House`)
Used by house list/detail/create/update responses:

```json
{
  "id": 1,
  "title": "Cozy Villa",
  "address": "Tehran, ...",
  "photos": ["/uploads/house/<uuid>.jpg"],
  "rate": 4.5,
  "discounted_price": 1800000,
  "price": 2000000,
  "area": 120,
  "status": "active",
  "isActive": true,
  "tags": "villa",
  "tag_list": ["pool", "city view"],
  "last_updated": "2026-01-01T00:00:00.000Z",
  "capacity": 4,
  "location": "Tehran",
  "location_id": 2,
  "lat": 35.6892,
  "lng": 51.389,
  "categories": ["villa", "luxury"],
  "bathrooms": 2,
  "parking": 1,
  "rooms": 3,
  "yard_type": "Private yard",
  "num_comments": 7,
  "discount_id": null,
  "transaction_type": "rental",
  "propertyType": "villa",
  "sellerId": 3,
  "sellerName": "Seller Name",
  "caption": "Short caption",
  "bookings": 2,
  "favoriteId": 10,
  "isFavorite": true
}
```

Quirks to remember:
- `tags` is the **property type string** (`propertyType`), while `tag_list` is the actual string array of tags.
- `location` is the location name (falls back to `address` when no linked location). `location_id` is `null` when unlinked.
- `categories` is an array of names, or `null` when empty.
- `discounted_price` applies the linked discount percentage when active and not expired; otherwise equals `price`. Prices are integers in **Toman**.
- `favoriteId` / `isFavorite` are populated only when a valid Bearer token is sent (otherwise `null` / `false`).
- `num_comments` and `bookings` are counts.
- `photos` is an array of relative URLs (`/uploads/house/...`); prepend `BASE_URL`.

### GET `/api/houses`
- **Auth:** optional Bearer
- **Query params:**
  | Param | Type / values | Default | Notes |
  | --- | --- | --- | --- |
  | `page` | integer ≥ 1 | `1` | |
  | `limit` | integer 1–100 | `12` | |
  | `sort` | `last_updated` \| `price` \| `area` \| `created_at` | `last_updated` | `area` maps to `createdAt` (there is no area column) |
  | `order` | `ASC` / `DESC` | `DESC` | Anything other than `ASC` becomes `DESC` |
  | `transactionType` or `transaction_type` | `reservation` \| `rental` \| `mortgage` \| `direct_purchase` | — | `sell` / `for_sale` aliases allowed |
  | `propertyType` | `apartment` \| `villa` \| `land` \| `commercial` | — | `house` → `villa` |
  | `minPrice` | number | — | Price range filter (Toman, on raw `price`) |
  | `maxPrice` | number | — | |
  | `minArea` | number | — | Area range filter on `area` (square meters) |
  | `maxArea` | number | — | |
  | `search` | string | — | Case-insensitive contains on title/caption/address |
  | `location` | string or numeric id | — | Matches address or location name contains, or `locationId` if digits |
  | `category` | string | — | Exact category name, case-insensitive |
- **Response `200`:**
  ```json
  { "houses": [ /* House objects */ ], "totalCount": 42 }
  ```
  No `page`/`totalPages` fields — compute pages on the client from `totalCount` and `limit`.
- **Errors:** `400 VALIDATION_ERROR`.

### GET `/api/houses/seller/user`
- **Auth:** `Bearer seller|admin`
- **Query params:** same as `GET /api/houses`, except `limit` default is **`6`**.
- **Behavior:** always filters `sellerId` = the logged-in user's ID (also for admins).
- **Response `200`:** `{ "houses": [...], "totalCount": 42 }`

### GET `/api/houses/:id`
- **Auth:** optional Bearer
- **Params:** `id`
- **Response `200`:** House object (top level, no wrapper).
- **Errors:** `404 HOUSE_NOT_FOUND`.

### GET `/api/houses/:id/availability`
- **Auth:** optional Bearer
- **Params:** `id`
- **Query params:**
  - `startDate` — `YYYY-MM-DD` (required)
  - `endDate` — `YYYY-MM-DD` (required, must be after `startDate`)
- **Behavior:** checks overlapping bookings with status `pending` or `confirmed`.
- **Response `200`:**
  ```json
  { "available": true, "houseId": 1, "startDate": "2026-05-01", "endDate": "2026-05-04" }
  ```
- **Errors:** `409 HOUSE_UNAVAILABLE` (if a conflicting booking exists), `404 HOUSE_NOT_FOUND`, `400 VALIDATION_ERROR`.

### GET `/api/houses/:id/comments`
- **Auth:** public
- **Params:** `id`
- **Query params:**
  - `page` default `1`
  - `limit` default `20`, max `100`
  - `order` `ASC` / `DESC` default `DESC` (sorts by `createdAt`)
- **Response `200`:**
  ```json
  {
    "comments": [
      {
        "id": 1,
        "house_id": 1,
        "title": "Great",
        "caption": "Very nice place",
        "rating": "5",
        "created_at": "2026-01-01T00:00:00.000Z",
        "parent_comment_id": null,
        "user": { "firstName": "Ali", "lastName": "Rezaei", "profilePicture": null },
        "parent_comment": null
      }
    ],
    "totalCount": 7
  }
  ```
  - `rating` is returned as a **string** here.
  - `parent_comment` is `null` or the same comment shape (without `parent_comment`).
  - Returns comments of all statuses (no status filter in this endpoint).
- **Errors:** `404 HOUSE_NOT_FOUND`.

### POST `/api/houses`
- **Auth:** `Bearer seller|admin`
- **Body (JSON):**
  ```json
  {
    "title": "Cozy Villa",
    "price": 2000000,
    "area": 120,
    "capacity": 4,
    "transaction_type": "rental",
    "transactionType": "rental",
    "categories": ["villa", "luxury"],
    "category": "villa",
    "propertyType": "villa",
    "property_type": "villa",
    "caption": "Short caption",
    "address": "Tehran, ...",
    "lat": 35.6892,
    "lng": 51.389,
    "location": [{ "lat": 35.6892, "lng": 51.389 }],
    "rooms": 3,
    "bathrooms": 2,
    "parking": 1,
    "yard_type": "PrivateYard",
    "yardType": "PrivateYard",
    "tags": ["pool", "city view"],
    "photos": null,
    "existingPhotos": null,
    "locationId": 2,
    "discountId": 1
  }
  ```
  Required: `title` (non-empty), `price` (int ≥ 0), `address` (non-empty).
  Optional with defaults: `caption` `""`, `capacity/rooms/bathrooms/parking` `0`, `transactionType` `reservation`, `propertyType` inferred from categories or `apartment`, `yardType` `null`, `tags` `[]`.
  - `categories` / `category` values are passed to the `Category` table (upserted by name) and linked to the house.
  - `location` can be an array of `{ lat, lng }` (first item fills missing `lat`/`lng`) or a string (ignored for coordinates).
  - `photos` is accepted by validation but ignored by this endpoint (use the photo upload endpoint).
  - `existingPhotos` is ignored on create; on update it replaces the photo list (see below).
  - Category names that match a property type also infer `propertyType` when it is not sent.
- **Response `201`:** House object + `"message": "House created successfully"`.
- **Errors:** `404 LOCATION_NOT_FOUND`, `404 DISCOUNT_NOT_FOUND`, `400 VALIDATION_ERROR`.

### PUT `/api/houses/:id`
- **Auth:** Bearer; allowed if the logged-in user is the house's seller (`sellerId`) or an `admin`; else `403 FORBIDDEN`.
- **Params:** `id`
- **Body (JSON):** any subset of the create body fields (at least one field required).
  - Sending `categories` or `category` **replaces** all existing house categories.
  - Sending `lat`, `lng`, or `location` array updates coordinates.
  - Sending `existingPhotos` (array of photo URLs, may be empty) **replaces** the photo list: photos whose URL is not in the array are deleted from the DB and from `/uploads/house/`. Kept photos are reordered to match the array, and the first one becomes `isMain`. New photos are then added with `POST /api/houses/upload/photos/:id`.
- **Response `200`:** updated House object + `"message": "House updated successfully"`.
- **Errors:** `404 HOUSE_NOT_FOUND`, `403 FORBIDDEN`, `404 LOCATION_NOT_FOUND`, `404 DISCOUNT_NOT_FOUND`, `400 VALIDATION_ERROR` (`"At least one field must be provided"`).

### PATCH `/api/houses/:id/status`
- **Auth:** Bearer; allowed for the house's seller or an `admin`.
- **Params:** `id`
- **Body (JSON):** `{ "status": "active" | "inactive" }`
- **Behavior:** sets `isActive` (`active` → `true`, `inactive` → `false`). The House object exposes `status` and `isActive`.
- **Response `200`:** `{ "id": 1, "status": "active", "message": "House status updated" }`
- **Errors:** `404 HOUSE_NOT_FOUND`, `403 FORBIDDEN`, `400 VALIDATION_ERROR`.

### DELETE `/api/houses/:id`
- **Auth:** Bearer; allowed for the house's seller or an `admin`.
- **Params:** `id`
- **Behavior:** deletes the house (cascade deletes photos, categories, bookings, comments, favorites) and removes `/uploads/house/...` files.
- **Response `200`:** `{ "id": 1, "message": "House deleted successfully" }`
- **Errors:** `404 HOUSE_NOT_FOUND`, `403 FORBIDDEN`.

### POST `/api/houses/upload/photos/:id`
- **Auth:** Bearer; allowed for the house's seller or an `admin`.
- **Params:** `id`
- **Body:** `multipart/form-data`, field **`photos`**, up to **10** files, max **5 MB** each, types `image/jpeg`, `image/png`, `image/webp`.
- **Behavior:** appends photos with increasing `sortOrder`; the first ever photo is `isMain: true`.
- **Response `200`:**
  ```json
  { "houseId": 1, "photos": ["/uploads/house/<uuid>.jpg"], "message": "Photos uploaded successfully" }
  ```
- **Errors:** `400 FILE_REQUIRED`, `400 INVALID_FILE_TYPE`, `404 HOUSE_NOT_FOUND`, `403 FORBIDDEN`.

---

## 6. Locations — `/api/locations`

### GET `/api/locations`
- **Auth:** public
- **Query params:**
  - `page` default `1`
  - `limit` default `20`, max `100`
  - `order` `ASC` / `DESC`, default **`ASC`** (sorts by `name`; any non-`DESC` value becomes `ASC`)
  - `search` — case-insensitive contains on `name`
- **Response `200`:**
  ```json
  {
    "data": [{ "id": 1, "name": "Tehran", "lat": 35.6892, "lng": 51.389 }],
    "totalCount": 10,
    "page": 1,
    "limit": 20,
    "total": 10,
    "totalPage": 1
  }
  ```
  (Yes, both `totalCount` and `total`, plus `page`/`limit`/`totalPage` top level.)

### GET `/api/locations/:id`
- **Auth:** public
- **Params:** `id`
- **Behavior:** first looks up a `Location` by id. If not found, it falls back to treating `id` as a **house id** and returns the house's coordinates (when the house has non-null `lat`/`lng`).
- **Response `200`:** `{ "id": 1, "name": "Tehran", "lat": 35.6892, "lng": 51.389 }`
- **Errors:** `404 LOCATION_NOT_FOUND`.

---

## 7. Categories — `/api/categories`

### GET `/api/categories`
- **Auth:** public
- **Query params:**
  - `page` default `1`
  - `limit` default `50`, max `100`
  - `order` `ASC` / `DESC`, default `ASC` (sorts by `name`)
- **Response `200`:**
  ```json
  {
    "data": [{ "id": 1, "name": "villa" }],
    "totalCount": 5,
    "page": 1,
    "limit": 50,
    "total": 5,
    "totalPage": 1
  }
  ```

---

## 8. Favorites — `/api/favorites`

### POST `/api/favorites`
- **Auth:** Bearer
- **Body (JSON):**
  ```json
  { "house_id": 1, "user_id": 5 }
  ```
  - `house_id` required, positive integer.
  - `user_id` is accepted by validation but **ignored** — the favorite always belongs to the logged-in user.
- **Behavior:** idempotent upsert — adding an already-favorited house returns the existing row (`201`).
- **Response `201`:**
  ```json
  { "id": 10, "userId": 5, "houseId": 1, "message": "Added to favorites" }
  ```
- **Errors:** `404 HOUSE_NOT_FOUND`.

### DELETE `/api/favorites/:favoriteId`
- **Auth:** Bearer (favorite owner or `admin`)
- **Params:** `favoriteId`
- **Response `200`:** `{ "id": 10, "message": "Removed from favorites" }`
- **Errors:** `404 FAVORITE_NOT_FOUND`, `403 FORBIDDEN`.

### GET `/api/favorites/user/:userId`
- **Auth:** Bearer (the user themself or `admin`; else `403 FORBIDDEN`)
- **Params:** `userId`
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort` accepted but **not used** (always sorts by favorite `createdAt`)
  - `order` `ASC` / `DESC`, default `DESC`
  - `propertyType` — filter on house property type (`house` → `villa`)
  - `location` — contains match on house address or location name
  - `minPrice`, `maxPrice` — number filters on house `price`
- **Response `200`:**
  ```json
  {
    "data": [
      {
        "id": 10,
        "user_id": 5,
        "createdAt": "2026-01-01T00:00:00.000Z",
        "house": {
          "id": 1,
          "title": "Cozy Villa",
          "address": "Tehran, ...",
          "price": 2000000,
          "photos": ["/uploads/house/<uuid>.jpg"]
        }
      }
    ],
    "totalCount": 1,
    "totalPages": 1,
    "currentPage": 1
  }
  ```
  - `house.photos` contains at most the first photo (main-ish, ordered by `sortOrder`), as an array.
- **Errors:** `403 FORBIDDEN`.

---

## 9. Comments — `/api/comments`

### POST `/api/comments`
- **Auth:** Bearer
- **Body (JSON):**
  ```json
  {
    "house_id": 1,
    "title": "Great stay",
    "caption": "Very clean and quiet",
    "rating": 5,
    "parent_comment_id": null
  }
  ```
  - Required: `house_id`, `title`, `caption`.
  - `rating`: integer 1–5, default `5`.
  - `parent_comment_id`: optional; if sent, the parent must exist and belong to the same house.
- **Behavior:** creates the comment with status `approved` (default), then recomputes the house `rate` from approved comments.
- **Response `201`:**
  ```json
  {
    "id": 1,
    "house_id": 1,
    "user_id": 5,
    "title": "Great stay",
    "caption": "Very clean and quiet",
    "rating": 5,
    "parent_comment_id": null,
    "status": "approved",
    "created_at": "2026-01-01T00:00:00.000Z",
    "message": "Comment created successfully"
  }
  ```
  `rating` is a **number** here (it is a string in list responses).
- **Errors:** `404 HOUSE_NOT_FOUND`, `404 COMMENT_NOT_FOUND` (bad parent), `400 VALIDATION_ERROR`.

### GET `/api/comments`
- **Auth:** public
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort`: `created_at` \| `createdAt` \| `rating`, default `created_at`
  - `order` `ASC` / `DESC`, default `DESC`
  - `house_id` (number, optional)
  - `rating` (number, optional)
- **Behavior:** returns only comments with status `approved`.
- **Response `200`:**
  ```json
  {
    "comments": [
      {
        "id": 1,
        "house_id": 1,
        "title": "Great stay",
        "caption": "Very clean",
        "rating": "5",
        "created_at": "2026-01-01T00:00:00.000Z",
        "parent_comment_id": null,
        "user": { "firstName": "Ali", "lastName": "Rezaei", "profilePicture": null },
        "parent_comment": null
      }
    ],
    "totalCount": 12,
    "currentPage": 1,
    "totalPages": 2
  }
  ```

### GET `/api/comments/seller/:sellerId`
- **Auth:** `Bearer seller|admin`; the caller must be that seller (`req.user.userId === sellerId`) or an `admin`.
- **Params:** `sellerId`
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort`: default `created_at`; `rating` sorts by rating, anything else by `createdAt`
  - `order` `ASC` / `DESC`, default `DESC`
  - `rating` (number, optional)
- **Behavior:** returns comments on all houses owned by that seller.
- **Response `200`:**
  ```json
  {
    "comments": [
      {
        "id": 1,
        "house_id": 1,
        "title": "Great stay",
        "caption": "Very clean",
        "rating": "5",
        "created_at": "2026-01-01T00:00:00.000Z",
        "parent_comment_id": null,
        "user": { "firstName": "Ali", "lastName": "Rezaei", "profilePicture": null },
        "house": { "id": 1, "title": "Cozy Villa", "address": "Tehran, ..." },
        "status": "تایید شده"
      }
    ],
    "totalCount": 3,
    "currentPage": 1,
    "totalPages": 1
  }
  ```
  - `status` is translated to Persian: `pending` → `"در انتظار"`, `approved` → `"تایید شده"`, `rejected` → `"لغو شده"`.
- **Errors:** `403 FORBIDDEN`.

### DELETE `/api/comments/:commentId`
- **Auth:** Bearer; allowed for the comment author, the seller who owns the house, or an `admin`.
- **Params:** `commentId`
- **Behavior:** deletes the comment and recomputes the house rating.
- **Response `200`:** `{ "id": 1, "message": "Comment deleted successfully" }`
- **Errors:** `404 COMMENT_NOT_FOUND`, `403 FORBIDDEN`.

---

## 10. Bookings — `/api/bookings`

### Booking object shape (`Booking`)
```json
{
  "id": 1,
  "user_id": 5,
  "houseId": 1,
  "reservedDates": ["2026-05-01", "2026-05-04"],
  "traveler_details": [
    {
      "id": 1,
      "firstName": "Ali",
      "lastName": "Rezaei",
      "gender": "male",
      "birthDate": "1990-01-01",
      "nationalId": "0012345678"
    }
  ],
  "status": "pending",
  "sharedEmail": "user@example.com",
  "sharedMobile": "09123456789",
  "totalPrice": 5400000,
  "personCount": 2,
  "discountCode": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "created_at": "2026-01-01T00:00:00.000Z",
  "updated_at": "2026-01-01T00:00:00.000Z",
  "house": {
    "id": 1,
    "title": "Cozy Villa",
    "address": "Tehran, ...",
    "price": 2000000,
    "photos": ["/uploads/house/<uuid>.jpg"],
    "sellerId": 3
  }
}
```
- `gender` is `""` in serialized output when the traveler's gender is null.
- `reservedDates` is `[checkIn, checkOut]` in `YYYY-MM-DD`.
- `totalPrice` = effective nightly price (discount applied) × number of nights, integer Toman.
- Both camelCase and snake_case timestamps are included.

### POST `/api/bookings`
- **Auth:** Bearer
- **Body (JSON):**
  ```json
  {
    "houseId": 1,
    "reservedDates": ["2026-05-01", "2026-05-04"],
    "traveler_details": [
      {
        "firstName": "Ali",
        "lastName": "Rezaei",
        "gender": "male",
        "birthDate": "1990-01-01",
        "nationalId": "0012345678"
      }
    ],
    "sharedEmail": "user@example.com",
    "sharedMobile": "09123456789"
  }
  ```
  - `reservedDates` must be exactly two `YYYY-MM-DD` strings with `checkOut > checkIn`.
  - `traveler_details` must contain at least 1 traveler.
  - `gender` is optional (`male` / `female`).
  - `sharedMobile` just needs min 3 chars.
  - `personCount`: optional positive integer; stored on the booking and returned as `personCount`.
  - `discountCode`: optional string; must match an active, non-expired `Discount.code` (case-insensitive). When valid, its percentage replaces the house's linked discount for the price calculation. Unknown/expired codes return `400 INVALID_DISCOUNT_CODE`.
- **Behavior:** checks overlap against bookings with status `pending` or `confirmed`; creates the booking with status `pending`.
- **Response `201`:** Booking object + `"message": "Booking created successfully"`.
- **Errors:** `404 HOUSE_NOT_FOUND`, `409 HOUSE_UNAVAILABLE`, `400 VALIDATION_ERROR`.

### GET `/api/bookings`
- **Auth:** Bearer
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort`: `created_at` \| `createdAt` \| `updated_at` \| `updatedAt` \| `checkIn` \| `totalPrice`, default `created_at`
  - `order` `ASC` / `DESC`, default `DESC`
  - `status`: `pending` \| `confirmed` \| `cancelled` \| `completed`
  - `search` — contains on `sharedEmail`, `sharedMobile`, or house title
  - `startDate` / `endDate` — `YYYY-MM-DD`
    - both sent: filter `checkIn` between them (inclusive)
    - only `startDate`: `checkIn >= startDate`
    - only `endDate`: `checkOut <= endDate`
- **Scope by role:**
  - `buyer`: own bookings (`userId = me`)
  - `seller`: own bookings OR bookings on their houses
  - `admin`: all bookings
- **Response `200`:**
  ```json
  {
    "data": [ /* Booking objects */ ],
    "totalCount": 4,
    "currentPage": 1,
    "totalPages": 1
  }
  ```

### GET `/api/bookings/:id`
- **Auth:** Bearer; allowed for booking owner, the house seller, or `admin`.
- **Params:** `id`
- **Response `200`:** Booking object (top level).
- **Errors:** `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`.

### DELETE `/api/bookings/:id`
- **Auth:** Bearer; same access rule as `GET /api/bookings/:id`.
- **Params:** `id`
- **Behavior:** hard-deletes the booking (cascades travelers and payments).
- **Response `200`:** `{ "id": 1, "message": "Booking deleted successfully" }`
- **Errors:** `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`.

### POST `/api/bookings/:id/continue`
- **Auth:** Bearer; same access rule as `GET /api/bookings/:id`.
- **Params:** `id`
- **Behavior:** sets status `pending` → `confirmed`. Only valid from `pending`.
- **Response `200`:** `{ "id": 1, "status": "confirmed", "message": "Booking confirmed successfully" }`
- **Errors:** `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`, `400 INVALID_STATUS_CHANGE`.

### POST `/api/bookings/:id/cancel`
- **Auth:** Bearer; same access rule as `GET /api/bookings/:id`.
- **Params:** `id`
- **Behavior:** allowed from `pending` or `confirmed`; sets status `cancelled` and marks all `pending` payments of that booking as `failed` (in one transaction).
- **Response `200`:** `{ "id": 1, "status": "cancelled", "message": "Booking cancelled successfully" }`
- **Errors:** `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`, `400 INVALID_STATUS_CHANGE`.

---

## 11. Payments — `/api/payments`

### Payment object shape (`Payment`)
```json
{
  "id": 1,
  "userId": 5,
  "bookingId": 1,
  "amount": 5400000,
  "description": "Booking payment",
  "status": "pending",
  "paymentUrl": "https://sandbox.zarinpal.com/pg/StartPay/<authority>",
  "transactionId": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```
Amounts are integer **Toman** (`currency: "IRT"` sent to Zarinpal sandbox).

### POST `/api/payments`
- **Auth:** Bearer (booking owner or `admin`)
- **Body (JSON):**
  ```json
  {
    "amount": 0,
    "description": "Booking payment",
    "callbackUrl": "https://backend.example.com/api/payments/callback",
    "bookingId": 1
  }
  ```
  - `bookingId` required.
  - `amount`: default `0`; when `0`, the booking's `totalPrice` is used. Must end up > 0.
  - `description`: default `"Booking payment"`.
  - `callbackUrl`: default `${BASE_URL}/api/payments/callback`.
- **Behavior:**
  - Rejects a `cancelled` booking (`400 BOOKING_CANCELLED`).
  - Creates a `pending` Payment row, then calls Zarinpal `request.json`.
  - On success, stores `paymentUrl` and `authority`.
  - If the gateway fails, marks the payment `failed` and throws the gateway error.
- **Response `201`:**
  ```json
  {
    "paymentId": 1,
    "paymentUrl": "https://sandbox.zarinpal.com/pg/StartPay/<authority>",
    "authority": "<authority>",
    "message": "Payment created successfully"
  }
  ```
  Redirect the user to `paymentUrl`.
- **Errors:** `404 BOOKING_NOT_FOUND`, `403 FORBIDDEN`, `400 BOOKING_CANCELLED`, `400 INVALID_AMOUNT`, `502 GATEWAY_UNAVAILABLE`, `502 GATEWAY_REQUEST_FAILED`.

### GET `/api/payments/callback`
- **Auth:** public (called by the payment gateway redirect)
- **Query params:**
  - `Authority` — required (exact spelling, capital A)
  - `Status` — required (exact spelling, capital S; `"OK"` means success)
- **Behavior:**
  - Finds payment by `authority`; `404 PAYMENT_NOT_FOUND` if unknown.
  - Idempotent: if the payment is not `pending`, redirects based on its current state.
  - If `Status !== "OK"`: marks payment `failed`, cancels the booking if it was `pending`.
  - Otherwise calls Zarinpal `verify.json` (codes `100` and `101` mean verified).
    - Verified: payment → `completed` with `transactionId = ref_id`; booking `pending` → `confirmed`.
    - Not verified: payment → `failed`; booking `pending` → `cancelled`.
  - **Response is a `302` redirect (not JSON)** to:
    `${FRONTEND_URL first value}/dashboard?payment=success&bookingId=1`
    or `...?payment=failed&bookingId=1`.
  - The first origin in `FRONTEND_URL` is used (default `http://localhost:3000`).
- **Errors:** `400 VALIDATION_ERROR` (missing query params), `404 PAYMENT_NOT_FOUND`, `502 GATEWAY_UNAVAILABLE`.

### GET `/api/payments`
- **Auth:** Bearer
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort`: `createdAt` \| `created_at` \| `amount` \| `status`, default `createdAt`
  - `order` `ASC` / `DESC`, default `DESC`
  - `status`: `pending` \| `completed` \| `failed` \| `refunded`
- **Scope:** normal users see only their own payments; `admin` sees all.
- **Response `200`:**
  ```json
  {
    "payments": [ /* Payment objects */ ],
    "totalCount": 3,
    "currentPage": 1,
    "totalPages": 1
  }
  ```

### GET `/api/payments/seller-houses`
- **Auth:** `Bearer seller|admin`
- **Query params:** same as `GET /api/payments`.
- **Scope:** sellers see payments whose booking's house belongs to them; `admin` sees all.
- **Response `200`:**
  ```json
  {
    "payments": [
      {
        "id": 1,
        "userId": 5,
        "bookingId": 1,
        "amount": 5400000,
        "description": "Booking payment",
        "status": "completed",
        "paymentUrl": "...",
        "transactionId": "123456",
        "createdAt": "...",
        "updatedAt": "...",
        "booking": {
          "id": 1,
          "houseId": 1,
          "reservedDates": ["2026-05-01", "2026-05-04"],
          "traveler_details": [
            { "firstName": "Ali", "lastName": "Rezaei", "gender": "male", "birthDate": "1990-01-01", "nationalId": "0012345678" }
          ],
          "status": "confirmed",
          "sharedEmail": "user@example.com",
          "sharedMobile": "09123456789",
          "createdAt": "...",
          "house": { "id": 1, "title": "Cozy Villa", "sellerId": 3, "sellerName": "Seller Name" }
        }
      }
    ],
    "totalCount": 1,
    "currentPage": 1,
    "totalPages": 1
  }
  ```

---

### GET `/api/payments/:id`
- **Auth:** Bearer; allowed for the payment owner, the seller of the booking's house, or an `admin`.
- **Params:** `id`
- **Response `200`:** Payment object. When the caller is a `seller` or `admin`, the `booking` object (same shape as in `GET /api/payments/seller-houses`) is included.
- **Errors:** `404 PAYMENT_NOT_FOUND`, `403 FORBIDDEN`.

### GET `/api/payments/seller-summary`
- **Auth:** `Bearer seller|admin`
- **Query params:** none
- **Behavior:** sums `completed` payments scoped to the logged-in seller's houses (`admin`: all houses). `currentIncome` = this calendar month, `lastMonthIncome` = previous calendar month, `totalIncome` = all time, `payableBalance` = total completed income. All values are integer Toman.
- **Response `200`:**
  ```json
  { "currentIncome": 115000000, "lastMonthIncome": 115000000, "totalIncome": 115000000, "payableBalance": 115000000 }
  ```
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN`.

## 12. Notifications — `/api/notifications`

### Notification object shape
```json
{
  "id": 1,
  "userId": 5,
  "title": "Booking confirmed",
  "message": "Your booking is confirmed",
  "type": "info",
  "data": {},
  "isRead": false,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z",
  "created_at": "2026-01-01T00:00:00.000Z",
  "updated_at": "2026-01-01T00:00:00.000Z"
}
```

### GET `/api/notifications/:userId`
- **Auth:** Bearer (the user themself or `admin`; else `403 FORBIDDEN`)
- **Params:** `userId`
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort`: `createdAt` \| `created_at`, default `createdAt` (accepted but always sorts by `createdAt`)
  - `order` `ASC` / `DESC`, default `DESC`
  - `isRead` — string `"true"` or `"false"` (optional filter)
- **Response `200`:**
  ```json
  {
    "data": [ /* Notification objects */ ],
    "totalCount": 5,
    "currentPage": 1,
    "totalPages": 1
  }
  ```
- **Errors:** `403 FORBIDDEN`.

### PUT `/api/notifications/:notificationId/read` and PATCH `/api/notifications/:notificationId/read`
- **Auth:** Bearer (notification owner or `admin`)
- **Params:** `notificationId`
- **Body:** none
- **Behavior:** marks the notification `isRead: true`. Both `PUT` and `PATCH` exist and do the same thing.
- **Response `200`:** `{ "id": 1, "isRead": true, "message": "Notification marked as read" }`
- **Errors:** `404 NOTIFICATION_NOT_FOUND`, `403 FORBIDDEN`.

---

## 13. Blogs — `/api/blogs`

### GET `/api/blogs`
- **Auth:** public
- **Query params:**
  - `page` default `1`
  - `limit` default `6`, max `100`
  - `sort`: `created_at` \| `createdAt` \| `updated_at` \| `title`, default `created_at`
  - `order` `ASC` / `DESC`, default `DESC`
- **Response `200`:**
  ```json
  {
    "data": [
      {
        "id": 1,
        "title": "Blog title",
        "caption": "Short caption",
        "coverImage": "/uploads/blog/cover.jpg",
        "created_at": "2026-01-01T00:00:00.000Z",
        "updated_at": "2026-01-01T00:00:00.000Z",
        "estimated_reading_time": 5
      }
    ],
    "totalCount": 10,
    "currentPage": 1,
    "totalPages": 2
  }
  ```
  - The list **omits `content`** — fetch the detail endpoint for the full post.

### GET `/api/blogs/:id`
- **Auth:** public
- **Params:** `id`
- **Response `200`:**
  ```json
  {
    "id": 1,
    "title": "Blog title",
    "caption": "Short caption",
    "content": "Full HTML/text content",
    "coverImage": "/uploads/blog/cover.jpg",
    "created_at": "2026-01-01T00:00:00.000Z",
    "updated_at": "2026-01-01T00:00:00.000Z",
    "estimated_reading_time": 5
  }
  ```
- **Errors:** `404 BLOG_NOT_FOUND`.

---

## 14. Contact — `/api/contact-us`

### POST `/api/contact-us`
- **Auth:** optional Bearer (if a valid token is sent, the message is linked to that user; otherwise `userId` is `null`)
- **Body (JSON):**
  ```json
  { "title": "Question", "message": "Hello...", "email": "user@example.com", "fullname": "Ali Rezaei" }
  ```
  `title` and `message` are required, non-empty. `email` (valid email) and `fullname` are optional and stored with the message.
- **Response `201`:**
  ```json
  {
    "id": 1,
    "title": "Question",
    "message": "Hello...",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
  ```
  No `message` confirmation field is added by this handler.

---

## 15. Dashboard — `/api/dashboard`

### GET `/api/dashboard/summary`
- **Auth:** Bearer (any role: `buyer`, `seller`, `admin`)
- **Query params:** none
- **Response `200`:**
  ```json
  {
    "houses": 12,
    "bookings": {
      "conformedBookings": 3,
      "pendingBookings": 2,
      "bookingCount": 7,
      "canceledBookings": 2
    }
  }
  ```
- **Notes:**
  - **`conformedBookings` is intentionally misspelled** with an `n` to match the frontend. Do not rename it.
  - Role scoping:
    - `houses`: buyer and admin get total house count; seller gets count of their own houses.
    - `bookings`: buyer sees counts of their own bookings; seller sees counts of bookings on their houses; admin sees all.
- **Errors:** `401 UNAUTHORIZED` (no/invalid token), `403 FORBIDDEN` (only if role guard is changed in the future).

---

## 16. Admin — `/api/admin`

Every route under `/api/admin` requires:
- **Auth:** `Bearer admin` (applied via `admin_route.use(authenticate, authorize(["admin"]))`). Non-admin → `403 FORBIDDEN`; missing/invalid token → `401 UNAUTHORIZED`.

### Admin user object shape
```json
{
  "id": 1,
  "role": "buyer",
  "membershipDate": null,
  "email": "user@example.com",
  "phoneNumber": "09123456789",
  "emailVerified": true,
  "fullName": "Ali Rezaei",
  "firstName": "Ali",
  "lastName": "Rezaei",
  "profilePicture": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

### GET `/api/admin/dashboard`
- **Auth:** `Bearer admin`
- **Response `200`:**
  ```json
  {
    "totalUsers": 50,
    "totalHouses": 12,
    "totalBookings": 30,
    "averageRating": 4.3
  }
  ```
  `averageRating` is the average `House.rate`, rounded to 1 decimal.

### GET `/api/admin/users`
- **Auth:** `Bearer admin`
- **Query params:**
  - `page` default `1`
  - `limit` default `10`, max `100`
  - `sort`: `createdAt` \| `created_at` \| `email` \| `role` \| `fullName`, default `createdAt`
  - `order` `ASC` / `DESC`, default `DESC`
  - `email` — case-insensitive contains
  - `role`: `buyer` \| `seller` \| `admin`
  - `membershipDate` — contains match
  - `search` — case-insensitive contains on email, phoneNumber, fullName, firstName, lastName
- **Response `200`:**
  ```json
  {
    "data": [ /* Admin user objects */ ],
    "totalCount": 50,
    "currentPage": 1,
    "totalPages": 5
  }
  ```

### PUT `/api/admin/users/:id`
- **Auth:** `Bearer admin`
- **Params:** `id`
- **Body (JSON, all optional):**
  ```json
  {
    "email": "new@example.com",
    "fullName": "Ali Rezaei",
    "firstName": "Ali",
    "lastName": "Rezaei",
    "phoneNumber": "09123456789",
    "emailVerified": true,
    "membershipDate": "1403/01/01",
    "profilePicture": "/uploads/avatar/x.jpg"
  }
  ```
  `membershipDate` and `profilePicture` can be `null`.
- **Response `200`:** Admin user object + `"message": "User updated successfully"`.
- **Errors:** `404 USER_NOT_FOUND`, `409 EMAIL_ALREADY_EXISTS`, `409 PHONE_ALREADY_EXISTS`.

### PUT `/api/admin/users/:id/role`
- **Auth:** `Bearer admin`
- **Params:** `id`
- **Body:** none
- **Behavior:** promotes the user one step: `buyer` → `seller`, `seller` → `admin`. Calling it on an `admin` keeps `admin` (the code sets `nextRole = user.role === "buyer" ? "seller" : "admin"`).
- **Response `200`:** updated Admin user object + `"message": "User role updated successfully"`.
- **Errors:** `404 USER_NOT_FOUND`.

### DELETE `/api/admin/users/:id`
- **Auth:** `Bearer admin`
- **Params:** `id`
- **Behavior:** cannot delete your own account. Deleting a user cascades their refresh token, houses, bookings, favorites, comments, payments, notifications, contact messages.
- **Response `200`:** `{ "id": 5, "message": "User deleted successfully" }`
- **Errors:** `400 CANNOT_DELETE_SELF`, `404 USER_NOT_FOUND`.

---

## 16b. Properties — `/api/properties`

### GET `/api/properties/search`
- **Auth:** optional Bearer (fills `isFavorite` / `favoriteId`).
- **Query params:**
  | Param | Type / values | Notes |
  | --- | --- | --- |
  | `type` | `rent` \| `buy` \| `reserve` | required; maps to `rental`, `direct_purchase`, `reservation` |
  | `locationId` | positive integer | required; `404 LOCATION_NOT_FOUND` if unknown |
  | `numberOfPeople` | positive integer | required; filters `capacity >= numberOfPeople` |
  | `checkInDate` | `YYYY-MM-DD` | optional; used with `checkOutDate` |
  | `checkOutDate` | `YYYY-MM-DD` | optional; must be after `checkInDate` |
- **Behavior:** filters houses by mapped `transactionType`, `locationId` and capacity. When both dates are sent, excludes houses with overlapping `pending` or `confirmed` bookings. Sorted by `updatedAt` descending.
- **Response `200`:** `{ "houses": [ /* House objects */ ], "totalCount": 0 }`
- **Errors:** `400 VALIDATION_ERROR`, `404 LOCATION_NOT_FOUND`.

## 16c. Wallet — `/api/wallet`

All routes require Bearer. Amounts are integers in Toman.

### GET `/api/wallet`
- **Response `200`:** `{ "balance": 0 }` (no wallet row yet returns `0`).

### POST `/api/wallet/top-up`
- **Body (JSON):** `{ "amount": 100000 }` (`amount` positive integer)
- **Behavior:** creates a pending wallet top-up and a Zarinpal payment request; callback is `${BASE_URL}/api/wallet/callback`.
- **Response `201`:** `{ "paymentId": 1, "paymentUrl": "https://...", "message": "Wallet top-up created successfully" }`
- **Errors:** `400 VALIDATION_ERROR`, `502 GATEWAY_UNAVAILABLE`, `502 GATEWAY_REQUEST_FAILED`.

### POST `/api/wallet/withdraw`
- **Body (JSON):** `{ "amount": 100000, "iban": "IR..." }`
- **Behavior:** checks wallet balance, deducts the amount, and creates a `pending` withdraw request.
- **Response `201`:** `{ "id": 1, "amount": 100000, "status": "pending", "message": "Withdraw request created successfully" }`
- **Errors:** `400 VALIDATION_ERROR`, `400 INSUFFICIENT_BALANCE`.

### GET `/api/wallet/callback`
- **Auth:** public (payment gateway redirect)
- **Query params:** `Authority`, `Status` (same as `/api/payments/callback`)
- **Behavior:** verifies the top-up with Zarinpal, marks it `completed`/`failed`, and on success increments the wallet balance.
- **Response:** `302` redirect to `${FRONTEND_URL first value}/dashboard?wallet=success|failed`.
- **Errors:** `404 PAYMENT_NOT_FOUND`, `400 VALIDATION_ERROR`.

## 17. Quick endpoint index

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/` | public |
| GET | `/health` | public |
| POST | `/api/auth/login` | public |
| POST | `/api/auth/register` | public |
| POST | `/api/auth/verify-email` | public |
| POST | `/api/auth/complete-registration` | public |
| POST | `/api/auth/forgot-password/request` | public |
| POST | `/api/auth/forgot-password/verify` | public |
| POST | `/api/auth/forgot-password/reset` | public |
| POST | `/api/auth/refresh` | refresh cookie or body token |
| POST | `/api/auth/logout` | Bearer |
| PUT | `/api/users/change-password` | Bearer |
| PUT | `/api/users/upload/picture` | Bearer (multipart `picture`) |
| GET | `/api/users/:id` | Bearer |
| PUT | `/api/users/:id/profile` | Bearer (self or admin) |
| GET | `/api/houses` | optional Bearer |
| GET | `/api/houses/seller/user` | Bearer seller\|admin |
| GET | `/api/houses/:id` | optional Bearer |
| GET | `/api/houses/:id/availability` | optional Bearer |
| GET | `/api/houses/:id/comments` | public |
| POST | `/api/houses` | Bearer seller\|admin |
| PUT | `/api/houses/:id` | Bearer (owner seller or admin) |
| DELETE | `/api/houses/:id` | Bearer (owner seller or admin) |
| POST | `/api/houses/upload/photos/:id` | Bearer (owner seller or admin; multipart `photos`) |
| PATCH | `/api/houses/:id/status` | Bearer (owner seller or admin) |
| GET | `/api/locations` | public |
| GET | `/api/locations/:id` | public |
| GET | `/api/categories` | public |
| POST | `/api/favorites` | Bearer |
| DELETE | `/api/favorites/:favoriteId` | Bearer (owner or admin) |
| GET | `/api/favorites/user/:userId` | Bearer (self or admin) |
| POST | `/api/comments` | Bearer |
| GET | `/api/comments` | public |
| GET | `/api/comments/seller/:sellerId` | Bearer seller\|admin |
| DELETE | `/api/comments/:commentId` | Bearer (author, house seller, or admin) |
| POST | `/api/bookings` | Bearer |
| GET | `/api/bookings` | Bearer (role-scoped) |
| GET | `/api/bookings/:id` | Bearer (owner, house seller, or admin) |
| DELETE | `/api/bookings/:id` | Bearer (owner, house seller, or admin) |
| POST | `/api/bookings/:id/continue` | Bearer (owner, house seller, or admin) |
| POST | `/api/bookings/:id/cancel` | Bearer (owner, house seller, or admin) |
| POST | `/api/payments` | Bearer (booking owner or admin) |
| GET | `/api/payments` | Bearer (own; admin all) |
| GET | `/api/payments/seller-houses` | Bearer seller\|admin |
| GET | `/api/payments/seller-summary` | Bearer seller\|admin |
| GET | `/api/payments/:id` | Bearer (owner, house seller, or admin) |
| GET | `/api/payments/callback` | public (302 redirect) |
| GET | `/api/properties/search` | optional Bearer |
| GET | `/api/wallet` | Bearer |
| POST | `/api/wallet/top-up` | Bearer |
| POST | `/api/wallet/withdraw` | Bearer |
| GET | `/api/wallet/callback` | public (302 redirect) |
| GET | `/api/notifications/:userId` | Bearer (self or admin) |
| PUT / PATCH | `/api/notifications/:notificationId/read` | Bearer (owner or admin) |
| GET | `/api/blogs` | public |
| GET | `/api/blogs/:id` | public |
| POST | `/api/contact-us` | optional Bearer |
| GET | `/api/dashboard/summary` | Bearer (any role) |
| GET | `/api/admin/dashboard` | Bearer admin |
| GET | `/api/admin/users` | Bearer admin |
| PUT | `/api/admin/users/:id` | Bearer admin |
| PUT | `/api/admin/users/:id/role` | Bearer admin |
| DELETE | `/api/admin/users/:id` | Bearer admin |

---

## 18. known gotchas checklist for frontend

1. Success payloads are **flat** (no `success`/`data` wrapper for objects); errors are wrapped as `{ success: false, message, error }`.
2. Pagination fields differ by endpoint — see each endpoint response.
3. `rating` in comment list/house-comment responses is a **string**; in `POST /api/comments` it is a **number**.
4. House `tags` = property type; actual tags are in `tag_list`.
5. Home summary uses **`conformedBookings`** (spelled with `n`).
6. `transactionType` includes the **`direct_purchase`** enum value; `sell`/`for_sale` inputs are normalized to it.
7. Uploaded files are returned as relative `/uploads/...` paths; prefix with `BASE_URL`.
8. Money values are integers in **Toman**, never decimals.
9. `POST /api/payments/callback` is a browser redirect endpoint that returns `302` to the frontend dashboard, not JSON.
10. `POST /api/auth/refresh` works with cookie or JSON body; rotate and store the new token if you use body mode.
11. `PUT /api/notifications/:id/read` and `PATCH /api/notifications/:id/read` are identical.
12. `GET /api/locations/:id` falls back to a house ID when no location matches.
13. House object includes `area`, `status` (`active`/`inactive`) and `isActive`.
14. `POST /api/payments/callback` and `GET /api/wallet/callback` are browser redirect endpoints (302), not JSON.
15. `POST /api/bookings` accepts optional `discountCode` and `personCount`; an invalid code returns `400 INVALID_DISCOUNT_CODE`.
16. Schema additions (`House.area`, `House.isActive`, `Discount.code`, `Booking.personCount`, `Booking.discountCode`, `ContactMessage.email`, `ContactMessage.fullname`, `Wallet`, `WalletTopUp`, `WithdrawRequest`) require syncing the database (for example `npx prisma db push` or a migration).
13. `GET /api/houses` and `GET /api/houses/seller/user` default limits differ (`12` vs `6`).
14. `authorize` in this version correctly returns `401` when `req.user` is missing and `403` for wrong roles.
15. No upload endpoint exists for blog cover images in this backend; `coverImage` must already be a URL stored in the database.
