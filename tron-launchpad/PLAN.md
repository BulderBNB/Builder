# Tron Launchpad — Working Plan (project memory)

> Living doc. Everything decided or learned in chat goes here so it survives
> session resets. Last updated: 2026-11-28.

---

## 1. Thesis (one line)

**A meme launchpad on Tron where any token can be priced against TRX, USDT, or tokenized
stocks (xStocks: TSLAx, NVDAx, AAPLx…), with no gas needed to trade.** It's TEBFun /
StonkFun's "pair against anything" model, taken to the chain that holds most of the
world's USDT, right as Tron makes tokenized stocks its headline narrative.

Positioning: *"Pairing is pricing, not ownership."* (borrowed framing from TEBFun ToS)

> **Separate project, not $BUILDER.** It lives in this repo only temporarily, until it gets its own repo.

## Decisions log
- 2026-11-28 (proposed, needs your OK): **v1 = TRX-priced curves, prices shown in USD.** "Pay with USDT" = swap on
  Sun's Universal Router (Sun pays the energy) + buy on our curve. **Graduate into a SunSwap V3 1% full-range position, NFT
  locked in our locker contract**, which collects fees forever and splits them creator/platform. Energy subsidy from
  rented energy with a daily budget. See RESEARCH.md §2b-3 and the SunSwap section.
- 2026-11-28: On-chain check: **SunPump already pays 99% of users' energy**, so "gasless" is table stakes,
  not an edge. A USDT-priced curve costs about 2× the energy of a TRX one (the USDT contract is at the 3.4× dynamic
  energy penalty). The edge must come from: USDT pricing, an automatic and permissionless graduation, a
  per-token (or isolated) design, a better UI and data, and a pair-anything framework ready for xStocks.
- 2026-11-28: **No Telegram bot.** Website only; users connect their own wallet (TronLink etc.).
- 2026-11-28: No company at launch (TEBFun model). StonkFun is the counter-example: it has an entity, arbitration, and blocks US/CA/UK.
- 2026-11-28: **On-chain check: xStocks on Tron have no float (1–3 holders, 0 transfers each).** v1 cannot rely on
  stock pairs. Build any-quote-asset support and launch with **USDT + TRX**. Turn on xStocks when a SunSwap pool appears.
  Details in `RESEARCH.md`.

## 2. Why now / why Tron (verified vs. unverified)

