import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { ethers } from "ethers"
import { MAX_CLAIM_BATCH, claimInBatches, claimTokenIds, claimPlanKey, readClaimPlan, saveClaimPlan } from "../utils/claimBatches.mjs"

const ids = count => Array.from({ length: count }, (_, i) => i + 1)
const hash = index => "0x" + index.toString(16).padStart(64, "0")
function mockWallet({ estimate, send, wait } = {}) {
  const calls = [], receipts = [], pending = [], progress = []
  const contract = {
    estimateGas: { claimAll: async (tacoType, batch) => {
      calls.push(["estimate", tacoType, [...batch]])
      return estimate ? await estimate(batch) : ethers.BigNumber.from(batch.length * 40000)
    } },
    claimAll: async (tacoType, batch, overrides) => {
      calls.push(["send", tacoType, [...batch]])
      const n = calls.filter(x => x[0] === "send").length
      assert(overrides.gasLimit.lte(6000000))
      if (send) await send(n, batch)
      return { hash: hash(n), wait: async () => {
        calls.push(["wait", tacoType, [...batch]])
        if (wait) await wait(n, batch)
        return { status: 1, transactionHash: hash(n) }
      } }
    }
  }
  const run = tokenIds => claimInBatches({
    tacoType: 7, tokenIds,
    getContract: async () => contract,
    onPending: value => pending.push(value),
    onConfirmed: receipt => receipts.push(receipt),
    onProgress: state => progress.push(state),
  })
  return { run, calls, receipts, pending, progress }
}

