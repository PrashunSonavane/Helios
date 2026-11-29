# Kairo Firestore Security Specification

## Data Invariants
1. All application documents live strictly under `/users/{userId}/...` and are owned exclusively by `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. Every document enforces strict `hasAll` + `hasOnly` allowlisted field keys, `userId == request.auth.uid`, string length bounds, list bounds, and `request.time` server timestamp integrity.
3. All `allow list` rules explicitly validate `resource.data.userId == request.auth.uid` without delegating query filtering to the client.
4. No unauthenticated or cross-user read, list, create, update, or delete is permitted anywhere in the database.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}/cache/daily_briefing`.
2. Cross-user read (`uidB` reading `/users/{uidA}/gateMistakes/m1`).
3. Unverified email write (`email_verified: false`) on `/users/{uid}/gateTopics/os-1`.
4. Identity spoofing (`userId: "other-uid"`) inside `/users/{uid}/registeredEvents/ev1`.
5. Shadow/ghost field injection (`isAdmin: true`) on `/users/{uid}/profile/settings`.
6. Client-forged timestamp (`updatedAt: Timestamp.fromMillis(0)`) instead of `request.time`.
7. Immutable field overwrite (`createdAt` modified during update on `registeredEvents`).
8. Invalid enum status (`status: "hacked"`) on `gateTopics`.
9. Malformed date string (`targetDateIso: "not-a-date"`) on `registeredEvents`.
10. Oversized string payload (`mistake` > 1200 chars) on `gateMistakes`.
11. ID poisoning (`eventId` containing invalid characters or > 128 chars).
12. Unbounded list injection (`interests` array with > 12 elements) on `profile/settings`.
