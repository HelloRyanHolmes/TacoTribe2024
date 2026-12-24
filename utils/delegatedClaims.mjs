import { ethers } from "ethers"

// This is the observed MetaMask EIP-7702 delegation manager and outer method.
// Never decode an untrusted outer call into a claimed NFT identity.
export const DELEGATION_MANAGER="0xdb9b1e94b5b69df7e401ddbede43491141047db3"
export const DELEGATED_IMPLEMENTATION="0x63c0c19a282a1b52b07dd5a65b58948a07dae32b"
export const DELEGATION_DESIGNATION="0xef0100"+DELEGATED_IMPLEMENTATION.slice(2)
const MANAGER_CODE_HASH="0x9e840526200d6736573e6f71bf8b80f618f0825075b7e3587924f81f50b534dd"
const IMPLEMENTATION_CODE_HASH="0x0a0b90e8b2bb4701283c0b44939f18a5292af9ab58e0f1f4a3413fdbdbebcc35"
const REDEEM_SELECTOR="0xcef6d209"
const EXECUTOR_SELECTOR="0xd691c964"
const TRANSFER_TOPIC=ethers.utils.id("Transfer(address,address,uint256)")
const ZERO_TOPIC=ethers.utils.hexZeroPad(ethers.constants.AddressZero,32)
const mintABI=new ethers.utils.Interface(["function mint(address,uint256)"])
const same=(a,b)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase()
const isAddress=a=>typeof a==="string"&&ethers.utils.isAddress(a)&&!same(a,ethers.constants.AddressZero)
const validHex=(a,max)=>typeof a==="string"&&a.length<=max&&/^0x(?:[a-f0-9]{2})*$/i.test(a)
const zero=v=>{try{return v!==undefined&&ethers.BigNumber.from(v).isZero()}catch{return false}}
const eqNum=(a,b)=>{try{return a!==undefined&&b!==undefined&&ethers.BigNumber.from(a).eq(b)}catch{return false}}
const selector=(data,value)=>validHex(data,524288)&&data.toLowerCase().startsWith(value)
const txInput=tx=>tx?.input||tx?.data
const MAX_NODES=4096,MAX_DEPTH=32,MAX_LOGS=4096

export const delegationTraceParams=hash=>[hash,{tracer:"callTracer",timeout:"4s",tracerConfig:{withLog:true}}]

export function delegatedEnvelope(tx){
  if(!same(tx?.to,DELEGATION_MANAGER)||!isAddress(tx.from)||!zero(tx.value)||
     !eqNum(tx.chainId,137)||!selector(txInput(tx),REDEEM_SELECTOR))return false
  if(eqNum(tx.type,4)){
    const auth=tx.authorizationList
    return Array.isArray(auth)&&auth.length===1&&eqNum(auth[0]?.chainId,137)&&same(auth[0]?.address,DELEGATED_IMPLEMENTATION)
  }
  // EIP-7702 designation persists. A later ordinary type-2 transaction can
  // use the same manager, but only when no new authorization is supplied and
  // block-specific runtime/designation evidence confirms that exact account.
  return eqNum(tx.type,2)&&(tx.authorizationList==null||
    (Array.isArray(tx.authorizationList)&&tx.authorizationList.length===0))
}

export const delegatedReceiptType=(tx,receipt)=>eqNum(tx?.type,receipt?.type)

