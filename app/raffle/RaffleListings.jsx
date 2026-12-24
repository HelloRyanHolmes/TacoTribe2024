import Art from "../../components/UI/CollectionArt"
import useCollectionName from "../../components/UI/useCollectionName"
import {useEffect, useState} from "react"
import Image from "next/image"
import {ethers} from "ethers"
import {readWinners} from "../../utils/winners.mjs"
import {polygonReads} from "../../utils/polygonReads"
import {contractAdds} from "../../utils/contractAdds"
import abi from "../../utils/newAbis/raffleabi"
import OwnerTools from "../../components/OwnerTools"
import styles from "../../components/RaffleBoard.module.css"
import RaffleFetcher, { TicketStats } from "../../components/UI/Raffle/raffleFetcher"
import PastWinners from "../../components/UI/Raffle/pastwinners"
const banner="/fast/v1/ui/taco-raffle.webp"

function PrizeTile({row,selected,onSelect}) {
  const id=String(row[1])
  const label=useCollectionName(row[0]) || "NFT"
  const name=label+" #"+id
  const soldOut=ethers.BigNumber.from(row[3]).gte(row[4])
  return <div className={styles.card}>
    <div className={styles.tile}>
      <Art address={row[0]} tokenId={id} name={name} className={styles.preview}/>
      <button type="button" aria-pressed={selected}
        aria-label={name+(soldOut?" - Sold out":"")} title={name} onClick={onSelect}>
        <span className={styles.prizeLabel}>{label}<br/>#{id}{soldOut?" - Sold out":""}</span>
      </button>
    </div>
    <TicketStats data={row}/>
  </div>
}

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
  // Balance the rows while keeping every active prize visible.
  const columns = count<=5 ? count : Math.ceil(count/2)
  const phoneColumns = count<=4 ? 2 : count<=9 ? 3 : 4
  const reload = <button className={styles.retry} onClick={()=>{select(0);retry(n=>n+1)}}>Retry</button>
  return <section aria-label="Taco Raffle" className={styles.board}>
    <div className={styles.top}>
      <Image priority src={banner} width={2801} height={520} alt="Taco Raffle" className={styles.banner}/>
      {count>1 && <p className={styles.unit}>Ticket prices in $GUAC</p>}
      <OwnerTools key={address}/>
    </div>
    <div className={styles.layout}>
      <section className={styles.active} aria-label="Active raffles">
        {count>1 ? <>
          <h2 className={styles.choose}>Choose a prize</h2>
          <div className={styles.gallery} role="group" aria-label="Raffle prizes"
            style={{"--wide":columns, "--wide-rows":Math.ceil(count/columns),
                    "--phone":phoneColumns, "--phone-rows":Math.ceil(count/phoneColumns)}}>
            {active.map(({row,index},i)=><PrizeTile key={index+":"+row[0]+":"+row[1]} row={row} selected={selected===i} onSelect={()=>select(i)}/>)}
          </div>
        </> : <h2>{count ? "Active raffle" : "Raffles"}</h2>}
        {active === null && <p>Loading raffles…</p>}
        {active === undefined && <p>Could not load raffles. {reload}</p>}
        {active?.length === 0 && <p>No active raffles yet</p>}
        {current && <RaffleFetcher showImage={count===1} key={current.index+":"+current.row[0]+":"+current.row[1]} data={current.row} number={current.index}/>}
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
