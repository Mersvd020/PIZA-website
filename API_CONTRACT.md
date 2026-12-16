# API Contract — what this Next.js frontend expects from the backend

Derived from reading the frontend source (`src/util/service/**`, `src/types/**`, and the pages/components that call the API directly). The frontend does not define response types for most endpoints, so response shapes are **inferred from how the UI reads them**. Fields marked `(?)` are read by the UI but not confirmed by any type definition. Treat those as best-effort.

## 1. Conventions

### Base URL
- `process.env.NEXT_PUBLIC_API_URL` is used by `ApiClient` and most direct `fetch` calls. It is a host with no trailing slash. Every path below starts with `/api/...`.
- Two server actions hardcode `http://188.121.111.8:3003` instead (`POST /api/payments` and `PUT /api/users/upload/picture`). The backend must be reachable there too, or those two calls must be moved to the env var.
- `src/util/service/api/auth/login.ts` hardcodes `http://next.genzuni.website/api/auth/login`. The function (`loginManul`) is not imported anywhere, so it is dead code.

### Auth
| Mechanism | Detail |
|---|---|
| Token type | JWT, sent as `Authorization: Bearer <accessToken>` on every `ApiClient` request when a token exists. No `credentials: 'include'` is used, so the backend never receives the browser's cookies. |
| Where the frontend stores it | Cookie `auth_token` (set by Next, not the backend): `maxAge` 24h, `path=/`, `SameSite=Strict`, `Secure`. It is not `httpOnly` (the client reads it in `DashHeader`, `FavoriteButton` and others). A second cookie, `user_info`, holds a JSON copy of the decoded JWT payload. |
| Expected JWT claims | `id: number`, `email: string`, `role: "buyer"\|"seller"\|"admin"`, `name: string`, `profilePicture: string\|null`, `iat`, `exp`. `phone` is also read in `DashHeader`. The frontend decodes the token but never verifies it. |
| Refresh | `POST /api/auth/refresh` is defined (`AuthAPI.refresh`) but **never called**. There is no refresh flow. |
| Logout | The frontend only deletes its own cookies. `POST /api/auth/logout` is defined but **not called** (the call is commented out in `logoutAction.ts`). |
| 401 handling | A 401 inside a server action runs `redirect("/login")`. |
| Route guards (frontend only) | `/dashboard*` and `/reserving*` redirect to `/login` when the `auth_token` cookie is missing. The `proxy.ts` matcher only lists `/forgetPassword/`, `/register/` and `/reserving/`, so `/dashboard` guarding may not actually run. |

**Public vs protected.** "Public" below means the frontend sends no token on purpose, or the call works without one. `Api()` (the server-side factory) attaches the token whenever the cookie exists, even for public routes. For the endpoints marked public, the backend must accept an optional Bearer token and **may use it to personalize the response**, e.g. `favoriteId` and `isFavorite` on houses.

### Request encoding
- JSON requests send `Content-Type: application/json`. A body is only serialized when truthy.
- `putForm` and `postForm` send `multipart/form-data` (no manual content-type).
- `GET` query strings are built with `URLSearchParams`. Empty strings, `null` and `undefined` values are dropped. Array values are repeated as `key=a&key=b`.

### Response handling and error format
- `204` is treated as `null`.
- A response with `content-type` containing `application/json` is parsed as JSON. Anything else is read as plain text.
- Any non-2xx response becomes an `ApiError`. The only thing read from the body is `message`:

```json
// Error — any non-2xx
{ "message": "string (shown to the user; falls back to 'Request failed')" }
```

- `errors` or `details` fields are not read from the backend body. The status code drives the toast text: 400, 401, 403, 404 and 500 each have a Persian message, and anything else shows "unknown".
- Server actions wrap results as `{ success: boolean, status: number, data: <raw body> }`. On failure the wrapper returns `{ success:false, status, message, errors }`.
- **Important:** `status` is read from `response.status` of the *body*, with a fallback of `200`. A backend body containing a top-level `"status"` field is treated as the HTTP status. In `Reserve_Handler` the code compares `response.status === "pending"`, so a booking-creation response may contain `"status": "pending"` in the body.