export async function delegatedRuntimeProof(tx,recipient,block,rpc){
  if(!delegatedEnvelope(tx)||!isAddress(recipient))return false
  const persisted=eqNum(tx.type,2)
  if(persisted&&!same(tx.from,recipient))return false
  const read=(address,at)=>rpc("eth_getCode",[address,ethers.utils.hexValue(at)])
  const [manager,implementation,current,prior]=await Promise.all([
    read(DELEGATION_MANAGER,block),read(DELEGATED_IMPLEMENTATION,block),read(recipient,block),
    persisted?read(recipient,block-1):Promise.resolve(null)
  ])
  return validHex(manager,131072)&&same(ethers.utils.keccak256(manager),MANAGER_CODE_HASH)&&
    validHex(implementation,131072)&&same(ethers.utils.keccak256(implementation),IMPLEMENTATION_CODE_HASH)&&
    same(current,DELEGATION_DESIGNATION)&&(!persisted||same(prior,DELEGATION_DESIGNATION))
}
function mintLogs(receipt,token){
  if(!Array.isArray(receipt?.logs)||receipt.logs.length>MAX_LOGS)return null
  const logs=receipt.logs.filter(log=>same(log?.address,token)&&Array.isArray(log.topics)&&same(log.topics[0],TRANSFER_TOPIC))
  if(!logs.length||logs.length>2048)return null
  for(const log of logs){
    if(log.topics.length!==3||!same(log.topics[1],ZERO_TOPIC)||!/^0x0{24}[a-f0-9]{40}$/i.test(log.topics[2])||
       !/^0x[a-f0-9]{64}$/i.test(log.data)||log.removed===true||
       !same(log.transactionHash,receipt.transactionHash)||!same(log.blockHash,receipt.blockHash)||
       !eqNum(log.blockNumber,receipt.blockNumber)||!/^0x[a-f0-9]+$/i.test(log.logIndex))return null
  }
  const recipient="0x"+logs[0].topics[2].slice(-40).toLowerCase()
  if(!isAddress(recipient)||logs.some(l=>!same(l.topics[2],ethers.utils.hexZeroPad(recipient,32)))||
     new Set(logs.map(l=>BigInt(l.logIndex).toString())).size!==logs.length||
     logs.every(l=>BigInt(l.data)===0n))return null
  return {recipient,logs}
}

// Do not even ask for a costly execution trace without positive existing
// receipt mint evidence for the pinned reward token and one recipient.
export const delegatedMintRecipient=(receipt,token)=>mintLogs(receipt,token)?.recipient||null

const logKey=log=>[log.address,...log.topics,log.data].map(v=>v.toLowerCase()).join(":")
const isRewardTransfer=(log,token)=>same(log?.address,token)&&Array.isArray(log.topics)&&same(log.topics[0],TRANSFER_TOPIC)
const success=node=>node&&typeof node==="object"&&!node.error&&!node.revertReason
const exactCall=(node,from,to)=>success(node)&&node.type==="CALL"&&same(node.from,from)&&same(node.to,to)&&zero(node.value)