test("333 NFTs are processed sequentially in 100/100/100/33, with one notice per confirmed transaction", async () => {
  const wallet = mockWallet()
  const result = await wallet.run(ids(333))
  assert.equal(MAX_CLAIM_BATCH, 100)
  assert.deepEqual(result.confirmed, ids(333))
  assert.deepEqual(result.remaining, [])
  assert.deepEqual(wallet.receipts.map(r => r.ids.length), [100, 100, 100, 33])
  assert.deepEqual(wallet.calls.map(c => c[0]), ["estimate", "send", "wait", "estimate", "send", "wait", "estimate", "send", "wait", "estimate", "send", "wait"])
  assert(wallet.calls.every(call => call[1] === 7))
  assert.equal(wallet.progress.at(-1).completed, 333)
})
test("13 NFTs stay one wallet request; 106 is split safely and duplicate IDs removed", async () => {
  for (const [n, expected] of [[13, [13]], [106, [100, 6]]]) {
    const wallet = mockWallet()
    const result = await wallet.run([...ids(n), 1, 1])
    assert.deepEqual(result.confirmed, ids(n))
    assert.deepEqual(wallet.receipts.map(r => r.ids.length), expected)
  }
})
test("read-only gas estimate errors shrink batch upper bound without a premature send", async () => {
  const wallet = mockWallet({ estimate: batch => {
    if (batch.length > 25) throw Error("gas required exceeds allowance")
    return ethers.BigNumber.from(batch.length * 40000)
  } })
  const result = await wallet.run(ids(333))
  assert.equal(result.confirmed.length, 333)
  assert.deepEqual(wallet.calls.slice(0, 3).map(c => [c[0], c[2].length]), [["estimate", 100], ["estimate", 50], ["estimate", 25]])
  assert(wallet.receipts.every(r => r.ids.length <= 25))
})
test("excessive estimated gas shrinks batch before sending; an actual revert stops", async () => {
  const huge = mockWallet({ estimate: batch => ethers.BigNumber.from(batch.length * 160000) })
  assert.deepEqual((await huge.run(ids(90))).confirmed, ids(90))
  assert(huge.receipts.every(r => r.ids.length <= 30))
  const reverted = mockWallet({ estimate: () => { throw Error("execution reverted") } })
  const result = await reverted.run(ids(333))
  assert.equal(result.confirmed.length, 0)
  assert.deepEqual(result.remaining, ids(333))
  assert.deepEqual(reverted.calls.map(c => c[0]), ["estimate"])
})
test("wallet rejection after first confirmed batch stops and preserves only remaining IDs", async () => {
  const wallet = mockWallet({ send: n => { if (n === 2) throw Object.assign(new Error("User rejected"), { code: 4001 }) } })
  const result = await wallet.run(ids(333))
  assert.equal(result.confirmed.length, 100)
  assert.deepEqual(result.remaining, ids(333).slice(100))
  assert.equal(result.pendingHash, null)
  assert.equal(wallet.receipts.length, 1)
  assert.equal(wallet.calls.filter(c => c[0] === "send").length, 2)
})
test("lost RPC response after broadcast retains the pending hash, never re-sends blindly", async () => {
  const wallet = mockWallet({ wait: n => { if (n === 2) throw Error("offline") } })
  const result = await wallet.run(ids(333))
  assert.equal(result.confirmed.length, 100)
  assert.equal(result.pendingHash, hash(2))
  assert.equal(wallet.receipts.length, 1)
  assert.deepEqual(wallet.pending.at(-1), { hash: hash(2), ids: ids(333).slice(100, 200) })
  assert.equal(wallet.calls.filter(c => c[0] === "send").length, 2)
})
test("successful repriced transaction uses only replacement hash; reverted transaction never announces", async () => {
  const replaced = mockWallet({wait: () => { throw Object.assign(Error("repriced"), {
    code: "TRANSACTION_REPLACED", reason: "repriced", cancelled: false, receipt: { status: 1, transactionHash: hash(444) }
  }) }})
  assert.equal((await replaced.run(ids(13))).confirmed.length, 13)
  assert.equal(replaced.receipts[0].hash, hash(444))
  const failed = mockWallet({wait: () => { throw Object.assign(Error("reverted"), {receipt:{status:0}}) }})
  const r = await failed.run(ids(13))
  assert.equal(r.pendingHash, null)
  assert.equal(r.confirmed.length, 0)
  assert.equal(failed.receipts.length, 0)
})
test("checkpoint restores exact remaining IDs and pending hash; storage unavailable does not throw", () => {
  const map = new Map()
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }
  const key = claimPlanKey("0xABCD", 7)
  assert.deepEqual(claimTokenIds([1, 1, 2, 3, -1, null]), [1,2,3])
  saveClaimPlan(storage, key, {remaining: [101, 102], pending:{hash:hash(2), ids:[101, 102]}})
  assert.deepEqual(readClaimPlan(storage, key), {remaining:[101, 102], pending:{hash:hash(2), ids:[101, 102]}})
  assert.equal(readClaimPlan(storage, claimPlanKey("0xabcd", 8)), null)
  saveClaimPlan(storage, key, null)
  assert.equal(readClaimPlan(storage, key), null)
  assert.equal(readClaimPlan(undefined, key), null)
  assert.doesNotThrow(() => saveClaimPlan(undefined, key, {remaining:[1]}))
})
test("the live /stake SoftStake component uses batched runner; loading progress and resume messaging wired", async () => {
  const entry = await readFile(new URL("../components/UI/template/stakeTemplate.js", import.meta.url), "utf8")
  const soft = await readFile(new URL("../components/UI/Buttons/StakingButtons/SoftStake.jsx", import.meta.url), "utf8")
  const loader = await readFile(new URL("../components/UI/Loader/Loader.jsx", import.meta.url), "utf8")
  assert.match(entry, /<SoftStake holding=/)
  assert.match(soft, /await claimInBatches/)
  assert.match(soft, /Confirm All|Claim All/)
  assert.match(soft, /approve each batch/)
  assert.match(soft, /onConfirmed:[\s\S]*?queueAnnouncement\(hash\)/)
  assert.match(soft, /getTransactionReceipt\(pending.hash\)/)
  assert.doesNotMatch(soft, /contract\?\.claimAll/)
  assert.match(loader, /typeof loader === 'string'/)
})
