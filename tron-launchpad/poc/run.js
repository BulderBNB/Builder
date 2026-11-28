// Compile CurveToken, deploy to a local Tron node (tronbox/tre), run trades, report energy per action.
// Usage: docker run -d -p 9090:9090 tronbox/tre ; node run.js
const fs = require('fs');
const solc = require('solc');
const { TronWeb } = require('tronweb');

const NODE = process.env.TRON_NODE || 'http://127.0.0.1:9090';
const SUN = 1_000_000n;

async function main() {
  const src = fs.readFileSync(__dirname + '/contracts/CurveToken.sol', 'utf8');
  const out = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { 'CurveToken.sol': { content: src } },
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  if (out.errors?.some(e => e.severity === 'error')) { console.error(out.errors); process.exit(1); }
  const c = out.contracts['CurveToken.sol'].CurveToken;

  const keys = (await (await fetch(NODE + '/admin/accounts-json')).json()).privateKeys;
  const tw = (k) => new TronWeb({ fullHost: NODE, privateKey: k });
  const deployer = tw(keys[0]), alice = tw(keys[1]);
  const feeTo = deployer.defaultAddress.base58;

  const receipt = async (t, txid) => {
    for (let i = 0; i < 40; i++) {
      const r = await t.trx.getTransactionInfo(txid);
      if (r && r.id) return r;
      await new Promise(s => setTimeout(s, 500));
    }
    throw new Error('no receipt ' + txid);
  };
  const energy = (r) => r.receipt?.energy_usage_total ?? 0;
  const results = [];

  // Deploy (vTrx = 35,000 TRX, vTok = 1.073B: pump.fun-like; matches SunPump's ~138k TRX final virtual reserve)
  const tx = await deployer.transactionBuilder.createSmartContract({
    abi: c.abi, bytecode: c.evm.bytecode.object, feeLimit: 1_000 * 1e6,
    userFeePercentage: 100, originEnergyLimit: 10_000_000,
    parameters: ['POC Meme', 'POC', feeTo, 100, (35_000n * SUN).toString(), (1_073_000_000n * 10n ** 18n).toString()],
  }, deployer.defaultAddress.hex);
  const signed = await deployer.trx.sign(tx);
  const sent = await deployer.trx.sendRawTransaction(signed);
  const dr = await receipt(deployer, sent.txid);
  const addr = deployer.address.fromHex(dr.contract_address);
  results.push(['deploy token+curve', energy(dr), dr.receipt.result]);

  const ct = await alice.contract(c.abi, addr);
  const call = async (label, p) => { const id = await p; const r = await receipt(alice, id); results.push([label, energy(r), r.receipt.result]); return r; };

  await call('buy #1 (100 TRX, first-time holder)', ct.buy(0).send({ callValue: Number(100n * SUN), feeLimit: 1e9 }));
  await call('buy #2 (1,000 TRX, existing holder)', ct.buy(0).send({ callValue: Number(1000n * SUN), feeLimit: 1e9 }));
  const bal = BigInt(await ct.balanceOf(alice.defaultAddress.base58).call());
  await call('sell 50% of balance', ct.sell((bal / 2n).toString(), 0).send({ feeLimit: 1e9 }));
  await call('sell rest (balance -> 0)', ct.sell((bal - bal / 2n).toString(), 0).send({ feeLimit: 1e9 }));
  const cd = await deployer.contract(c.abi, addr);
  const id = await cd.claimFees().send({ feeLimit: 1e9 });
  const r = await receipt(deployer, id); results.push(['claimFees', energy(r), r.receipt.result]);

  const trxPrice = Number(process.env.TRX_USD || 0.2995);
  console.log(`contract ${addr}\n`);
  console.log('action'.padEnd(40), 'energy'.padStart(8), ' burn@100sun   rent@40sun  result');
  for (const [l, e, res] of results) {
    const burn = e * 100 / 1e6, rent = e * 40 / 1e6;
    console.log(l.padEnd(40), String(e).padStart(8), `  ${burn.toFixed(2)} TRX ($${(burn * trxPrice).toFixed(2)})  ${rent.toFixed(2)} TRX ($${(rent * trxPrice).toFixed(2)})  ${res}`);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