### Pagination (as used by the UI)
There is no single shape. Observed variants:

| Endpoint family | Request params | Response fields read |
|---|---|---|
| Houses list | `page`, `limit`, `sort`, `order` | `{ houses: [...], totalCount: number }` |
| Blogs, favorites, bookings, notifications, admin users | `page`, `limit`, `sort`, `order` | `{ data: [...], totalCount: number }`. Favorites may also return `totalPages`. |
| Payments | `page`, `limit`, `sort`, `order` | `{ payments: [...], totalCount }` |
| Comments | `page`, `limit`, `sort`, `order` | `{ comments: [...], totalCount, currentPage, totalPages }` |
| Locations, categories | `page`, `order` | `{ data: [...] }` |

`order` is `"ASC"` or `"DESC"` (uppercase). Sort field names differ per resource (`created_at`, `createdAt`, `last_updated`, `price`, `amount`).

---

## 2. Auth

### POST `/api/auth/login` — public
Request:
```json
{ "email": "string", "password": "string" }
```
Success (200):
```json
{ "accessToken": "string (JWT; claims listed in section 1)" }
```
The frontend only reads `accessToken`. Errors: 401/400 with `{ "message": "..." }`.

### POST `/api/auth/register` — public (step 1: request email code)
```json
{ "email": "string" }
```
Success: must return a temp user id. `tempUserId` is passed to step 2. The UI reads it from the response, so I assume `{ "tempUserId": number, ... }`. The exact field name is `(?)`; confirm against `src/components/auth/*`.

### POST `/api/auth/verify-email` — public (step 2)
```json
{ "tempUserId": 0, "verificationCode": "string" }
```
Success: must return a `userId` for step 3. Shape `(?)`: `{ "userId": number }`.

### POST `/api/auth/complete-registration` — public (step 3)
Sent from the action as:
```json
{ "userId": 0, "phoneNumber": "string", "password": "string", "passwordRepeat": "string" }
```
`AuthAPI` types the body as `{userId, phoneNumber, password}`, but the action passes `passwordRepeat` too, so the backend must **tolerate or ignore the extra field**. Success body is not read.

### POST `/api/auth/forgot-password/request` — public
```json
{ "email": "string" }
```

### POST `/api/auth/forgot-password/verify` — public
```json
{ "email": "string", "code": "string" }
```

### POST `/api/auth/forgot-password/reset` — public
Sent from the action as:
```json
{ "email": "string", "password": "string", "passwordRepeat": "string" }
```
`AuthAPI` types the body as `{email, password}`. As above, extra `passwordRepeat` is sent.

### POST `/api/auth/logout` — protected (Bearer)
Defined, **never called**. No body.

### POST `/api/auth/refresh` — protected (Bearer)
Defined, **never called**. No body.

---

## 3. Users and profile

### GET `/api/users/:id` — protected (Bearer)
Path: `id: number`. Used for the profile page, the dashboard profile-percent, the reserve flow user info and the seller info on the detail page. Response fields read:
```json
{
  "id": 0,
  "email": "string",
  "phoneNumber": "string",
  "firstName": "string",
  "lastName": "string",
  "fullName": "string",
  "profilePicture": "string|null",
  "additionalPercentage": 0
}
```
`additionalPercentage` (profile completeness, 0–100) is read as `res.additionalPercentage` on the dashboard. The other field names are `(?)`.

The detail page calls this with `houseDetail.id` (a *house* id) as the user id. This looks like a frontend bug (probably meant `sellerId`), but the backend contract is still `GET /api/users/:id`.

### PUT `/api/users/:id/profile` — protected (Bearer)
```json
{
  "email": "string",
  "phone": "string",
  "address": "string",
  "buyingHistory": {},
  "sellingHistory": {}
}
```
Note the field is `phone` here but `phoneNumber` elsewhere.

