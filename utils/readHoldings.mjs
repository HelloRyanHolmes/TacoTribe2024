import { ethers } from "ethers"

const methods = ["balanceTaco", "balanceDoodle", null, "balancePT", "balanceDP",
  "balanceBT", "balanceGT", "balanceGS", "tokenOfOwner"]

export async function readHoldings(contract, type, address) {
  const method = methods[type]
  if (!method) throw new Error("Unknown staking collection")
  const data = await contract[method](address)
  return data.map(item => ({
    tokenId: Number(item.tokenId),
    stakeType: Number(item.stakeType),
    guac: Number(ethers.utils.formatEther(item.unclaimed)),
  }))
}

const labels = ["Taco", "Doodled Tacos", null, "Pixel Taco", "Pixel Doodle Tacos",
  "Baby Taco", "Guaco Tribe", "GUAC vs SOUR CREAM", "Taco Sauce"]

export function visibleHoldings(holding, tacoType, stakeType) {
  return holding.filter(item => item.stakeType === stakeType).map(({ tokenId, guac }) => ({
    name: labels[tacoType] + " #" + tokenId,
    tokenId,
    tacoType,
    unclaimedAmount: guac,
  }))
}
