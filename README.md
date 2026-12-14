<p align="center">
  <img src="docs/trade-flow.gif" alt="tradeaccord lifecycle animation. A request moves through sourcing, negotiation, and escrow to settlement." width="1000">
</p>

# tradeaccord · Kesav Edition

**AI-assisted procurement and Algorand settlement for B2B trade.** A buyer describes what they need, reviews ranked suppliers, and starts a negotiation. An agreed deal can become a purchase order and then move through wallet-funded escrow to settlement. The application keeps the trade record and audit trail alongside the on-chain transaction references.

[Architecture](#architecture) · [Trade lifecycle](#trade-lifecycle) · [Run locally](#run-locally-on-windows) · [Integrations](#integrations-and-configuration) · [Testing](#testing-and-operations) · [Credits](#credits-and-license)

## Architecture

```mermaid
flowchart LR
    U["Buyer · Seller · Admin"] --> UI["Next.js / React"]
    UI <-->|"REST and SSE via /v1"| API["FastAPI"]
    API --> Trade["Marketplace · Negotiation · Procurement"]
    API --> Accounts["Identity · Wallet · Treasury"]
    API --> Ops["Settlement · Compliance · Messaging · Admin"]
    Trade --> PG[("PostgreSQL + pgvector")]
    Accounts --> PG
    Ops --> PG
    API --> Redis[("Redis")]
    Trade --> LLM["LLM and embedding providers"]
    Trade --> Vault["S3-compatible agent memory"]
    UI --> Wallet["Magic or connected Algorand wallet"]
    Wallet --> Algo["Algorand network"]
    Ops --> Algo
```

The backend is one FastAPI application composed of domain modules. HTTP routers validate requests and invoke application services. Domain objects hold rules such as RFQ state and escrow transitions. Infrastructure adapters implement persistence, model calls, and chain access. In-process domain events connect workflows across modules, and scheduled jobs check escrow deadlines and dispatch timeouts.

| Area | Responsibility |
| --- | --- |
| **Identity and access** | Enterprise registration, buyer and seller roles, KYC state, JWT access and refresh tokens, and Magic DID verification |
| **Marketplace** | RFQ drafting and parsing, seller catalogues and capacity, candidate retrieval with pgvector, and ranked matching |
| **Negotiation** | Buyer and seller agents, configurable pricing and concession rules, decision records, and server-sent events (SSE) |
| **Procurement and messaging** | Purchase orders, PDF documents, and buyer–seller conversations |
| **Settlement, wallet and treasury** | Escrow lifecycle, Algorand signing and confirmations, wallet ledger, exchange rates, and optional x402 payments |
| **Compliance and operations** | Audit events, Merkle proofs, administrative review, metrics, and health checks |

<details>
<summary><strong>Data and integration boundaries</strong></summary>

- **PostgreSQL** holds enterprises, users, catalogue entries, RFQs, negotiation sessions and rounds, purchase orders, escrow records, ledger entries, and audit records. **pgvector** supports matching and retrieval for agent memory.
- **Redis** backs rate limiting and short-lived coordination such as circuit breaker state and payment nonces. SSE carries negotiation updates to the browser.
- **S3-compatible storage** holds tenant-scoped documents for agent memory. The ingestion pipeline chunks text and indexes embeddings in PostgreSQL. The local Compose stack uses [RustFS](https://docs.rustfs.com/en/installation/container/docker).
- **Algorand** records escrow application calls and value transfers. The API tracks transaction references and orchestrates transitions between the off-chain deal and the chain.
- **The browser** handles user interaction and wallet consent. Model credentials, Magic verification, storage credentials, and signing material stay on the server.

</details>

## Trade lifecycle

### 1 · Source suppliers

A buyer can start with a free-text request for quotation (RFQ) and review structured requirements before confirming it. The marketplace uses semantic retrieval when embeddings are configured, then applies eligibility filters and commercial scoring to produce a ranked list. The code also includes a keyword matchmaker.

### 2 · Negotiate terms

The buyer starts a session with a selected supplier. Buyer and seller strategies take turns proposing or responding to terms. The negotiation service applies session rules and guardrails, persists round history, and sends updates over SSE. A session reaches agreement or ends without a deal when its rules stop the negotiation.

```mermaid
sequenceDiagram
    actor Buyer
    participant API as FastAPI
    participant Market as Marketplace
    participant Agents as Negotiation engine
    participant DB as PostgreSQL
    Buyer->>API: Create and confirm RFQ
    API->>Market: Rank eligible suppliers
    Market->>DB: Retrieve and score candidates
    API-->>Buyer: Ranked matches
    Buyer->>API: Start a negotiation session
    API->>Agents: Create session with selected supplier
    loop Offer and counteroffer
        Agents->>Agents: Evaluate terms and guardrails
        Agents->>DB: Record the round
        API-->>Buyer: Stream round update over SSE
    end
    API-->>Buyer: Report agreement or session outcome
```

### 3 · Order, fund, and settle

After an agreement, procurement can generate a purchase order and PDF. Settlement coordinates buyer funding, seller approval and dispatch, and eventual release or refund. The backend tracks operational milestones while the Algorand contract enforces its own escrow state and allowed callers. Audit records can be grouped into Merkle proofs and anchored on-chain when anchoring is configured.

```mermaid
stateDiagram-v2
    [*] --> Deployed
    Deployed --> Funded: Confirm wallet funding
    Funded --> Frozen: Freeze escrow
    Frozen --> Funded: Authorized unfreeze
    Funded --> Released: Authorized release
    Funded --> Refunded: Authorized refund
    Released --> [*]
    Refunded --> [*]
```

The diagram shows contract-level states and the freeze overlay. Seller approval, dispatch, and other business milestones are tracked by the application. See the [settlement service](backend/src/settlement/application/services.py) and [Algorand contract](backend/contracts/escrow_contract.py) for the full set of rules.

## Run locally on Windows

Use Python 3.12 or later, Node.js 22 with npm, and Docker Desktop running Linux containers. The setup below runs Python and Next.js on the host and PostgreSQL, Redis, and RustFS in containers. Run the commands from the repository root unless a step specifies a different directory.

### 1 · Install dependencies

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e "./backend[dev]"
npm.cmd --prefix frontend ci --ignore-scripts --legacy-peer-deps
```

Use `py -3.12` if Python 3.12 is installed. The npm flags match the frontend Dockerfile and let npm use the locked wallet dependencies without a native build step.

### 2 · Create the local configuration

Create `backend/.env` with the settings below. Set `JWT_SECRET_KEY` to a locally generated value, for example with `.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"`.

```dotenv
APP_ENV=development
DATABASE_URL=postgresql+asyncpg://cadencia:cadencia_dev@127.0.0.1:15432/cadencia
REDIS_URL=redis://:cadencia_dev@127.0.0.1:6380/0
CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
LLM_PROVIDER=stub
KYC_PROVIDER=mock
ONRAMP_PROVIDER=mock
ALGORAND_NETWORK=testnet
ALGORAND_ALGOD_ADDRESS=https://testnet-api.4160.nodely.dev
ALGORAND_ALGOD_TOKEN=
ESCROW_DRY_RUN_ENABLED=true
ESCROW_PRICING_MODE=TESTNET_DEMO
X402_SIMULATION_MODE=false
AWS_S3_ENDPOINT=http://127.0.0.1:9000
AWS_ACCESS_KEY_ID=cadencia-local
AWS_SECRET_ACCESS_KEY=cadencia-local-storage
JWT_SECRET_KEY=replace-with-your-generated-local-key
```

Create `frontend/.env.local` with the following values.

```dotenv
NEXT_INTERNAL_BACKEND_URL=http://127.0.0.1:8001
NEXT_PUBLIC_ENABLE_MOCKS=false
NEXT_PUBLIC_ALGORAND_NETWORK=testnet
NEXT_PUBLIC_X402_ENABLED=false
```

### 3 · Start the data services and migrate

```powershell
docker compose -f docker-compose.local.yml up -d --wait db redis storage
Push-Location backend
..\.venv\Scripts\alembic.exe upgrade head
Pop-Location
```

### 4 · Launch both servers

**Backend terminal** from the repository root

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8001
```

**Frontend terminal** from the repository root

```powershell
npm.cmd --prefix frontend run dev -- --hostname 127.0.0.1 --port 3000
```

| What | Local address |
| --- | --- |
| Web app | [localhost:3000](http://localhost:3000) |
| OpenAPI / Swagger UI | [localhost:8001/docs](http://localhost:8001/docs) |
| Dependency health | [localhost:8001/health](http://localhost:8001/health) |
| RustFS console | [localhost:9001](http://localhost:9001) |

Health returns per-service status for the database, Redis, Algorand, and the selected LLM configuration. A degraded response can indicate a provider is unavailable even when the API answers. For a frontend-only preview, set `NEXT_PUBLIC_ENABLE_MOCKS=true` in `frontend/.env.local` and restart Next.js to use Mock Service Worker fixtures.

## Integrations and configuration

| Integration | Local setup and configuration |
| --- | --- |
| **Negotiation LLM** | `LLM_PROVIDER=stub` allows local development without a hosted model credential. Select a real provider and configure its API key to exercise live model calls. |
| **RFQ parsing and embeddings** | Provider-backed parsing and semantic retrieval depend on the configured parser and embedding credentials. Review the [backend environment template](backend/.env.example) before exercising these paths. |
| **Magic login** | Set `NEXT_PUBLIC_MAGIC_PUBLISHABLE_KEY` on the frontend and the matching `MAGIC_SECRET_KEY` on the backend. |
| **External wallets and escrow** | Keep wallet and backend network settings on Algorand TestNet for development. Live signing and settlement require a compatible wallet and the relevant testnet accounts, balances, and contract configuration. |
| **KYC and on-ramp** | Mock providers support development. Configure external providers separately when using those integrations. |
| **x402** | Enable the client feature only after configuring the backend payment recipient and verification settings. |
| **Audit anchoring and webhooks** | Optional integrations configured through the backend environment. Keep signing credentials, mnemonics, and webhook secrets in ignored environment files or a secret store. |

See the [frontend template](frontend/.env.example), [backend template](backend/.env.example), and [production template](.env.production.example) for configuration names.

## Testing and operations

```powershell
Push-Location backend
..\.venv\Scripts\python.exe -m pytest tests/unit
Pop-Location
npm.cmd --prefix frontend test -- --runInBand
```

The frontend Jest configuration uses TypeScript and requires `ts-node`, which is absent from the project’s lockfile. Starting the frontend and checking its routes uses the installed application dependencies.

- [Testing guide](TESTING_GUIDE.md) covers browser journeys and role-based checks. Use the base URL for the instance under test.
- OpenAPI exposes the registered routes and payload schemas. Negotiation progress uses SSE, so reverse proxies must preserve streaming responses.
- GitHub Actions defines CI and deployment workflows. For [production Compose](docker-compose.prod.yml), set `BACKEND_IMAGE`, `FRONTEND_IMAGE`, and `SITE_ADDRESS` in `.env.production` and pass `--env-file .env.production` to Compose. [Terraform](backend/infra/terraform) describes AWS infrastructure, and [Grafana dashboards](backend/infra/grafana/dashboards) cover operational metrics.
- For a database connection failure, check mapped ports `15432` and `6380` and inspect the data service logs. For missing tables, run Alembic from `backend` with the appropriate direct PostgreSQL URL.

<details>
<summary><strong>API route map</strong></summary>

| Workflow | API prefixes |
| --- | --- |
| Sign in and manage identity | `/v1/auth` and other identity routes under `/v1` |
| Create RFQs and find suppliers | `/v1/marketplace` |
| Negotiate and retrieve records | `/v1/sessions`, `/v1/negotiation-records`, `/v1/negotiation-insights` |
| Generate purchase orders and message counterparties | `/v1/procurement`, `/v1/threads` |
| Settle, price, and verify payments | `/v1/escrow`, `/v1/treasury`, `/v1/x402` |
| Inspect audit records and compliance workflows | `/v1/audit`, `/v1/compliance` |
| Ingest and query agent memory | `/v1/agent-memory` |

</details>

## Repository map

| Path | Contents |
| --- | --- |
| [frontend/src/app](frontend/src/app) | Next.js routes for the landing page, auth, marketplace, negotiations, procurement, wallet, and admin |
| [backend/src](backend/src) | API routers, domain services, database models, and integration adapters |
| [backend/alembic](backend/alembic) | PostgreSQL schema and data migrations |
| [backend/contracts](backend/contracts) and [backend/artifacts](backend/artifacts) | Algorand Python contract and compiled contract artifacts |
| [.github/workflows](.github/workflows) and [backend/infra](backend/infra) | CI/CD, AWS infrastructure, and observability |
| [backend/docs](backend/docs) | Product and software requirements |

## Credits and license

**Kesav** maintains this local edition and its documentation. The original project credits **Shreyas Dhumal, Aditya Wagh, Harsh Mogalgiddikar, and Samiksha Chaudhari**. © 2025 Cadencia Technologies. The original README identifies the project as unlicensed and all rights reserved. [Original Cadencia repository](https://github.com/shreyaaassss/cadencia-magic-wallet).