### PUT `/api/users/change-password` — protected (Bearer)
Sent from the action as:
```json
{ "currentPassword": "string", "newPassword": "string", "repeatNewPassword": "string" }
```
`ProfileApi` types it as `{currentPassword, newPassword}`. `repeatNewPassword` is an extra field.

### PUT `/api/users/upload/picture` — protected (Bearer), multipart
Sent by `uploadAvatarAction` to the hardcoded host `http://188.121.111.8:3003`. Form field: `picture` (file).
Response read by the UI: `{ "avatarUrl": "string" }` `(?)`. The action returns the body unchanged on success. On failure it returns `{ error: "..." }` itself.

---

## 4. Houses (public listing, protected management)

### GET `/api/houses` — public (token optional)
Query params, all optional (what the frontend actually sends):

| Param | Type | Notes |
|---|---|---|
| `page` | number | |
| `limit` | number | Landing uses a default; reservation list sends 4; "same houses" sends 3 |
| `sort` | string | `last_updated` \| `price` \| `area` \| `created_at` |
| `order` | `ASC`\|`DESC` | |
| `transactionType` | string | `reservation`, `rental`, `mortgage`, `direct_purchase` (used by reserve list and the RentAndMortgage list) |
| `location` | string | |
| `maxPrice`, `minPrice` | string | |
| `search` | string | |
| `propertyType` | string | `apartment`\|`villa`\|`land`\|`commercial` |
| `housetransactionType`, `houselocation` | string | Sent by the detail page "same houses" query. The source reads `.transactionType` and `.location` from the detail response, which are probably both `undefined`, so the params are dropped. |

Response:
```json
{
  "houses": [
    {
      "id": 6,
      "title": "string",
      "address": "string",
      "photos": "string[] | string | null",
      "rate": "3",
      "discounted_price": "2500000",
      "price": "3000000",
      "tags": "apartment",
      "last_updated": "2026-05-10T18:47:27.000Z",
      "capacity": 4,
      "location": "string",
      "categories": "null | string[]",
      "bathrooms": 4,
      "parking": 4,
      "rooms": 4,
      "yard_type": "null | string",
      "num_comments": 0,
      "discount_id": "null | number",
      "transaction_type": "mortgage | rental | reservation | direct purchase",
      "sellerId": 175,
      "sellerName": "string",
      "caption": "string",
      "bookings": 0,
      "favoriteId": "null | number",
      "isFavorite": false
    }
  ],
  "totalCount": 0
}
```
Notes:
- `price`, `discounted_price` and `rate` arrive as **strings** in the sample but are typed as numbers in the TS interfaces. The backend should keep one convention.
- `photos` is typed `string[]` in some interfaces and `string | undefined` in others. The sample shows `null`.
- `transaction_type` is the literal `"direct purchase"` (with a space) in the TS union, while query values use `direct_purchase` (underscore) and the add-house form sends `"direct_purchase"`. The detail page also switches on `"sell"`. The backend should settle on one spelling.
- The frontend filters client-side with `el.transaction_type === "reservation"` on the reserve list.
- The `totalPages` calculation on the reserve list uses `Math.ceil(totalCount / 3)` while `limit` is 4. This is a frontend inconsistency.

### GET `/api/houses/:id` — public (token optional)
Path: `id: number`. Response (flat object, no wrapper; fields read from `theHouse.data`):
```json
{
  "id": 0, "title": "string", "address": "string", "caption": "string",
  "photos": ["string"], "price": 0, "discounted_price": 0,
  "capacity": 0, "rooms": 0, "bathrooms": 0, "parking": 0,
  "tags": "apartment | villa | house", "rate": 0,
  "transaction_type": "reservation | rental | mortgage | direct purchase | sell",
  "sellerName": "string", "last_updated": "ISO date",
  "favoriteId": "number | null",
  "location": "(?)"
}
```
`favoriteId` set means the current user (from the Bearer token) already favorited it. `GET /api/houses/:id` is also used by the seller dashboard to prefill the edit wizard.

