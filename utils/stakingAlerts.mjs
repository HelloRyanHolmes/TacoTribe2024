import {ethers} from "ethers"

const STAKING="0x3Dc1642f53EE8546D2908ecD0D6A31e961f71E3D"
const MULTICALL="0xcA11bde05977b3631167028862bE2a173976CA11"
// Polygon deployment verified at current and historical blocks. Pin bytecode;
// perform only eth_call against the published aggregate3 read interface.
const MULTICALL_CODE_HASH="0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891"
const abi=new ethers.utils.Interface([
  "function softStake(uint256,uint256)","function softStakeAll(uint256,uint256[])",
  "function stake(uint256,uint256)","function stakeAll(uint256,uint256[])",
  "function claim(uint256,uint256)","function claimAll(uint256,uint256[])",
  "function unstake(uint256,uint256)","function unstakeAll(uint256,uint256[])",
  "function tokenSoftStakedAt(uint256,uint256) view returns(uint256)",
  "function tokenHardStakedAt(uint256,uint256) view returns(uint256)",
  "function tokenOwnerOf(uint256,uint256) view returns(address)",
  "function tacoContract(uint256) view returns(address)",
  "function ownerOf(uint256) view returns(address)"
])
const multicall=new ethers.utils.Interface(["function aggregate3(tuple(address target,bool allowFailure,bytes callData)[] calls) payable returns(tuple(bool success,bytes returnData)[])"])
const stakeMethods=["softStake","softStakeAll","stake","stakeAll"]
const touchedMethods=[...stakeMethods,"claim","claimAll","unstake","unstakeAll"]
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase()
const n=v=>ethers.BigNumber.from(v).toNumber()
const tag=v=>ethers.utils.hexValue(v)
const done=status=>({status})
const MAX_TOKENS=512, GROUP=100
const transferTopic=ethers.utils.id("Transfer(address,address,uint256)")
const addrTopic=a=>ethers.utils.hexZeroPad(a,32).toLowerCase()
export const stakingMethod=data=>typeof data==="string"&&stakeMethods.find(m=>data.toLowerCase().startsWith(abi.getSighash(m)))

function decode(data,methods=stakeMethods) {
  const method=typeof data==="string"&&methods.find(m=>data.toLowerCase().startsWith(abi.getSighash(m)))
  if(!method||data.length>131200)return null
  try{
    const args=abi.decodeFunctionData(method,data)
    if(!same(abi.encodeFunctionData(method,args),data))return null
    const ids=(method.endsWith("All")?args[1]:[args[1]]).map(String)
    return {method,type:args[0].toString(),ids,hard:method==="stake"||method==="stakeAll"}
  }catch{return null}
}
const spec=(target,method,args)=>({target,method,args})
async function readMany(rpc,specs,block){
  const out=[]
  for(let start=0;start<specs.length;start+=GROUP*2){
    const groups=[specs.slice(start,start+GROUP),specs.slice(start+GROUP,start+GROUP*2)].filter(g=>g.length)
    const responses=await Promise.all(groups.map(async group=>{
      const data=multicall.encodeFunctionData("aggregate3",[group.map(c=>[c.target,true,abi.encodeFunctionData(c.method,c.args)])])
      const raw=await rpc("eth_call",[{to:MULTICALL,data},tag(block)])
      const result=multicall.decodeFunctionResult("aggregate3",raw)[0]
      if(result.length!==group.length)throw Error("Incomplete historical read")
      return result.map((r,j)=>{
        if(!r.success)return null
        try{return abi.decodeFunctionResult(group[j].method,r.returnData)[0]}catch{return null}
      })
    }))
    out.push(...responses.flat())
  }
  return out
}

