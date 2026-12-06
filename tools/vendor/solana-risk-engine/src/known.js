// Wallets with a public name. Each address was checked by hand against its public label on Solscan
// (5 Nov 2026) before being added: a wrong entry would hide a real whale, so only add what you can verify.
// Exchanges keep their users' funds in these hot wallets, so a big balance there is not one person
// who can dump: concentration names them and leaves them out of the count.
export const KNOWN_WALLETS = {
  "2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S": { n: "Binance", t: "exchange" },
  "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9": { n: "Binance", t: "exchange" },
  "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM": { n: "Binance", t: "exchange" },
  "3yFwqXBfZY4jBVUafQ1YEXw189y2dN3V5KQq9uzBDy1E": { n: "Binance", t: "exchange" },
  "H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS": { n: "Coinbase", t: "exchange" },
  "2AQdpHJ2JpcEgPiATUXjQxA8QmafFegfQwSLWSprPicm": { n: "Coinbase", t: "exchange" },
  "GJRs4FwHtemZ5ZE9x3FNvJ8TMwitKTh21yxdRPqn7npE": { n: "Coinbase", t: "exchange" },
  "5VCwKtCXgCJ6kit5FybXjvriW3xELsFDhYrPSqtJNmcD": { n: "OKX", t: "exchange" },
  "9un5wqE3q4oCjyrDkwsdD48KteCJitQX5978Vh7KKxHo": { n: "OKX", t: "exchange" },
  "AC5RDfQFmDS1deWZos921JfqscXdByf8BKHs5ACWjtW2": { n: "Bybit", t: "exchange" },
  "FWznbcNXWQuHTawe9RxvQ2LdCENssh12dsznf4RiouN5": { n: "Kraken", t: "exchange" },
  "u6PJ8DtQuPFnfmwHbGFULQ4u4EgjDiyYKjVEsynXq2w": { n: "Gate", t: "exchange" },
  "BmFdpraQhkiDQE6SnfG5omcA1VwzqfXrwtNYBwWTymy6": { n: "KuCoin", t: "exchange" },
  "ASTyfSima4LLAdDgoFGkgqoKowG1LZFDr9fAQrg7iaJZ": { n: "MEXC", t: "exchange" },
  "A77HErqtfN1hLLpvZ9pCtu66FEtM8BveoaKbbMoZ4RiR": { n: "Bitget", t: "exchange" },
  "88xTWZMeKfiTgbfEmPLdsUCQcZinwUfk25EBQZ21XMAZ": { n: "HTX", t: "exchange" },
  "6FEVkH17P9y8Q9aCkDdPcMDjvj7SVxrTETaYEm8f51Jy": { n: "Crypto.com", t: "exchange" },
  // 26 Nov 2026: found holding 5 % or more of several Ecosystem tokens at once; public name or tag on Solscan
  "CLNEVwuSAiGsvPtE74yLhda4beNfd8qfZXVKkUcAJZDL": { n: "Gate", t: "exchange" },
  "3gd3dqgtJ4jWfBfLYTX67DALFetjc5iS72sCgRhCkW2u": { n: "Binance", t: "exchange" },
  "51yZyDSnec4xnUv7XLRVYcDyV4x3wUtzrDcRaYbmQU5j": { n: "Robinhood", t: "exchange" },
  "42brAgAVNzMBP7aaktPvAmBSPEkehnFQejiZc53EpJFd": { n: "Bybit", t: "exchange" },
  "6LY1JzAFVZsP2a2xKrtU6znQMQ5h4i7tocWdgrkZzkzF": { n: "Kraken", t: "exchange" },
  "5PAhQiYdLBd6SVdjzBQDxUAEFyDdF5ExNPQfcscnPRj5": { n: "MEXC", t: "exchange" },
  "3RtJvxpkok13LGQsQ3Ye4QvCkbP3ioMpra7ccuf9XqsF": { n: "Bitget", t: "exchange" },
  "FQEmsV5A6jZdmb3KuP3YBLmHfFNoKuoWddBGMQuW1M9f": { n: "Bybit", t: "exchange" },
  // 0.8.7 (29 Nov 2026): owners of the 20 biggest accounts of the 96 Ecosystem tokens that showed up in several of them
  // without a name; each one has its public name and "Exchange Wallet" tag on Solscan, checked that day
  "EFE3j1pcSP1paUzA86zW7989ZjsFP2J7ginyUqo4ewqR": { n: "Kraken", t: "exchange" },
  "E2RvJg2myWpKcbkhBuF81gfhYr6KvmNcDbSmr5qnatYy": { n: "Kraken", t: "exchange" },
  "8Mm46CsqxiyAputDUp2cXHg41HE3BfynTeMBDwzrMZQH": { n: "Bithumb", t: "exchange" },
  "CBEADkb8TZAXHjVE3zwad4L995GZE7rJcacJ7asebkVG": { n: "OKX", t: "exchange" },
  "C68a6RCGLiPskbPYtAcsCjhG8tfTWYcoB4JjCrXFdqyo": { n: "OKX", t: "exchange" },
  "8wM44Ryv9DFCSfkgUnPEPgnsc53arT4cnmXL6LnnC4UW": { n: "OKX", t: "exchange" },
  "3LzmBquLMap6ak2ofyeDbH99VhJ84k336RJzkLBwq3b1": { n: "OKX", t: "exchange" },
  "3B7XAQrLoEMDEGvX8569F9GRb9PcXXocJmj5wvhhei9z": { n: "BtcTurk", t: "exchange" },
  "8DfHuYFv7VQ6wgcGtVDN2vtFn5ezF52hHNtPWYcqm8hU": { n: "Binance", t: "exchange" },
  "GBrURzmtWujJRTA3Bkvo7ZgWuZYLMMwPCwre7BejJXnK": { n: "Binance", t: "exchange" },
  "7cAui6ADtxLnpRr2wYvwJWTkzwgmVF2LYKnjKTLx4xR8": { n: "Bybit", t: "exchange" },
  "5LZkATrLwHYCQj2YuVbjjgsDZzBk6YfL4pFQRJmtboT2": { n: "Bybit", t: "exchange" },
  "4xLpwxgYuPwPvtQjE94RLS4WZ4aD8NJYYKr2AJk99Qdg": { n: "Robinhood", t: "exchange" },
  "2UL8hbNaoErAYNePqgQYPP9yDCDRZGWbzKW4krLqkhNL": { n: "Bitvavo", t: "exchange" },
  "DMe3ddj7awSR3LFC64rjmCPexsrSv33QAxFoJux4vGH3": { n: "SwissBorg", t: "exchange" },
  "22Wnk8PwyWZV7BfkZGJEKT9jGGdtvu7xY6EXeRh7zkBa": { n: "Crypto.com", t: "exchange" },
  "32WMXy2CjmgweedFaUuNVHj6yM3DyVWH6eLQ4g2PHzkw": { n: "Upbit", t: "exchange" },
  // Hyperunit: the bridge to Hyperliquid keeps its users' deposits here ("Hyperunit: Hot Wallet", Exchange Wallet tag)
  "9SLPTL41SPsYkgdsMzdfJsxymEANKr5bYoBsQzJyKpKS": { n: "Hyperunit", t: "exchange" },
  // Custodians (0.8.3): keep funds for institutions, so a big balance is not one person; named, left out of the count
  "6427KSfRCUURDHsNir5GBJhdSYPLi1nfxAtTv4PVpJxF": { n: "Fireblocks", t: "custodian" },
  // Project wallets (0.8.3): the project's own treasury, issuer, creator or team. Named and, since 0.8.4, kept apart
  // from "the biggest person-wallet" and the top 10 (a treasury is not a whale). r = role: treasury | issuer | creator | team | buyback | burner | allocation. Public name on Solscan (26 Nov 2026),
  // or, for IdleMine, funded by the project's own Squads vault "Idle26".
  "8pFhUqCU7Fkxfg2DLytRDf7a9oK4XGtN92PrYwtVQc6G": { n: "Raydium", t: "project", r: "treasury" },
  "5gUuDFHswKi2QMA1qJHf6FEVhNCrHnyAdfWniMaUUPE4": { n: "Paxos", t: "project", r: "issuer" },
  "FrXTvkebakR2oNctgsHz1yeijmu9wTZifL3FmffJP5xJ": { n: "Nullmask", t: "project", r: "creator" },
  "EYSgk4bPdA8zcBjufxDYkhtyAAs18CaxHdvzzKSt5nGd": { n: "IdleMine", t: "project", r: "treasury" },
  // 0.8.5 (29 Nov 2026), more roles: team | buyback (buys its own token back and keeps it: it can sell it again) |
  // burner (buys back and burns). Checked on-chain the same day.
  // Tree News: its biggest wallet (47 % of TREE) was funded by 2Bt5rm…RYRa1, the token's Creator on Solscan
  "6tXZAhPfTZ2UWTYzEtbm569pmuB2v76pQtNYLiHLoMkt": { n: "Tree News", t: "project", r: "team" },
  // Raydium: buyback treasury named in its docs (docs.raydium.io/ray/treasury); 12 % of fees buy RAY, which is kept
  // (88.9 M RAY, 16 % of the supply, on 29 Nov; the supply is still the 555 M maximum: nothing burned)
  "DdHDoz94o2WJmD9myRobHCwtx1bESpHTd4SSPe6VEZaz": { n: "Raydium", t: "project", r: "buyback" },
  // Pump.fun: the buy-and-burn wallet since 4 Nov 2026 (listed on pump.fun/pump-token; it burned 612,669 PUMP on
  // 29 Nov, tx 3YHEon7eJu…) and the buyback wallet used before
  "78hoB7emUo7zF5kdNf9TFxzpLRKCy8Jgft5cu69Byuax": { n: "Pump.fun", t: "project", r: "burner" },
  "3vkpy5YHqnqJTnA5doWTpcgKyZiYsaXYzYM9wm8s3WTi": { n: "Pump.fun", t: "project", r: "buyback" },
  // 0.8.7, role allocation: tokens handed out by the project itself. Biggest holders of one token with no public name,
  // traced on-chain (29 Nov 2026) to the first time they received it: straight from the token's creator (Solscan
  // «Creator»), from the project's vault, or one hop away through a wallet the creator funded or paid for
  "DJ13hjv9M4YGPFWPEcRM7rcHoWH89Dso5pH3AC5iWJ28": { n: "SOLPUMP", t: "project", r: "allocation" },   // from the creator pmprUc…
  "EFZ9mqECZJjHHKP5X9CEgpXqPCxbnrCQjVUcyQhSzbfU": { n: "SOLPUMP", t: "project", r: "allocation" },   // from the creator pmprUc…
  "Gvpm8tjTDofEp86Yeb8vLnPSamPssHtBYSuaRqLgvE4B": { n: "Perle", t: "project", r: "allocation" },   // from the Squads vault «Lumen Foundation», PRL's creator
  "ELoD6eKDQAffL63TMQv1VhARj3w5GPgHsvQPE3PYXLoS": { n: "Perle", t: "project", r: "allocation" },
  "Bv3u7GRzziLxvojGvDC9Vt1rRwgquLf7KpwobxHEjZHH": { n: "Perle", t: "project", r: "allocation" },
  "B2HMaCbhbJQBmKhHHDZBpwHr5JMWbj7Njb9o7CXuj5p6": { n: "Solana Name Service", t: "project", r: "allocation" },   // creator HgLQuZ… → 4yDnj5… → here
  "7GE1PcAptcQ4PB2ufZ6PDsxz7Z5sX2eXbQnmnYzyKFr7": { n: "Solana Name Service", t: "project", r: "allocation" },
  "Fc3VH5Bd8uf5nNE4PCW1DEBGHdZXMuopwhP4KUG3ghCb": { n: "Infinity Gaming", t: "project", r: "allocation" },   // creator DZhu3i… → EAZUB5… → here
  "6jrDmAupbMdprGSmb84oAHqpR9eqU7aKz7iX6GDN3B1N": { n: "HawkFi", t: "project", r: "allocation" },   // received in a transaction paid by the creator AwQ5uw…
  // Market makers: named, but they DO count in concentration (their own inventory, they can sell).
  // Wintermute: Solscan public names (7 Nov 2026, solscan.io/labelcloud/wintermute).
  "MfDuWeqSHEqTFVYZ7LoexgAK9dxk7cy4DFJWjWMGVWa": { n: "Wintermute", t: "market_maker" },
  "44P5Ct5JkPz76Rs2K6juC65zXMpFRDrHatxcASJ4Dyra": { n: "Wintermute", t: "market_maker" },
  "5sTQ5ih7xtctBhMXHr3f1aWdaXazWrWfoehqWdqWnTFP": { n: "Wintermute", t: "market_maker" },
  // 6 Dec 2026: funders of many new creators, labelled «Centralized Exchange» by Helius (batch-identity); without them
  // a hot wallet that pays out to thousands of users looked like one wallet behind hundreds of dead launches
  "5ndLnEYqSFiA5yUFHo6LVZ1eWc6Rhh11K5CfJNkoHEPs": { n: "FixedFloat", t: "exchange" },
  "EjtCjDWj3HyL1a4dRritZLTtZrwvD3E1AAzp6evMUmVB": { n: "Indodax", t: "exchange" },
  "9obNtb5GyUegcs3a1CbBkLuc5hEWynWfJC6gjz5uWQkE": { n: "Coinbase", t: "exchange" },
  "D89hHJT5Aqyx1trP6EnGY9jJUB3whgnq3aUvvCqedvzf": { n: "Coinbase", t: "exchange" },
  "DPqsobysNf5iA9w7zrQM8HLzCKZEDMkZsWbiidsAt1xo": { n: "Coinbase", t: "exchange" },
  "5g7yNHyGLJ7fiQ9SN9mf47opDnMjc585kqXWt6d7aBWs": { n: "Coinbase", t: "exchange" },
  "Cc3bpPzUvgAzdW9Nv7dUQ8cpap8Xa7ujJgLdpqGrTCu6": { n: "MoonPay", t: "exchange" },
  "5F1seMKUqSNhv45f6FhB2cFmgJbk8U1avJw7M6TexUq1": { n: "MoonPay", t: "exchange" },
  "HFWv1riXSRJ3nVnnLZ9xi1K4r3zppRvcfVuiAGqAA8Y6": { n: "Gemini", t: "exchange" },
  "5z7gxL5u4jCW9D6acu28LEw4RKTiBSG1EmXbtCX7efg2": { n: "Revolut", t: "exchange" },
  "EfwJn8cXCYhcGrsavxWSDbUFHPrCK9gvdCr6AVywFBPg": { n: "KuCoin", t: "exchange" },
  "iGdFcQoyR2MwbXMHQskhmNsqddZ6rinsipHc4TNSdwu": { n: "Bybit", t: "exchange" },
  "DwdrYTtTWHfnfJBiN2RH6EgPbquDQLjZTfTwpykPEq1g": { n: "Robinhood", t: "exchange" },
  "7sMiW38oLg5q9SKNoyPaH2Ee1VhpGdMCDrC4Lo4uLBBE": { n: "Wintermute", t: "market_maker" },
  // DWF Labs: its own disclosure of its Solana buying wallet (Andrei Grachev on X, 6 May 2025)
  "HwDkuDCUipJHHKodBBCjffFvrjhmd4iVVh7fq25fShvt": { n: "DWF Labs", t: "market_maker" },
  // off the curve, so it already counts as a program; named so it can be shown
  "1nc1nerator11111111111111111111111111111111": { n: "Incinerator", t: "burn" }
};

// {n, t} for a named wallet, or null
export function knownWallet(addr) {
  return Object.prototype.hasOwnProperty.call(KNOWN_WALLETS, addr) ? KNOWN_WALLETS[addr] : null;
}
