import {useEffect, useState} from "react"
import Image from "next/image"
import {ethers} from "ethers"
import {readWinners} from "../../utils/winners.mjs"
import {polygonReads} from "../../utils/polygonReads"
import {contractAdds} from "../../utils/contractAdds"
import abi from "../../utils/newAbis/raffleabi"
import OwnerTools from "../../components/OwnerTools"
import styles from "../../components/RaffleBoard.module.css"
import RaffleFetcher from "../../components/UI/Raffle/raffleFetcher"
import PastWinners from "../../components/UI/Raffle/pastwinners"
const banner="/fast/v1/ui/taco-raffle.webp"

export default function Listings({address}) {
  const [active,setActive] = useState(null)
  const [winners,setWinners] = useState(null)
  const [selected,select] = useState(0)
  const [refresh,retry] = useState(0)
  useEffect(()=>{
    let live = true
    setActive(null)
    setWinners(null)
    const contract = new ethers.Contract(contractAdds.raffle,abi,polygonReads())
    contract.fetchActiveRaffles({from:address}).then(rows=>{
      if(live) setActive(rows.map((row,index)=>({row,index})).filter(({row})=>row[0]!==ethers.constants.AddressZero))
    }).catch(()=>{if(live)setActive(undefined)})
    readWinners(contract,address).then(rows=>{if(live)setWinners(rows)})
      .catch(()=>{if(live)setWinners(undefined)})
    return ()=>{live=false}
  },[address,refresh])
  const current = active?.[selected]
  const count = active?.length || 0
  const reload = <button className={styles.retry} onClick={()=>{select(0);retry(n=>n+1)}}>Retry</button>
  return <section aria-label="Taco Raffle" className={styles.board}>
    <div className={styles.top}>
      <Image priority src={banner} width={2801} height={520} alt="Taco Raffle" className={styles.banner}/>
      <OwnerTools key={address}/>
    </div>
    <div className={styles.layout}>
      <section className={styles.active} aria-label="Active raffles">
        <div className={styles.picker}>
          {count>1 ? <>
            <button aria-label="Previous raffle" onClick={()=>select((selected+count-1)%count)}>‹</button>
            <select aria-label="Choose raffle" value={selected} onChange={e=>select(Number(e.target.value))}>
              {active.map(({row,index},i)=><option key={index} value={i}>Raffle {i+1} of {count} · #{String(row[1])}</option>)}
            </select>
            <button aria-label="Next raffle" onClick={()=>select((selected+1)%count)}>›</button>
          </> : <h2>{count ? "Active raffle" : "Raffles"}</h2>}
        </div>
        {active === null && <p>Loading raffles…</p>}
        {active === undefined && <p>Could not load raffles. {reload}</p>}
        {active?.length === 0 && <p>No active raffles yet</p>}
        {current && <RaffleFetcher key={current.index+":"+current.row[0]+":"+current.row[1]} data={current.row} number={current.index}/>}
      </section>
      <section className={styles.history}>
        <h2>Previous winners</h2>
        {winners === null && <p>Loading winners…</p>}
        {winners === undefined && <p>Could not load winners. {reload}</p>}
        {winners?.length === 0 && <p>No previous winners yet</p>}
        <div className={styles.results}>
          {winners?.map((data,i)=><PastWinners key={i+":"+data[0]+":"+data[1]} data={data}/>)}
        </div>
      </section>
    </div>
  </section>
}