### GET `/api/houses/:id/availability` — protected? (Bearer sent when cookie exists; `(?)` required)
Query (required): `startDate=YYYY-MM-DD`, `endDate=YYYY-MM-DD`.
Response: any 2xx means "available". The body is not read. Any non-2xx means unavailable (the UI shows the backend `message`).

### GET `/api/houses/:id/comments` — public
Response `(?)`: the page stores it as `theHouseComment`. From the `comments` interface in `commentBox.tsx`, the shape is probably:
```json
{
  "comments": [
    {
      "id": 0, "house_id": 0, "title": "string", "caption": "string",
      "rating": "5", "created_at": "ISO date", "parent_comment_id": "number|null",
      "user": { "firstName": "string", "lastName": "string", "profilePicture": "string|null" },
      "parent_comment": { "id": 0, "house_id": 0, "title": "", "caption": "", "created_at": "", "parent_comment_id": "number|null", "user": {} }
    }
  ],
  "totalCount": 0
}
```
`Comments(houseId)` also exists (`GET /api/comments?house_id=…&limit=4&order=ASC&sort=created_at`) but is not called by any page found.

### GET `/api/houses/seller/user` — protected (Bearer; seller)
The seller's own houses. Query: `transaction_type`, `sort` (default `last_updated`), `order` (default `DESC`), `minPrice`, `maxPrice`, `page` (always sent as `1` by the page), `limit` (6), `search`.
Response read: `{ "houses": [<house list item>], "totalCount": number }`. Same item shape as `GET /api/houses`.

### POST `/api/houses` — protected (Bearer; seller)
The action passes the wizard's accumulated state as JSON (`AccumulatedData`). **A `FormData` payload is also built in `submitAction` but is never sent, so the contract is the JSON body:**
```json
{
  "title": "string",
  "price": "string",
  "capacity": 0,
  "transaction_type": "rental | mortgage | reservation | direct_purchase",
  "categories": ["string"],
  "propertyType": "string (optional, UI helper)",
  "category": "string (optional, UI helper)",
  "caption": "string",
  "address": "string",
  "lat": 0, "lng": 0,
  "location": [{ "lat": 0, "lng": 0 }],
  "rooms": 0, "bathrooms": 0, "parking": 0,
  "yard_type": "Private yard | Shared yard | Backyard | No yard",
  "tags": ["string"],
  "photos": "File[]  (serializes to {} / [] in JSON; see note)",
  "existingPhotos": ["string"]
}
```
Notes:
- `categories` is `[category, propertyType]`.
- `photos` holds `File` objects. `JSON.stringify` cannot carry file bytes, so **photos are not actually uploaded by this call**. The photo-upload endpoint below was meant for this but is commented out.
- `price` is a string and `capacity` is a number, as typed.
- The backend should ignore unknown keys (`propertyType`, `category`, `lat`/`lng` plus `location`).
- Success: the body is returned unchanged to the UI. The id is read as `data.id` `(?)`.

### PUT `/api/houses/:id` — protected (Bearer; owner)
Same body as `POST /api/houses`. Response not read.

### DELETE `/api/houses/:id` — protected (Bearer; owner/admin)
No body. Response not read.

### POST `/api/houses/upload/photos/:id` — protected (Bearer)
Defined as `uploadPhotoHouse(id, File[])` but **not called**. The client sends `File[]` through the JSON `post`, which would not work for real uploads. Contract to be decided; likely `multipart/form-data` with `photos` files.

---

## 5. Locations and categories

### GET `/api/locations` — public
Query: `page`, `order`. Used by the reserve map page and the landing "best locations".
Response: `{ "data": [ { "id": number, "name": "string", "lat": "string|number", "lng": "string|number" } ] }`. `lat` and `lng` are wrapped in `Number()`, so strings are accepted. `name` is `(?)`.

### GET `/api/locations/:id` — public
Response read as the raw body `res.data`: a single location, shape as above. Also used with a *house id* on the detail page (`houseLocation(houseDetail.id)`), where it is expected to return `{ lat, lng }`.

