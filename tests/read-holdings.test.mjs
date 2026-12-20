import test from "node:test"
import assert from "node:assert/strict"
import { readHoldings, visibleHoldings } from "../utils/readHoldings.mjs"

const types = { 0: "balanceTaco", 1: "balanceDoodle", 3: "balancePT", 4: "balanceDP",
  5: "balanceBT", 6: "balanceGT", 7: "balanceGS", 8: "tokenOfOwner" }
for (const [type, method] of Object.entries(types)) {
  test("only call " + method + " for collection " + type, async () => {
    const calls = []
    const contract = new Proxy({}, {
      get: (_, key) => async address => {
        calls.push([key, address])
        return [{ tokenId: "5251", stakeType: 1, unclaimed: "1250000000000000000" }]
      },
    })
    const result = await readHoldings(contract, Number(type), "owner")
    assert.deepEqual(calls, [[method, "owner"]])
    assert.deepEqual(result, [{ tokenId: 5251, stakeType: 1, guac: 1.25 }])
  })
}

test("each stake tab keeps the right IDs, order, labels and rewards", () => {
  const items = [1, 0, 1, 2].map((stakeType, tokenId) => ({ stakeType, tokenId, guac: 2.5 }))
  assert.deepEqual(visibleHoldings(items, 4, 1).map(n => n.tokenId), [0, 2])
  assert.deepEqual(visibleHoldings(items, 5, 0), [
    { name: "Baby Taco #1", tokenId: 1, tacoType: 5, unclaimedAmount: 2.5 },
  ])
})
