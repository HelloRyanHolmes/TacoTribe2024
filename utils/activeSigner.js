import { getAccount } from "@wagmi/core"
import { ethers } from "ethers"

// Use the connector chosen in RainbowKit, including WalletConnect on mobile.
export function isWalletSelection(expectedAddress, expectedConnector, current=getAccount()) {
  return Boolean(expectedAddress && expectedConnector && current?.connector === expectedConnector &&
    current?.address?.toLowerCase() === expectedAddress.toLowerCase() && current?.isConnected !== false)
}

export async function activeSigner(expectedAddress, expectedConnector) {
  const selected = getAccount()
  const connector = expectedConnector ?? selected.connector
  if (!isWalletSelection(expectedAddress, connector, selected)) throw new Error("Reconnect the selected wallet")
  const signer = await signerForAccount(expectedAddress, selected)
  // A wallet/connector may genuinely change while awaiting provider/network
  // permission reads. Never start another transaction on the stale signer.
  if (!isWalletSelection(expectedAddress, connector)) throw new Error("Wallet selection changed. Reconnect before trying again.")
  return signer
}
export async function signerForAccount(expectedAddress, { connector, address }) {
  if (!connector || !address || address.toLowerCase() !== expectedAddress?.toLowerCase()) {
    throw new Error("Reconnect the selected wallet")
  }
  const wallet = await connector.getProvider()
  const provider = new ethers.providers.Web3Provider(wallet, 137)
  const [chainId, accounts] = await Promise.all([
    provider.send("eth_chainId", []),
    provider.listAccounts(),
  ])
  if (Number(chainId) !== 137 || !accounts.some(a => a.toLowerCase() === address.toLowerCase())) {
    throw new Error("Select the connected account on Polygon")
  }
  return provider.getSigner(address)
}