Verified:
- **xStocks are on Tron.** Kraken + Backed + TRON DAO announced Aug 20 2025: TRC-20 xStocks,
  1:1 backed, **not available to US persons**. ([The Block](https://www.theblock.co/post/367638/kraken-expands-its-tokenized-xstocks-to-tron-in-latest-expansion-of-backed-partnership))
- **Justin Sun made tokenized stocks the Q4 2026 priority.** Announced at TOKEN2049 (Oct),
  Treasuries added later. No technical detail, ticker list or date published yet.
  ([CryptoBriefing](https://cryptobriefing.com/tron-tokenized-stocks-justin-sun-q4/), [TokenPost](https://www.tokenpost.com/news/technology/40589))
- **SunPump (the only Tron competitor) is nearly dead.** About $33K revenue in Q2 2026 vs $5.3M in Q3 2024.
  TRX-only curves. ([Coin Bureau](https://coinbureau.com/analysis/best-memecoin-launchpads))
- **Pair-against-anything works on Solana.** StonkFun's STONK went to $140M mcap (Sep 2026); TEBFun
  is live with about 55 quote pairs, including xStocks.

Unverified (from Grok screenshots; check before using in marketing):
- Tron USDT supply "~$93B+, >50% of global", "~73% of stablecoin settlement volume".
- SunPump "~$1.88M TVL".
- Current xStocks liquidity on Tron: Grok says much thinner than Solana. **Needs an on-chain check
  (SunSwap pools for TSLAx/USDT etc.).**

## 3. Competitor teardown

| | SunPump (Tron) | TEBFun (SOL) | StonkFun (SOL) | Flap (BNB) |
|---|---|---|---|---|
| Quote assets | TRX only | about 55 (SOL, USDC, xStocks, memes, $TEB) | any asset, incl. tokenized stocks | custom quote tokens (Sep 2026) |
| Launch fee | about 20 TRX | about 0.011 SOL rent | ? | ? |
| Curve fee | 1% | 1% (0.5 creator / 0.5 platform) | ? | about 1% |
| Graduation | about 100k TRX (about $69k), to SunSwap V2, LP burned, about 3k TRX migration fee | Raydium LaunchLab to CPMM, LP locked | Raydium/Jupiter | PancakeSwap |
| Creator fee post-grad | ? | 0.05% | ? | ? |
| Extras | — | "Reward" tokens: 1–3% transfer tax paid to top 50 holders in the quote asset; callout pot; $TEB buybacks | stock-paired narrative | 2% wallet cap on the curve |
| Entity | Justin Sun / SUN.io | **no visible company**: X @TheEARNBull + Telegram, global access, ToS-only | ? | ? |

SunPump numbers come from third-party guides; docs.sun.io was unreachable from this session.
SunPump contract source is **not** in github.com/sun-protocol (only SunSwap v1.5/v2/v3/v4, routers, etc.).

## 4. Product v1 (MVP)

1. **Factory + bonding curve per token, quote asset chosen at launch.**
   - Allowlist of quote assets: TRX, USDT, and xStocks with real SunSwap liquidity. Start small (TSLAx, NVDAx, AAPLx)
     and add more only once liquidity exists.
   - **Each curve keeps its own funds** (a separate vault per curve, not one pooled contract). xStocks and USDT are
     issuer-freezable TRC-20s. If one address gets frozen, it must not take down every curve.
2. **Pay with anything:** users pay in USDT or TRX and the router swaps into the quote asset. Selling works the same in reverse.
3. **Gasless trading:** the platform stakes or rents energy and pays users' transaction fees, recouping it from the fee.
   Tron users often hold no TRX. "Just USDT" UX is the edge.
4. **Graduation to SunSwap** (V2 for simplicity; V3/V4 later), LP burned, the TEBFun/SunPump standard.
5. **Fees (TEBFun-style):** 1% on the curve (0.5% creator / 0.5% platform); creator fee drops to about 0.05% after graduation.
6. **Anti-snipe:** wallet cap during the curve (Flap's 2%), first-block protection, creator first-buy cap.
7. **Telegram bot + TronLink deep links** first, web board second.

Later / maybe:
- "Reward" tokens (transfer tax paid to holders). **Higher securities risk**, because paying holders looks like a dividend. Defer.
- Platform token + buybacks. **Biggest securities risk.** Defer or never.
- Callout/referral pot.

## 5. Operating model: "no company / risk arbitrage" (user's call)

Decision (user): launch without a company, ToS-only, like TEBFun. Global interface, user is responsible for legality.

What that means in practice:
- **No liability shield.** Builders are personally exposed. Precedents: Pump.fun **co-founders personally named** in the
  $5.5B RICO/gambling class action (SDNY, Aguilar v. Baton Corp); Tornado Cash dev Roman Storm was convicted (2025) of
  conspiracy to run an unlicensed money-transmitting business even though the protocol was non-custodial.
- Mitigations that matter more without an entity:
  - **Strictly non-custodial.** Users sign everything. No custodial Telegram wallets (that's money transmission).
  - Contracts immutable or behind a timelocked multisig; no admin key that can move user funds.
  - Fees to a multisig, not a personal wallet.
  - Frontend geoblock (at least US/UK; xStocks are already not for US persons) plus ToS acceptance.
  - Wallet/sanctions screening (Tron carries a lot of illicit USDT; Tether froze about $344M on Tron in Apr 2026).
  - No promises of returns, no platform token marketing, "pairing is pricing, not ownership" everywhere.
  - Trademark hygiene: tickers are fine, but no company logos or "own Tesla" language.
- Revisit an offshore entity once revenue is meaningful (an entity is cheap next to personal liability).

## 6. Key risks (ranked)

1. **Demand:** SunPump's collapse shows Tron memecoin demand is weak. The bet is that the stock-paired narrative plus Justin Sun's push create new demand.
2. **xStocks liquidity on Tron is thin.** Routing USDT to TSLAx may have heavy slippage. Verify before building around it.
3. **Issuer freeze/blacklist:** Backed/Tether can freeze addresses. Per-curve isolation is mandatory.
4. **Justin Sun copies us into SunPump** (or blesses us). Plan: ship fast, then pitch TRON DAO for grants/co-marketing.
5. **Smart contract bugs:** curve math, graduation sniping, reentrancy with non-standard TRC-20s. Needs an audit.
6. **Legal and personal liability** (section 5).

## 7. Open questions / next actions

- [ ] On-chain check: which xStocks exist on Tron and their contract addresses, holders and SunSwap liquidity.
- [ ] Do the xStocks TRC-20 contracts have blacklist/pause functions? (Read the source on Tronscan.)
- [ ] SunPump contract addresses + curve params (read from chain; docs.sun.io blocked here).
- [ ] Does Backed's ToS restrict using xStocks as a quote asset in third-party pools?
- [ ] Energy cost per curve trade, to size the gasless subsidy.
- [ ] Name / brand.
- [ ] Contract scaffold: factory, curve, vault, router, graduation to SunSwap V2 (Solidity, TronBox/Foundry with TVM quirks).