export function delegatedClaimCall({tx,receipt,trace,staking,token,claimSelectors}){
  try {
    if(!delegatedEnvelope(tx)||!delegatedReceiptType(tx,receipt)||!exactCall(trace,tx.from,DELEGATION_MANAGER)||!same(trace.input,txInput(tx)))return null
    const evidence=mintLogs(receipt,token)
    if(!evidence)return null
    const {recipient,logs}=evidence
    if(eqNum(tx.type,2)&&!same(tx.from,recipient))return null
    // Walk the complete trace (including reverted siblings, which may contain
    // ambiguous staking attempts). Do not accept unknown/missing structure.
    const frames=[],stack=[{node:trace,parent:null,depth:0,ancestorsOK:true}]
    let traceLogCount=0
    while(stack.length){
      const frame=stack.pop(),{node,depth,ancestorsOK}=frame
      if(!node||typeof node!=="object"||!isAddress(node.from)||typeof node.to!=="string"||
         !ethers.utils.isAddress(node.to)||typeof node.type!=="string"||
         !validHex(node.input,524288)||depth>MAX_DEPTH||frames.length>=MAX_NODES||
         (node.calls!==undefined&&!Array.isArray(node.calls))||(node.logs!==undefined&&!Array.isArray(node.logs)))return null
      frame.ok=ancestorsOK&&success(node)
      frames.push(frame)
      traceLogCount+=(node.logs||[]).length
      if(traceLogCount>MAX_LOGS)return null
      for(const child of (node.calls||[]))stack.push({node:child,parent:frame,depth:depth+1,ancestorsOK:frame.ok})
    }
    const stakingFrames=frames.filter(f=>same(f.node.to,staking))
    if(stakingFrames.length!==1)return null
    const claim=stakingFrames[0],entry=claim.parent
    // Accept the observed manager -> delegated wallet -> staking direct CALL
    // route, not nested/ambiguous arbitrary executor or delegatecall layouts.
    if(claim.depth!==2||!claim.ok||!entry?.ok||entry.parent?.node!==trace||
       !exactCall(entry.node,DELEGATION_MANAGER,recipient)||!selector(entry.node.input,EXECUTOR_SELECTOR)||
       !exactCall(claim.node,recipient,staking)||
       !claimSelectors.some(s=>selector(claim.node.input,s)))return null

    const exactMints=frames.filter(f=>f.parent===claim&&same(f.node.to,token))
    if(exactMints.length!==logs.length)return null
    const proven=[];const matchedLogObjects=new Set()
    for(const frame of exactMints){
      const node=frame.node
      if(!frame.ok||!exactCall(node,staking,token)||!selector(node.input,mintABI.getSighash("mint")))return null
      const args=mintABI.decodeFunctionData("mint",node.input)
      if(!same(mintABI.encodeFunctionData("mint",args),node.input)||!same(args[0],recipient))return null
      const events=(node.logs||[]).filter(l=>isRewardTransfer(l,token))
      if(events.length!==1)return null
      const log=events[0]
      if(log.topics.length!==3||!same(log.topics[1],ZERO_TOPIC)||
         !same(log.topics[2],ethers.utils.hexZeroPad(recipient,32))||
         !/^0x[a-f0-9]{64}$/i.test(log.data)||!args[1].eq(log.data))return null
      proven.push(logKey(log));matchedLogObjects.add(log)
    }
    // No additional token transfers or mint logs elsewhere in the delegated
    // call tree. Trace logs must be exactly the primary canonical receipt's
    // mint log multiset; amounts alone are insufficient.
    for(const frame of frames){
      for(const log of (frame.node.logs||[])){
        if(!log||typeof log!=="object"||!Array.isArray(log.topics)||!validHex(log.data,524288))return null
        if(isRewardTransfer(log,token)&&(!frame.ok||!matchedLogObjects.has(log)))return null
      }
    }
    if(proven.sort().join("|")!==logs.map(logKey).sort().join("|"))return null
    return {from:recipient,input:claim.node.input}
  }catch{return null}
}

// Secondary RPC traces are permitted only when their chain and outer
// transaction/receipt/canonical block identity independently match the
// primary RPC. The inner mint evidence is still matched to PRIMARY logs.
export function delegatedFallbackIdentity({tx,receipt,secondaryChain,secondaryTx,secondaryReceipt,secondaryBlock}){
  return eqNum(secondaryChain,137)&&delegatedEnvelope(tx)&&delegatedEnvelope(secondaryTx)&&
    ["hash","from","to","blockHash"].every(k=>same(tx[k],secondaryTx[k]))&&
    eqNum(tx.blockNumber,secondaryTx.blockNumber)&&eqNum(tx.type,secondaryTx.type)&&eqNum(tx.value,secondaryTx.value)&&
    same(txInput(tx),txInput(secondaryTx))&&
    ["transactionHash","from","to","blockHash"].every(k=>same(receipt[k],secondaryReceipt?.[k]))&&
    eqNum(receipt.blockNumber,secondaryReceipt?.blockNumber)&&eqNum(receipt.status,1)&&eqNum(secondaryReceipt?.status,1)&&
    delegatedReceiptType(tx,receipt)&&delegatedReceiptType(secondaryTx,secondaryReceipt)&&
    same(secondaryBlock?.hash,receipt.blockHash)&&eqNum(secondaryBlock?.number,receipt.blockNumber)
}