### GET `/api/categories?page=1` — public
Response: `{ "data": [ { "id": number, "name": "string" } ] }`.

> `src/components/landing/fixedBar/FixedBard.tsx` fetches `/api/locations` and `/api/properties/search?type=&locationId=&numberOfPeople=[&checkInDate=&checkOutDate=]` with a **relative URL** (the Next.js origin, not the backend). No such Next route handler exists, and the component is commented out on the landing page. Treat as dead code.

---

## 6. Favorites

### POST `/api/favorites` — protected (Bearer)
```json
{ "house_id": 0, "user_id": 0 }
```
The UI reads the new id from `res.data.id` **or** `res.id`. The backend should return `{ "id": number, ... }` (or `{ "data": { "id": number } }`).

### DELETE `/api/favorites/:favoriteId` — protected (Bearer)
Success: any 2xx. The body is optional (the UI tolerates an empty or non-JSON body).

### GET `/api/favorites/user/:userId` — protected (Bearer)
Query: `page`, `limit` (fixed at 10), `sort` (fixed `createdAt`), `order` (fixed `DESC`), optional `propertyType`, `location`, `minPrice`, `maxPrice`.
Response: either a bare array or `{ "data": [...], "totalPages": number }`. Item shape:
```json
{ "id": 0, "user_id": 0, "house": { "title": "string", "address": "string", "price": "string", "photos": "string" } }
```

---

## 7. Comments

### POST `/api/comments` — protected (Bearer)
```json
{
  "house_id": 0,
  "title": "string",
  "caption": "string",
  "rating": 5,
  "parent_comment_id": null
}
```
The action hard-codes `rating: 5`, `parent_comment_id: null`, and copies the same text into `title` and `caption`. Response not read.

### GET `/api/comments` — public
Used with `?page=1&limit=10&sort=created_at&order=DESC` for the landing page testimonials. Response read: `{ "comments": [ <comment as in section 4> ] }`.

### GET `/api/comments/seller/:sellerId` — protected (Bearer; seller)
Query: `page`, `limit`, `sort` (default `created_at`), `order` (default `DESC`), optional `rating`.
```json
{
  "comments": [
    {
      "id": 0, "house_id": 0, "title": "string", "caption": "string",
      "rating": "string", "created_at": "ISO date", "parent_comment_id": "number|null",
      "user":  { "firstName": "string", "lastName": "string", "profilePicture": "string|null" },
      "house": { "id": 0, "title": "string", "address": "string" },
      "status": "تایید شده | لغو شده | در انتظار | فعال | غیرفعال"
    }
  ],
  "totalCount": 0, "currentPage": 0, "totalPages": 0
}
```
`status` is only in one of the two type copies (`comments_api.tsx`). The sidebar widget reads `totalCount` with `limit=1`.

### DELETE `/api/comments/:commentId` — protected (Bearer)
Response not read.

---

## 8. Bookings

### POST `/api/bookings` — protected (Bearer)
```json
{
  "houseId": 0,
  "reservedDates": ["YYYY-MM-DD", "YYYY-MM-DD"],
  "traveler_details": [
    { "firstName": "string", "lastName": "string", "gender": "male|female", "birthDate": "string", "nationalId": "string" }
  ],
  "sharedEmail": "string",
  "sharedMobile": "string"
}
```
`reservedDates` is `[checkIn, checkOut]`, each `YYYY-MM-DD`. On success the frontend redirects to `/dashboard`. The response body may contain `"status": "pending"` (see section 1). The booking id is probably needed for payment, shape `(?)`.

