"use client"
import { contributorAddress } from "../utils/proposals.mjs"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import { useAccount, useNetwork } from "wagmi"
import { ethers } from "ethers"
import { polygonReads } from "../utils/polygonReads"
import { contractAdds } from "../utils/contractAdds"

const Manager = dynamic(() => import("./ListingManager"))
const DepositPanel = dynamic(() => import("./DepositPanel"))

export default function OwnerTools({market = false}) {
  const {address} = useAccount()
  const {chain} = useNetwork()
  const target = market ? contractAdds.minimart : contractAdds.raffle
  const [owner, setOwner] = useState("")
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!address) return
    let cancelled = false
    const app = new ethers.Contract(target, ["function owner() view returns(address)"], polygonReads())
    setOwner("")
    app.owner().then(value => { if (!cancelled) setOwner(value.toLowerCase()) })
      .catch(() => { if (!cancelled) setOwner("failed") })
    return () => { cancelled = true }
  }, [address, target, retry])
  if (!address) return null
  if (owner === "failed") return <button type="button" onClick={() => setRetry(n=>n+1)}>Retry wallet permissions</button>
  const contributor = address.toLowerCase() === contributorAddress && owner !== contributorAddress
  if (!owner) return null
  if (owner !== address.toLowerCase() && !contributor) {
    return chain?.id===137 && typeof window!=="undefined" && new URLSearchParams(window.location.search).get("recoverDeposit")==="1"
      ? <DepositPanel account={address} market={market} /> : null
  }
  if (chain?.id !== 137) return <p>Switch to Polygon to manage listings.</p>
  return <Manager key={target+address} account={address} market={market} contributor={contributor} owner={owner} />
}
