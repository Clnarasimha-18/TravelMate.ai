# TravelMate AI — Security Specification (Phase 1)

## 1. Data Invariants
1. **Default Deny**: No Firestore path is readable or writable unless explicitly matched and authorized.
2. **No Self-Assigned Admin**: Users cannot set `role: "admin"` on `/users/{userId}` create or modify `role` on update. Admin status is only derived from `/admins/{uid}` existence or the verified bootstrap admin email (`clnarasimha08@gmail.com` with `email_verified == true`).
3. **PII Isolation**: User email addresses and avatar URLs live strictly under `/users/{userId}/private/{docId}` — readable only by the owning UID or a verified admin.
4. **Strict Ownership**: A user's `/users/{userId}/favourites`, `/journeys`, `/budgets`, and `/preferences` are readable and writable only by that UID (or a verified admin).
5. **Immutable Ownership & Timestamps**: `ownerId`, `authorId`, `organizerId`, and `createdAt` cannot change after creation; `createdAt` and `updatedAt` must match `request.time`.
6. **Verified Identity for Writes**: All authenticated write operations require `request.auth.token.email_verified == true`.
7. **Admin-Only Catalog Writes**: `/destinations/{destinationId}` is publicly readable but writable strictly by verified admins.
8. **Suggestion Integrity**: Community suggestions must start with `status: "pending"` and `authorId == request.auth.uid`; only admins may transition status to `"approved"` or `"rejected"`.
9. **Master Gate for Group Trips**: Access to `/trips/{tripId}/members/{memberId}` requires the parent `/trips/{tripId}` document to exist and either the user is the organizer, an existing member, or an admin.
10. **Strict Key & Size Enforcement**: Every create enforces `hasAll` + `hasOnly`, every update enforces `affectedKeys().hasOnly(...)` + full schema validation, and every string/list/ID enforces maximum lengths.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Self-assigned admin on registration**: `POST /users/u1` with `{ ownerId: "u1", role: "admin", ... }` by non-admin.
2. **Role escalation via update**: `PATCH /users/u1` changing `{ role: "admin" }`.
3. **Email spoofing without verification**: `POST /destinations/test` with `auth.token.email = "clnarasimha08@gmail.com"`, `email_verified = false`.
4. **Cross-user PII snooping**: `GET /users/u2/private/info` by user `u1`.
5. **Shadow/ghost field injection**: `POST /users/u1/favourites/taj-mahal` with extra field `{ isVerified: true }`.
6. **Identity spoofing on suggestion**: `POST /suggestions/s1` with `authorId: "u2"` while signed in as `u1`.
7. **State shortcut on suggestion**: `POST /suggestions/s1` with `status: "approved"` by non-admin.
8. **ID poisoning**: `PUT /users/u1/favourites/<1500-char-invalid-id>` with special characters.
9. **Value poisoning on update**: `PATCH /users/u1` setting `displayName: 12345` or 500-char string.
10. **Client-forged timestamp**: `POST /users/u1/journeys/j1` with `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
11. **Blanket list scrape**: `GET /users` or `GET /suggestions` without ownership/admin scoping.
12. **Unauthorized admin catalog mutation**: `POST /destinations/fake-place` by a standard user (`role: "user"`).