### GET `/api/bookings` — protected (Bearer)
Query: `page`, `limit`, `sort=created_at`, `order=DESC`, optional `status` (`pending|confirmed|cancelled|completed`), `search`, `startDate`, `endDate`. The dashboard home calls it **with no query**.
```json
{
  "data": [
    {
      "id": 0, "user_id": 0, "houseId": 0,
      "reservedDates": ["YYYY-MM-DD"],
      "traveler_details": [ { "gender": "", "lastName": "", "birthDate": "", "firstName": "", "nationalId": "" } ],
      "status": "pending|confirmed|cancelled|completed",
      "sharedEmail": "string", "sharedMobile": "string",
      "createdAt": "ISO", "updatedAt": "ISO", "created_at": "ISO", "updated_at": "ISO",
      "house": { "title": "string", "price": "string" },
      "totalPrice": "number|string (read on dashboard home) (?)"
    }
  ],
  "totalCount": 0
}
```
Both camelCase and snake_case timestamps are declared in the type.

### GET `/api/bookings/:id` — protected (Bearer)
Single booking, same item shape.

### DELETE `/api/bookings/:id` — protected (Bearer)
### POST `/api/bookings/:id/continue` — protected (Bearer) — confirm booking, no body
### POST `/api/bookings/:id/cancel` — protected (Bearer) — cancel booking, no body

Responses are not read.

---

## 9. Payments

### POST `/api/payments` — protected (Bearer)
Called by `createPayment` against the hardcoded host `http://188.121.111.8:3003`.
```json
{ "amount": 0, "description": "string", "callbackUrl": "", "bookingId": 0 }
```
`callbackUrl` is always an empty string. Success body read: `{ "paymentUrl": "string" }` (the user is sent there). Error body read: `{ "message": "string" }`.

### GET `/api/payments` — protected (Bearer; buyer's own)
Query: `page`, `limit`, `sort` (`createdAt`|`amount`), `order` (`ASC`|`DESC`; the buyer page defaults to `ASC`, the seller-side helper to `DESC`), optional `status`. Two TS copies disagree on status values: `pending|verified|failed` (`payments_api.tsx`) vs `pending|completed|failed|refunded` (`user_payments_api.ts`). The backend's real set needs confirming.
```json
{
  "payments": [
    {
      "id": 0, "userId": 0, "bookingId": 0,
      "amount": "string",
      "description": "string",
      "status": "pending|completed|failed|refunded",
      "paymentUrl": "string",
      "transactionId": "string|null",
      "createdAt": "ISO|null", "updatedAt": "ISO|null"
    }
  ],
  "totalCount": 0
}
```

### GET `/api/payments/seller-houses` — protected (Bearer; seller)
Query: `page`, `limit`, `sort` (`createdAt|amount|status`), `order`, optional `status`. (`type` exists in the params type but is not sent.)
Same envelope as above; each payment additionally has:
```json
"booking": {
  "id": 0, "houseId": 0, "reservedDates": ["YYYY-MM-DD"],
  "traveler_details": [ { "gender": "", "lastName": "", "birthDate": "", "firstName": "", "nationalId": "" } ],
  "status": "string", "sharedEmail": "string", "sharedMobile": "string", "createdAt": "ISO",
  "house": { "id": 0, "title": "string", "sellerId": 0, "sellerName": "string" }
}
```

---

## 10. Notifications

### GET `/api/notifications/:userId` — protected (Bearer)
Query: `page`, `limit`, `sort=createdAt`, `order=DESC`, optional `isRead=true|false`. `DashHeader` sends only `page=1&limit=10`.
```json
{
  "data": [
    {
      "id": 0, "userId": 0, "title": "string", "message": "string", "type": "string",
      "data": {}, "isRead": false,
      "createdAt": "ISO", "updatedAt": "ISO", "created_at": "ISO", "updated_at": "ISO"
    }
  ],
  "totalCount": 0
}
```

### Mark as read — **method conflict**
- `NotificationsAPI.markAsRead` calls `PUT /api/notifications/:notificationId/read`.
- `DashHeader.handleMarkAsRead` calls `PATCH /api/notifications/:id/read`.

Both are in the code, so the backend must accept both, or one caller must be fixed. No body. Any 2xx counts as success (`res.ok`).

---

## 11. Blog and contact

