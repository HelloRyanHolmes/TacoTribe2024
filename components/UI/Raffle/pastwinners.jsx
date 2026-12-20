import CollectionArt from "../CollectionArt"
import useCollectionName from "../useCollectionName"

export default function PastWinners({ data }) {
    const nftName = useCollectionName(data[0])
    const tokenId = String(data[1])
    const winnerAddress = data[2]

    return(
        <>
            <div className="bg-green-400 p-3 mb-10 text-center grid grid-cols-1 w-72 rounded-2xl text-white border-2 border-black">
            <div className="bg-white w-full row-span-3 aspect-square border-2 border-black rounded-lg overflow-hidden">
                <CollectionArt address={data[0]} tokenId={data[1]} name={(nftName || "Prize") + " #" + data[1]}
                  className="mx-auto h-full bg-white w-full object-contain" />
            </div>
                
                <div className="col-span-1">
                    <h2 className="text-2xl mt-2 text-black">{nftName} #{tokenId}</h2>
                    <a href={`https://polygonscan.com/address/${winnerAddress}`} target="_blank" className="text-sm text-blue-800 underline overflow-ellipsis w-full px-5">{winnerAddress.substring(0,5)+"..."+winnerAddress.substring(winnerAddress.length-5, winnerAddress.length)}</a>
                </div>
            </div>
        </>
    )
}