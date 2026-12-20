import { ethers } from "ethers"

// Read only. Keep transaction signers on the connected wallet.
let provider
export function polygonReads() {
  if (!provider) {
    provider = new ethers.providers.StaticJsonRpcProvider({
      url: "https://polygon-mainnet.infura.io/v3/572a699984034c5bb63ebdc9dafa15d1",
      timeout: 12000,
      throttleLimit: 1,
    }, 137)
  }
  return provider
}
