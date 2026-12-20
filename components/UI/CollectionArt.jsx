import { contractAdds } from "../../utils/contractAdds"
import TokenArt from "./Buttons/StakingButtons/TokenArt"

const types = new Map([
  [contractAdds.tacoTribe, 0], [contractAdds.doodleTacos, 1],
  [contractAdds.pixelTacos, 3], [contractAdds.pixelDoodle, 4],
  [contractAdds.babyTacos, 5], [contractAdds.guacoTribe, 6],
  [contractAdds.guacSour, 7], [contractAdds.sauce, 8],
].map(([address, type]) => [address.toLowerCase(), type]))

// Local copies of the raffle prizes, verified against the collection's IPFS images.
const prizes = new Set(['8013', '5261', '5303', '5314', '6603', '6652', '6634', '6630', '4066', '5278', '5298'])

export default function CollectionArt({ address, tokenId, name, className, metadataImage }) {
  const contract = address.toLowerCase()
  const type = types.get(contract)
  const id = String(tokenId)
  const original = type === 0 && prizes.has(id) ? '/art/prizes/' + id + '.png' : undefined
  const fallback = type === undefined
    ? metadataImage || 'https://tacotribe.s3.ap-south-1.amazonaws.com/raffles/' + contract + id
    : undefined
  return <TokenArt key={contract + ':' + id} type={type} tokenId={id} name={name}
    original={original} fallback={fallback} className={className} />
}
