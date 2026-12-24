const collections = {
  0: ["tacotribenfts", "0x47fae0155f418f7355b1ca8e46589811c272a7a8"],
  1: ["doodledtacos", "0x0c0c19675311323ebb19c44318ce00d53ff65982"],
  3: ["pixeltacotribe", "0x577efe0525c83d2bf2f8e9efb1e41ba3fcb84c86"],
  4: ["pixeldoodledtacos", "0x81c5a21e50f5d1e8ce0008e744285392e07ed982"],
  5: ["babytacos", "0xe0620c9f85a8e13f50cda8d8306209b25d027d51"],
  6: ["guacotribe", "0xadfcde93709670e2fc8501a5631842a43bf7133f"],
  7: ["guacvssourcream", "0x4c4b675bfc5e9c5afd3af683366e627cb527626c"],
  8: ["tacosauce", "0x257963e33fda191c648704f19c9d23aefe706855"]
}
export function stakingCollectionUrl(type) {
  const collection = collections[type]
  return collection ? "https://opensea.io/collection/"+collection[0] : undefined
}
export function stakingItemUrl(type, tokenId) {
  const collection = collections[type]
  const id=String(tokenId)
  return collection && /^(0|[1-9]\d{0,77})$/.test(id)
    ? "https://opensea.io/item/polygon/"+collection[1]+"/"+id : undefined
}
