import { ethers } from "ethers"

// Keep requests well below the hundreds-of-NFT transaction that some wallets
// cannot simulate. Reduce the batch only during a read-only gas preflight,
// never after a wallet has been asked to submit a transaction.
export const MAX_CLAIM_BATCH = 100
const GAS_BUDGET = ethers.BigNumber.from(6000000)
const hashPattern = /^0x[0-9a-f]{64}$/i

export function claimTokenIds(ids) {
  return [...new Set(ids.filter(id => Number.isSafeInteger(id) && id >= 0))]
}

function resourceError(error) {
  const message = [error?.message, error?.reason, error?.error?.message, error?.error?.error?.message]
    .filter(Boolean).join(" ")
  return !/execution reverted|user rejected|user denied|insufficient funds/i.test(message) &&
    /out of gas|gas (?:limit|required|allowance|cap)|exceeds (?:block|transaction).*gas|exceeds allowance|payload too large|request entity too large|response size exceeded|status.?413/i.test(message)
}

export async function claimInBatches({
  tacoType, tokenIds, getContract, onProgress = () => {},
  onPending = () => {}, onConfirmed = () => {},
}) {
  let remaining = claimTokenIds(tokenIds)
  const total = remaining.length
  const confirmed = []
  let limit = MAX_CLAIM_BATCH
  let pendingHash = null
  let settled = false
  try {
    while (remaining.length) {
      let batch, contract, estimate
      while (true) {
        batch = remaining.slice(0, limit)
        onProgress({ phase: "checking", total, completed: total - remaining.length, count: batch.length })
        contract = await getContract()
        try {
          estimate = ethers.BigNumber.from(await contract.estimateGas.claimAll(tacoType, batch))
          if (estimate.mul(120).div(100).gt(GAS_BUDGET)) throw new Error("Estimated gas limit exceeds safe batch budget")
          break
        } catch (error) {
          if (batch.length === 1 || !resourceError(error)) throw error
          limit = Math.max(1, Math.floor(batch.length / 2))
        }
      }
      onProgress({ phase: "approve", total, completed: total - remaining.length, count: batch.length })
      // Recheck wallet/chain immediately before each wallet request.
      contract = await getContract()
      settled = false
      let tx
      try {
        tx = await contract.claimAll(tacoType, batch, { gasLimit: estimate.mul(120).div(100) })
      } catch (error) {
        // Some wallet providers return a submitted hash alongside an error.
        const hash = error?.transactionHash || error?.transaction?.hash
        if (hashPattern.test(hash || "")) {
          pendingHash = hash
          onPending({ hash, ids: batch })
        }
        throw error
      }
      pendingHash = tx.hash
      onPending({ hash: pendingHash, ids: batch })
      onProgress({ phase: "confirming", total, completed: total - remaining.length, count: batch.length })
      let receipt
      try {
        receipt = await tx.wait()
      } catch (error) {
        if (error?.code === "TRANSACTION_REPLACED" && error.reason === "repriced" && !error.cancelled) {
          receipt = error.receipt
        } else {
          if (error?.receipt && (error.receipt.status === 0 || error?.code === "TRANSACTION_REPLACED")) {
            settled = true
            pendingHash = null
            onPending(null)
          }
          throw error
        }
      }
      if (receipt?.status !== 1) {
        if (receipt?.status === 0) {
          settled = true
          pendingHash = null
          onPending(null)
        }
        throw new Error("Claim transaction was not confirmed successful")
      }
      const hash = receipt.transactionHash || pendingHash
      settled = true
      remaining = remaining.slice(batch.length)
      confirmed.push(...batch)
      pendingHash = null
      onConfirmed({ hash, ids: batch, remaining: [...remaining] })
      onProgress({ phase: "confirmed", total, completed: total - remaining.length, count: batch.length })
    }
    return { confirmed, remaining, pendingHash: null }
  } catch (error) {
    // Never retry a failed send or partially confirmed batch automatically.
    return { confirmed, remaining, pendingHash: settled ? null : pendingHash, error }
  }
}

// A checkpoint survives tab refresh. Only a known receipt can resolve a
// submitted batch. Never re-submit IDs from an unresolved transaction.
export const claimPlanKey = (address, tacoType) => "tacotribe-claim-plan-v1:" + address.toLowerCase() + ":" + tacoType

export function readClaimPlan(storage, key) {
  try {
    const plan = JSON.parse(storage.getItem(key) || "null")
    if (!plan || !Array.isArray(plan.remaining)) return null
    const remaining = claimTokenIds(plan.remaining)
    const pending = plan.pending && hashPattern.test(plan.pending.hash || "") && Array.isArray(plan.pending.ids)
      ? { hash: plan.pending.hash, ids: claimTokenIds(plan.pending.ids) } : null
    return remaining.length || pending ? { remaining, pending } : null
  } catch { return null }
}

export function saveClaimPlan(storage, key, plan) {
  try {
    if (plan?.remaining?.length || plan?.pending) storage.setItem(key, JSON.stringify(plan))
    else storage.removeItem(key)
  } catch { /* a browser may decline local storage */ }
}