### GET `/api/blogs` — public
Query: `sort`, `order`, `page` (default `"1"`), `limit` (6).
```json
{
  "data": [
    { "id": 0, "title": "string", "caption": "string", "created_at": "ISO", "estimated_reading_time": 0 }
  ],
  "totalCount": 0
}
```

### GET `/api/blogs/:id` — public
Single blog. Fields read are `(?)` (title, body/content, `created_at`, `estimated_reading_time`).

### POST `/api/contact-us` — public (token attached if present)
```json
{ "title": "string", "message": "string" }
```
The action sets both fields to the same text. Response not read.

---

## 12. Admin and dashboard

### GET `/api/dashboard/summary` — protected (Bearer; buyer/seller)
Fetched with `next: { revalidate: 60 }`. Fields read:
```json
{
  "houses": 0,
  "bookings": { "conformedBookings": 0, "pendingBookings": 0, "bookingCount": 0 }
}
```
The key is spelled `conformedBookings` (sic). The chart component (`ReservationChartCard`) reads further fields not documented here.

### GET `/api/admin/dashboard` — protected (Bearer; admin)
Fields read: `totalUsers`, `totalHouses`, `totalBookings`, `averageRating` (all numbers). The chart card reads more, `(?)`.

### GET `/api/admin/users` — protected (Bearer; admin)
Query: `page`, `limit`, `sort` (default `createdAt`), `order` (default `DESC`), optional `email`, `role` (`buyer|seller|admin`), `membershipDate`.
```json
{
  "data": [
    {
      "id": 0, "role": "buyer|seller|admin", "membershipDate": "string|null",
      "email": "string", "phoneNumber": "string", "emailVerified": true,
      "fullName": "string", "firstName": "string", "lastName": "string",
      "profilePicture": "string|null", "createdAt": "ISO", "updatedAt": "ISO"
    }
  ],
  "totalCount": 0
}
```

### PUT `/api/admin/users/:id` — protected (admin)
All fields optional:
```json
{
  "email": "string", "fullName": "string", "firstName": "string", "lastName": "string",
  "phoneNumber": "string", "emailVerified": true,
  "membershipDate": "string|null", "profilePicture": "string|null"
}
```
Response: the updated `AdminUser` (as typed).

### PUT `/api/admin/users/:id/role` — protected (admin)
Called with **no body**. The target role is not sent, which suggests the backend toggles or promotes the user. The UI label is "promote".

### DELETE `/api/admin/users/:id` — protected (admin)
No body.

---

## 13. Defined or typed but not used by the frontend

| Item | Where |
|---|---|
| `POST /api/auth/logout`, `POST /api/auth/refresh` | `auth_api.ts` |
| `POST /api/houses/upload/photos/:id` | `houseManageApi.ts` |
| `GET /api/comments?house_id=…` | `houseDetail-api.ts` (`Comments`) |
| Chat types (`ChatMessage`, `ChatRoom`, send/edit payloads: `_id`, `room`, `sender`, `message`, `getterId`) | `src/types/chatTyps/chatType.ts`. No chat endpoints or socket calls exist in the frontend. |

## 14. Issues the backend team should know about

1. **Inconsistent `transaction_type` spelling:** `direct_purchase` vs `direct purchase` vs `sell`.
2. **Dual notification-read verbs:** `PUT` and `PATCH` (see section 10).
3. **Photos never reach the backend**, because the add and edit house calls are JSON and `File` objects do not survive serialization.
4. **Payment status enum mismatch** between two TS types.
5. **Extra fields sent:** `passwordRepeat` (register, reset), `repeatNewPassword` (change password), `propertyType`, `category`. The backend should ignore unknown keys.
6. **Two hardcoded backend hosts** (`188.121.111.8:3003` and `next.genzuni.website`) alongside `NEXT_PUBLIC_API_URL`.
7. **The token cookie is readable by JS** and is sent to the backend as a Bearer header only. The backend should not expect cookies.
8. **The "status" body field quirk** in `handleAsyncAction` (section 1).
9. **Seller-info call uses a house id as a user id** on the detail page.
