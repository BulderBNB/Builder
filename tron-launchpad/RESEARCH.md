# Competitor & Tron Research

> Research log for the Tron launchpad. **[chain]** = checked by me directly against Tron chain data
> (Tronscan API). **[docs]** = official docs. **[3rd]** = third-party blogs/aggregators (may be wrong).
> **[unverified]** = claim from Grok or memory, still to confirm. Last updated: 2026-11-28.

---

## 0. Headline findings

1. **xStocks exist on Tron but nobody holds them. [chain]** Backed deployed **94 xStock contracts**
   on Tron (deployer `TCq5ut4WNk9EWya4bAyeoCe7yEd7RRkExc`, Dec 2025 onward). Almost every one has
   **1–3 holders and 0 public transfers**. Supply is about 10,000 tokens each, sitting with the deployer
   or treasury. There is **no SunSwap pool and no public float.** Grok's "xStocks already live" is true
   only on paper. **Nobody on Tron can buy TSLAx today**, so a TSLAx-paired curve has nothing to pair
   against yet.
2. **USDT on Tron is huge. [chain]** USDT TRC-20 supply is **94.21B** across **77.4M holders**. Grok's
   "$93B+" holds up. This is the real liquidity on Tron.
3. **xStock contracts are not plain tokens. [chain]** Methods on TSLAx (upgradeable proxy → impl
   `TUijwLshCSDx1VBigQZDDrvFLefd6Abb3e`) include: `setPause`, `setSanctionsList`, `setDelegateWhitelist`,
   `mint`/`burn` by role, `upgradeTo`, `updateMultiplierValue`, `updateFeePerPeriod`, `transferShares`.
   - **Balances are multiplier-based:** shares × multiplier. The multiplier changes for stock splits,
     dividends and a management fee that accrues over time. **A token's balance can change without
     any transfer.** A naive bonding curve or a Uniswap-V2 pair that caches reserves will desync.
     Any contract holding xStocks must count in *shares*, or re-read `balanceOf` every time.
   - The issuer can **pause all transfers**, apply a **sanctions list**, and **upgrade the code**.
4. **SunPump only prices tokens in TRX, and its revenue has collapsed. [3rd]** USDT-priced curves would
   already be new on Tron.
5. **On Solana, the "pair with anything" launchpads are built on Raydium LaunchLab. [docs]** TEBFun and
   StonkFun (since Sep 2026) are front ends plus config on Raydium's launchpad program. **Tron has no
   equivalent**, so we must write and audit our own curve, factory and migration contracts.

---

## 1. Competitor teardown

### Pump.fun (Solana): the benchmark
- Create: free. Curve fee **1.25%** (0.95% protocol / 0.30% creator) since May 2025. [3rd, consistent]
- Graduates at about 85 SOL / about $69k market cap → **PumpSwap** (its own DEX; migration fee removed). [3rd]
- After graduation: tiered fee by market cap, 1.25% falling toward 0.30%. [3rd]
- Quote assets: SOL, USDC. Q1 2026 revenue $124.7M. RICO/gambling class action pending (SDNY 1:25-cv-00880).
- Lesson: owning the DEX you graduate to (PumpSwap) captures fees after graduation as well as before.

### Raydium LaunchLab (Solana): the shared engine behind TEBFun and StonkFun
- Platforms register a **platform config**: they set their own fee in bps×100 (10000 = 1%), the creator
  fee, and which quote mints they allow. [docs]
- Fee stack per curve trade: Raydium protocol 0.25% + platform fee + creator fee + optional referral ("share") fee up to 0.5%. [docs]
- Curve types: 0 constant product, 1 fixed price, 2 linear. [docs]
- Graduates to Raydium CPMM. LP locked. Creator and platform claim fees from vaults. [docs]

