import {ethers} from "ethers"
import {polygonReads} from "../../../../utils/polygonReads"
export const dynamic="force-dynamic"
export const maxDuration=30

// Only fixed public inventory scopes. Never forward arbitrary wallet or API URLs.
const contracts={
  shop:"0x9c998aE8f5D156B54163990DDcfE97da242A499B",
  taco:"0xB55fe6F51E47a691173879A7d47d4F71Ec80a73B",
  pearls:"0x0059C6C24D363a063002754a4A8f2217D29B453F"
}

export async function GET(request,{params}){
  const {scope}=params
  const headers={"Access-Control-Allow-Origin":"https://oysterbar.tacotribe.shop","Cache-Control":"public, max-age=30, s-maxage=120"}
  const unavailable=()=>new Response(null,{status:204,headers})
  const key=process.env.MORALIS_API_KEY || process.env.NEXT_PUBLIC_API_KEY
  if(!key || !(Object.hasOwn(contracts,scope)||scope==="contributor"))return unavailable()
  try{
    const account=scope==="contributor"?"0x6f51e654c61972e0115a87aa05cd66471b146d8c":
      (await new ethers.Contract(contracts[scope],["function owner() view returns(address)"],polygonReads()).owner()).toLowerCase()
    const items=[]
    const signal=AbortSignal.timeout(12000)
    let cursor
    for(let page=0;page<10;page++){
      const url=new URL("https://deep-index.moralis.io/api/v2.2/"+account+"/nft")
      url.search=new URLSearchParams({chain:"polygon",format:"decimal",limit:"100",exclude_spam:"true",...(cursor?{cursor}:{})})
      const response=await fetch(url,{headers:{"X-API-Key":key},signal,redirect:"error",cache:"no-store"})
      if(!response.ok) return unavailable()
      const data=await response.json()
      for(const n of data.result){
        if(n.contract_type!=="ERC721" || n.possible_spam || n.owner_of?.toLowerCase()!==account)continue
        if(!ethers.utils.isAddress(n.token_address)||!/^\d{1,78}$/.test(n.token_id))continue
        items.push({collection:n.token_address.toLowerCase(),id:String(n.token_id),name:String(n.name||"NFT").slice(0,60)})
      }
      cursor=data.cursor
      if(!cursor)break
    }
    return Response.json({account,items,partial:Boolean(cursor)},{headers})
  }catch{return unavailable()}
}
