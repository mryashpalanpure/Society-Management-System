# SonarQube setup

Two projects are analysed separately (one `sonar-project.properties` each):

| Project | File | Sources | Tests | Coverage report |
|---|---|---|---|---|
| Backend | `backend/sonar-project.properties` | `src` | `tests` | `coverage/lcov.info` |
| Frontend | `frontend/sonar-project.properties` | `src` | `tests` | `coverage/lcov.info` |

## Run it locally

```bash
# 1. start SonarQube (any way you like) - e.g. the official image, then open http://localhost:9000
#    (default login admin/admin, create a token under My Account > Security)

# 2. backend
cd backend
npm run test:coverage          # writes coverage/lcov.info
sonar-scanner -Dsonar.host.url=http://localhost:9000 -Dsonar.token=<token>

# 3. frontend
cd ../frontend
npm run test:coverage
sonar-scanner -Dsonar.host.url=http://localhost:9000 -Dsonar.token=<token>
```

## Recommended Quality Gate ("SocietyHub gate")

Apply to **new code** (so the gate stays fair as the project grows) plus two overall checks.

| Condition | Operator | Value |
|---|---|---|
| Coverage on new code | is less than | **80 %** |
| Duplicated lines on new code | is greater than | **3 %** |
| Maintainability rating on new code | is worse than | **A** |
| Reliability rating on new code | is worse than | **A** |
| Security rating on new code | is worse than | **A** |
| Security hotspots reviewed on new code | is less than | **100 %** |
| New issues (blocker / critical) | is greater than | **0** |
| Overall coverage | is less than | **80 %** |
| Overall cognitive complexity per function | (rule) | **<= 15** (also enforced by ESLint `sonarjs/cognitive-complexity`) |

## What the code already does to stay green

* No hard-coded credentials: secrets come from `.env` (validated by zod at start-up); test passwords live only in `tests/` and are excluded from the `sonarjs/no-hardcoded-*` rules there.
* Low cognitive complexity: services are split into small functions; ESLint fails the build above 15.
* No duplicated code: one tenant repository, one validate middleware, one upload middleware, one `Async` / `Field` UI primitive.
* Proper error handling: a single `AppError` + central error handler; async handlers go through `asyncHandler`; mail/push/audit failures are caught and logged instead of being swallowed silently.
* The same ESLint rule-sets (`eslint-plugin-security`, `eslint-plugin-sonarjs`) run locally with `npm run lint`, so most Sonar findings show up before CI.