### TEBFun (Solana): ToS provided by user
- Non-custodial front end on LaunchLab. About **55 quote pairs** (SOL, USDC, xStocks, majors, memes, own $TEB).
- Curve: 1% pool fee = 0.5% creator / 0.5% TEBFun. After graduation the creator gets 0.05%.
- "Reward" tokens: Token-2022 **1% or 3% transfer tax** on *every* transfer. A keeper harvests it and pays
  the **top 50 holders (≥0.01%)** in the quote asset. Payout only once the pot passes a threshold scaled to
  market cap. 0.75% platform curve fee; creator gets 0%.
- Launch costs about 0.011 SOL rent. An optional first buy of up to 75% of supply is a separate signature.
- 0.5% service fee on swaps made from token pages. 1% of daily fees goes to a "callout" referral pot paid in $TEB.
- Platform fees may fund $TEB buybacks ("not guaranteed").
- **No legal entity disclosed.** Contact is X/Telegram only; global access; the user decides if it's legal for them.
- Has a keeper hot key stored on the server (scoped to harvest and pay).

### StonkFun (Solana): ToS provided by user
- "Launch coins paired with anything": memes, stocks, currencies, commodities. $STONK paired with SPYx, about $23M market cap (screenshot).
- Moved from Meteora DBC to **Raydium LaunchLab** in Sep 2026 after problems with sniping, a centralized
  operator wallet, one-sided pools and poor routing. [3rd: Blocmates]
- About 1% platform fee (sources disagree on whether 0.5% goes to the creator). Transfer tax on most launches
  (about 73% of launches checked carried 1% or 3%). Fees fund **Burn & Earn** buybacks and burns of STONK. [3rd]
- **Has an entity** ("a corporation", name given on request), unlike TEBFun. ToS features:
  - Blocks **US, Canada, UK** + sanctioned regions; "business or professional capacity" users.
  - States it is not CFTC-registered and that nothing on the site is an offer of a security or derivative.
  - Rewards and buybacks are described as discretionary, using its own funds, owed to no one, and
    creating no claim for holders. This wording is deliberate, to avoid looking like a dividend.
  - Mandatory ICDR arbitration + class-action waiver; liability cap of $100 or fees paid; indemnity.
  - API and public docs. No accounts; wallet connection only.

### Four.meme (BNB)
- 1% curve fee (minimum 0.001 BNB). Graduates at about 18–24 BNB → PancakeSwap; about 0.5 BNB migration fee. [3rd]
- Q1 2026 revenue $16M, down from $54M in Q4 2025. Reportedly paused token creation at one point in 2026. [3rd]

### Flap (BNB)
- Curve → PancakeSwap. About 1% fee. **2% wallet cap during the curve** for zero-tax tokens. Sep 2026:
  anyone can create a launchpad, plus **custom quote tokens**. [3rd: RootData]
- Note: this repo already has `flap-app/` and `builder-finder/flap-app-source`. We have worked with Flap before.

### SunPump (Tron): the only direct competitor
- About 20 TRX to create; 1% curve fee; graduates at about 100k TRX (about $69k) → **SunSwap V2**; about
  3k TRX migration fee; LP burned. [3rd, docs.sun.io unreachable until now]
- **TRX-only.** Revenue fell from $5.3M (Q3 2024) to about $33K (Q2 2026). [3rd]
- Contract source is **not** in github.com/sun-protocol (only SunSwap v1.5/v2/v3/v4, routers, SDKs).
- **To do:** find its contract addresses on chain and read its curve and fee settings.

---

## 2. Comparison of Grok's MVP plan with the on-chain facts

