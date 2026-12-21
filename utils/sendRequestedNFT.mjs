import { ethers } from "ethers"
import { contributorAddress } from "./proposals.mjs"
import { same } from "./listingActions.mjs"

const transferABI=[
  "function ownerOf(uint256) view returns(address)",
  "function safeTransferFrom(address from,address to,uint256 tokenId)"
]

// Both the displayed row and the fresh inbox check must authorize this exact handoff.
export async function sendRequestedNFT({row,owner,account,check,activeSigner,isCurrent}){
  const {collection,id}=row.item
  const recipient=ethers.utils.getAddress(owner)
  function validate(){
    if(!isCurrent() || !row.requested || row.closed || Date.now()>=row.expires ||
      !same(account,contributorAddress) || same(account,recipient) || recipient===ethers.constants.AddressZero)
      throw Error("Request unavailable")
  }
  validate()
  const signer=await activeSigner(account)
  const nft=new ethers.Contract(collection,transferABI,signer)
  const args=[account,recipient,id]
  if(!same(await nft.ownerOf(id),account))throw Error("Ownership changed")
  await nft.callStatic.safeTransferFrom(...args)
  const latest=await check(row.id)
  if(latest.state!=="requested" || !same(latest.owner,recipient))throw Error("Request changed")
  const current=await activeSigner(account)
  if(!same(await current.getAddress(),account))throw Error("Wallet changed")
  validate()
  return nft.connect(current).safeTransferFrom(...args)
}
