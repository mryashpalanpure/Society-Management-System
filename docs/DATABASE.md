# MongoDB schema design

All tenant collections carry `societyId` (indexed). Every query is scoped by it in the repository layer **and** guarded again by a Mongoose plugin (see README, "Multi-tenancy").

| Collection | Purpose | Key fields | Indexes |
|---|---|---|---|
| `societies` | tenant root | name, city, secretary{}, status (PENDING/APPROVED/REJECTED), bankDetails{}, upiQrKey | `{name,city}` unique (case-insensitive collation), `{status}` |
| `users` | admin, secretary, residents | role, email, username, passwordHash (select:false), mobile, status, buildingId, flatId, **family{headName, members[]}**, **emergencyContact{}** | `{email}` unique, `{username}` unique sparse, `{societyId,role,status}`, `{societyId,buildingId,status}`, **partial unique `{flatId}`** where role=MEMBER and status in PENDING/ACTIVE |
| `buildings` | A1..A5 | societyId, name, floors | `{societyId,name}` unique |
| `flats` | flats per building | societyId, buildingId, number | `{societyId,buildingId,number}` unique |
| `collections` | campaigns | title, type, amount, dueDate, buildingIds[] (empty = all) | `{societyId,dueDate:-1}` |
| `payments` | one row per (collection, flat) = per-flat status | status (PENDING/SUBMITTED/PAID/REJECTED/OVERDUE), utr, screenshotKey, verifiedBy, receiptNo, lastRemindedAt | `{societyId,collectionId,flatId}` unique, `{societyId,status,dueDate}`, `{societyId,flatId}`, **partial unique `{societyId,utr}`** |
| `expenses` | ledger outflow | category, amount, spentOn, billKey | `{societyId,spentOn:-1}` |
| `announcements` | notices/events | kind, eventDate, buildingIds[] | `{societyId,createdAt:-1}` |
| `notifications` | in-app inbox | userId, type, title, readAt | `{societyId,userId,createdAt:-1}` |
| `pushsubscriptions` | web-push endpoints | userId, endpoint, keys | `{endpoint}` unique, `{societyId,userId}` |
| `complaints` | tickets | status flow, **comments[] embedded** | `{societyId,status,createdAt:-1}`, `{societyId,userId}` |
| `polls` / `pollvotes` | voting | options[] embedded; votes separate | `{societyId,pollId,userId}` unique (one vote each) |
| `emergencyservices` | emergency directory | title, category, phone, buildingId? | `{societyId,buildingId}` |
| `auditlogs` | secretary actions | actorId, action, entity, meta | `{societyId,createdAt:-1}` |
| `refreshtokens` | rotation + reuse detection | userId, jti, revokedAt, replacedBy | `{jti}` unique, `{userId}`, **TTL `{expiresAt}`** |
| `otps` | mobile OTP | mobile, codeHash, attempts | **TTL `{expiresAt}`** |

## Embed vs reference (and why)

* **Embedded**: `users.family` and `users.emergencyContact` (always read with the resident, small and bounded to 15 members by the validator); `complaints.comments` (only exist with their complaint, short); `polls.options` (2-6 items).
* **Referenced**: `flats -> buildings` (a building can have hundreds of flats, flats are queried on their own); `payments -> collections/flats` (payments grow with every campaign x flat, and are queried by status/flat); `pollvotes -> polls` (votes are unbounded and need a unique (poll,user) constraint); `notifications` (high volume, per-user queries).
* **Denormalised on purpose**: `payments.dueDate` and `payments.buildingId` (the daily overdue sweep and building filters do not need a join).

MongoDB **6.0 or newer** is required for the partial index that uses `$in` (one live resident per flat).