| Grok step | Reality | Verdict |
|---|---|---|
| Launch against hardcoded TSLAx/NVDAx/AAPLx | No float and no pool on Tron. Users can't get these tokens. Multiplier balances break naive curves. Issuer can pause. | **Not possible today.** Build quote-asset support generically and turn xStocks on once a SunSwap pool exists. |
| Simple bonding curve | Fine. | OK |
| 2–3% tax into a reward pool | Doable (TRC-20 with transfer tax). But CEXs and routers break on fee-on-transfer tokens, and **paying holders from a tax is the most security-like feature** (StonkFun's ToS works hard to deny it). | Defer, or make it opt-in per token with the creator disclosing it. |
| Manual "Claim xStock" button | We would have to acquire xStocks, but there's no Tron market. xStocks are **not available to US persons**, and minting/redeeming requires Backed's whitelist. Paying out tokenized stock is close to distributing securities. | **Drop for v1.** |
| Graduate → SunSwap pool + LP burn | Matches SunPump. Choose V2 (simple, the curve and pair formula match). | OK |
| Ugly but usable frontend | Fine. Website + wallet connect only (no Telegram, per decision). | OK |

---

## 3. Tron technical checklist (each item to confirm on the Nile testnet)

- **VM:** TVM is Solidity-compatible; compile with tron-solc (e.g. 0.8.20, the same compiler Backed used, seen on chain).
  Addresses are base58 `T...` (hex with 0x41 prefix). Tooling: TronBox, or Foundry plus a TronWeb deploy script.
- **Fees:** Energy (computation) + Bandwidth (tx bytes). Each account gets about 600 free bandwidth per day.
  Callers must set `fee_limit`. **Failed transactions still burn energy.** [unverified: current energy price in sun]
- **Gasless trading, native:** a contract's deployer can set `consume_user_resource_percent` (0 = deployer pays
  all energy) up to `origin_energy_limit`. If we stake TRX for energy on the deployer account, users only spend
  bandwidth, which the free daily allowance covers. **Most important item to test.**
- **USDT quirks:** Tether can blacklist any address (including our curve). USDT `transfer` doesn't return bool
  on some chains; on Tron it does, but use a SafeERC20-style wrapper anyway.
- **Wallets (website):** TronLink (extension + app), TokenPocket, OKX, Bitget, Trust, Ledger, via
  `@tronweb3/tronwallet-adapters` (includes WalletConnect). [unverified: current package names and versions]
- **Graduation target:** SunSwap V2 factory and router. Read addresses from the sun-protocol GitHub and confirm on chain.
- **Indexing:** TronGrid event API (API key, rate limits) or our own node/indexer for the token board and charts.
- **Front-running:** 3s blocks, 27 super representatives. Sandwich bots exist on SunSwap. [unverified: how bad]
  Mitigations: per-wallet cap, max-slippage parameter, first-block delay.
- **Token metadata:** wallets and Tronscan show logo/name from Tronscan's token record (manual submission). Check whether this can be automated.

---

## 4. Sources
- Tronscan API (apilist.tronscanapi.com): xStocks deployer `TCq5ut4WNk9EWya4bAyeoCe7yEd7RRkExc`, TSLAx `TTfj39Vm7ATpNJMsfDUWYVzxK8mPPA4yYE`, NVDAx `TNMR6r9Z4cL7eWNrNQ4e4sm2XPhhifexZU`, AAPLx `TZ7nsyCuQq1cusCtex6V4qbzWcb3NbibAM`, SPYx `TKN6A3wSWHdZGanW5wBFkeFq2Yw3rhGqNz`, USDT `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`
- Raydium LaunchLab docs: https://docs.raydium.io/products/launchlab/platform-config
- Pump.fun fees: https://blofin.com/academy/education/pumpfun/pump-fun-fees-explained , https://www.theblock.co/post/347360
- StonkFun: https://www.blocmates.com/articles/what-is-stonkfun-heres-how-it-works , https://www.datawallet.com/crypto/stonk-fun-explained , https://docs.bitquery.io/docs/blockchain/Solana/stonkfun-api/
- Four.meme: https://cryptoslate.com/products/four-meme/
- Flap: https://www.rootdata.com/projects/detail/flap?k=MTMxOTg%3D
- SunPump: https://tronguide.pages.dev/ecosystem/sunpump/ , https://blog.mexc.com/what-is-sunpump-and-how-does-it-work/
- xStocks on Tron: https://www.theblock.co/post/367638
