// Current image directory first, followed by the earlier collection mirror if available.
const directories = {
  0: ['bafybeiftyw7x4rjxllxqt3npkkppxh566nlxnwyedwvpvbihazxza3uhgm', 'bafybeicevvfu6rlnbelaraoq2aqatqv3ckvbn7voyct3kpzwvh6vk2uuna'],
  1: ['bafybeib7rqdqgtpwarade6y6s5tkoliwnucdl3tdflpcyca4xkjrdpeate', 'bafybeiff7usz2tof4jja6z4relcrqvnz3kp4sfs44nwkj3qxzfy4ci5cou'],
  3: ['bafybeib2rme47vsbkaroqwuqidhswujjztevjhrc3ac6tg5ywwshhmfiya'],
  5: ['bafybeifwjny44u7xizu7xkuuqfhbchlj427nctrvhrzgmwkvicyg34czym'],
  4: ['bafybeih7qjqxglnrzg6yyhkitpzvulahi3ia7jpzo3ecfoesslgngexpcy'],
  6: ['bafybeihbcsohuhng2wk6l6ur3wcucl4437b5osssgl43ittlwwpje4mire'],
  7: ['bafybeiabezqfvn3tpfilcpcfogpnmee27zchafallgdgx2gvbw3dtzagfy'],
  8: ['bafybeidzousuzyigyif3wj2nsyl3bogcqvtqqfammv4mwyjt45iijarmbi', 'bafybeieqanzbnawjkis6ehnhlwbsrkntgtcfkx257gfbmyt7mjrwiilqz4'],
}

const gateways = ['https://ipfs.filebase.io/ipfs/', 'https://ipfs.io/ipfs/']

// Only allow known collections and numeric token IDs through the image routes.
module.exports = Object.fromEntries(Object.entries(directories).map(([type, folders]) => [
  type, gateways.flatMap(base => folders.map(cid => base + cid))
]))