// One announcement per direct confirmed staking transaction. Not a first-ever
// wallet claim: no history provider, no index/API key, no paid service.
export async function verifyStake({hash,rpc,tx,receipt,block,head,depth,collections,labels}){
  const stake=decode(tx.input||tx.data)
  if(!stake||!stake.ids.length||stake.ids.length>MAX_TOKENS||new Set(stake.ids).size!==stake.ids.length||
      !ethers.utils.isAddress(tx.from)||same(tx.from,ethers.constants.AddressZero))return done("ignored")
  const collection=collections[stake.type],wallet=tx.from.toLowerCase()
  if(!collection)return done("ignored")
  if(head-block+1<depth)return done("pending")
  const canonical=await rpc("eth_getBlockByNumber",[tag(block),true])
  if(!canonical||!same(canonical.hash,receipt.blockHash)||!Array.isArray(canonical.transactions))return done("pending")
  const index=n(tx.transactionIndex),actual=canonical.transactions[index]
  if(n(receipt.transactionIndex)!==index||!actual||!same(actual.hash,hash)||!same(actual.from,wallet)||
    !same(actual.to,STAKING)||!same(actual.input||actual.data,tx.input||tx.data)||n(actual.transactionIndex)!==index)return done("pending")
  // Ignore unrelated calls in the same block, but overlapping token writes and
  // unknown state-setting methods make the historical before/after proof ambiguous.
  const selected=new Set(stake.ids)
  if(canonical.transactions.some(t=>{
    if(!same(t.to,STAKING)||same(t.hash,hash))return false
    const touched=decode(t.input||t.data,touchedMethods)
    return !touched||(touched.type===stake.type&&touched.ids.some(id=>selected.has(id)))
  }))return done("ignored")
  const stamp=n(canonical.timestamp)
  const codes=await Promise.all([block-1,block].map(b=>rpc("eth_getCode",[MULTICALL,tag(b)])))
  if(codes.some(code=>typeof code!=="string"||!same(ethers.utils.keccak256(code),MULTICALL_CODE_HASH)))return done("ignored")
  const mode=stake.hard?"tokenHardStakedAt":"tokenSoftStakedAt"
  const before=[spec(STAKING,"tacoContract",[stake.type])]
  const after=[spec(STAKING,"tacoContract",[stake.type])]
  for(const id of stake.ids){
    before.push(spec(collection,"ownerOf",[id]),spec(STAKING,mode,[stake.type,id]))
    after.push(spec(collection,"ownerOf",[id]),spec(STAKING,mode,[stake.type,id]))
    if(stake.hard)after.push(spec(STAKING,"tokenOwnerOf",[stake.type,id]))
  }
  const [oldReads,newReads]=await Promise.all([readMany(rpc,before,block-1),readMany(rpc,after,block)])
  if(!same(oldReads[0],collection)||!same(newReads[0],collection))return done("ignored")
  let b=1,a=1
  const newlyStaked=[]
  for(const id of stake.ids){
    const oldOwner=oldReads[b++],oldStamp=oldReads[b++],newOwner=newReads[a++],newStamp=newReads[a++]
    // SoftStake does not enforce ownership in the contract. Verify every token
    // independently; a fabricated or mixed invalid batch must never announce.
    if(!same(oldOwner,wallet)||!same(newOwner,stake.hard?STAKING:wallet)||
        oldStamp==null||newStamp==null||!newStamp.eq(stamp))return done("ignored")
    if(stake.hard){
      if(!same(newReads[a++],wallet))return done("ignored")
      const tokenTopic=ethers.utils.hexZeroPad(ethers.BigNumber.from(id).toHexString(),32)
      const logs=(receipt.logs||[]).filter(l=>same(l.address,collection)&&l.topics?.length===4&&
        same(l.topics[0],transferTopic)&&same(l.topics[1],addrTopic(wallet))&&same(l.topics[2],addrTopic(STAKING))&&same(l.topics[3],tokenTopic)&&
        l.data==="0x"&&l.removed!==true&&same(l.transactionHash,hash)&&same(l.blockHash,receipt.blockHash)&&n(l.blockNumber)===block)
      if(logs.length!==1||!oldStamp.isZero())return done("ignored")
    }
    // A soft call may merely reset an existing timestamp. Such IDs are not
    // newly staked; exclude from count and representative image.
    if(oldStamp.isZero())newlyStaked.push(id)
  }
  if(!newlyStaked.length)return done("ignored")
  const check=await rpc("eth_getBlockByNumber",[tag(block),false])
  if(!check||!same(check.hash,receipt.blockHash))return done("pending")
  return {status:"verified",listing:{kind:"stake",hash:hash.toLowerCase(),contract:STAKING.toLowerCase(),block,
    blockHash:receipt.blockHash.toLowerCase(),collection,recipient:wallet,count:newlyStaked.length,
    representativeId:newlyStaked[0],candidateIds:newlyStaked.slice(0,3),name:labels[collection]||"NFT"}}
}
