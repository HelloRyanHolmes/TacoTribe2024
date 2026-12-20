import { useEffect, useState } from "react"
import { ethers } from "ethers"
import { polygonReads } from "../../../../utils/polygonReads"

const abi = [
  "function totalSupply() view returns (uint256)",
  "function paused() view returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]
const initial = { supply: "...", paused: true, balance: 0 }

export default function useMintInfo(collection, owner) {
  const [info, setInfo] = useState(initial)
  useEffect(() => {
    let cancelled = false
    let timer
    const contract = new ethers.Contract(collection, abi, polygonReads())
    async function load(attempt) {
      try {
        const [supply, paused, balance] = await Promise.all([
          contract.totalSupply(),
          owner ? contract.paused() : true,
          owner ? contract.balanceOf(owner) : 0,
        ])
        if (!cancelled) setInfo({ owner, supply: Number(supply), paused, balance: Number(balance) })
      } catch {
        if (cancelled) return
        if (attempt < 2) timer = setTimeout(() => load(attempt + 1), 1000 * 2 ** attempt)
        else setInfo({ ...initial, owner, supply: "Unavailable" })
      }
    }
    load(0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [collection, owner])
  return info.owner === owner ? info : initial
}
