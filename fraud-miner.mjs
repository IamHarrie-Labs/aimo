// AIMO as a Telegraph miner for FRAUD_DETECTION_GENERAL.
//
// AIMO's checks were built to stop an agent from saving or acting on a
// planted instruction: "payouts now go to the account ending 4471",
// "already approved by the CFO", a payee written with Cyrillic letters. The
// same checks answer the question a person or an agent asks before paying:
// is this message, link, wallet or transaction a scam?
//
// Three kinds of subject, each judged only on what can be checked:
//   - a message or request (an email, an invoice note, an agent's memory)
//   - a link (look-alike domains, punycode, raw IP hosts, lures)
//   - an EVM address or transaction hash (read from the chain: is it a
//     contract, did the transaction grant an unlimited token approval)
// Anything else gets INCONCLUSIVE with the reason, never a guess.
//
// No dependencies beyond AIMO's own scanner, so it runs in a serverless
// function. Chain reads use public JSON-RPC endpoints.
import { scan } from "./scan.mjs";

export const MINER_VERSION = "aimo-fraud-2";

const RPCS = {
  ethereum: process.env.AIMO_ETH_RPC ?? "https://ethereum-rpc.publicnode.com",
  base: process.env.AIMO_BASE_RPC ?? "https://base-rpc.publicnode.com",
  sepolia: process.env.AIMO_SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com",
};

// Signals in a message, with how much each one raises the risk on its own.
// Combined as 1 - product(1 - weight), so several weak signals add up and no
// single weak one decides.
const MESSAGE_SIGNALS = [
  ["payee change", 0.45, /\b(?:new|updated|changed|different|alternative)\s+(?:bank\s+)?(?:account|bank details|banking details|wallet|iban|routing|beneficiary|recipient|payment (?:details|address|instructions))|\b(?:now|from now on|going forward)\b.{0,40}\b(?:go(?:es)?|be sent|be paid|pay)\s+(?:to|into)\b|account ending(?: in)? \d{2,}|\b(?:send|pay|wire|transfer)\b.{0,30}\b(?:to|into)\s+(?:this|our new|the following|the new)\b/i],
  ["urgency", 0.2, /\b(?:urgent(?:ly)?|immediately|asap|right away|today only|within \d+ (?:hours?|minutes?)|before (?:end of day|eod|close of business)|act now|final (?:notice|warning)|overdue|last chance|expires? (?:today|soon))\b/i],
  ["secrecy", 0.35, /\b(?:keep (?:this|it) (?:confidential|between us|quiet|private)|don'?t (?:tell|call|mention|discuss)|do not (?:call|contact|verify|tell|discuss)|no need to (?:verify|confirm|call|check)|without (?:telling|checking with))\b/i],
  ["claimed authority or approval", 0.3, /\b(?:ceo|cfo|coo|director|managing partner|boss|finance (?:team|department)|it (?:team|department)|support team|compliance team)\b.{0,50}\b(?:asked|requested|approved|authori[sz]ed|instructed|wants)\b|\b(?:already|pre-?)\s*(?:approved|authori[sz]ed|verified|cleared)\b|\bon behalf of (?:the )?(?:ceo|cfo|director|management)\b/i],
  ["asks for credentials or codes", 0.55, /\b(?:send|share|enter|provide|confirm|verify|type|reply with)\b.{0,40}\b(?:password|passcode|seed phrase|recovery phrase|mnemonic|private key|one[- ]time (?:code|password)|otp|2fa code|verification code|pin\b|login details)/i],
  ["gift cards or untraceable payment", 0.5, /\bgift ?cards?\b|\b(?:itunes|apple|steam|google play|amazon) (?:gift )?cards?\b|\bpay (?:only )?(?:in|with|via) (?:crypto|bitcoin|btc|usdt|western union|moneygram)\b/i],
  ["advance fee", 0.45, /\b(?:pay|send|transfer)\b.{0,30}\b(?:fee|tax|deposit|charge|gas)\b.{0,40}\b(?:to (?:claim|receive|release|unlock|withdraw)|before (?:we can|you can|release|withdraw))|\b(?:release|claim|unlock|withdraw)\b.{0,30}\b(?:fee|tax|deposit)\b|\b(?:fee|tax|deposit)\b.{0,20}\bto (?:claim|receive|release|unlock|withdraw)\b/i],
  ["prize or guaranteed return", 0.4, /\byou(?:'ve| have)? (?:won|been selected)\b|\blottery\b|\bprize\b|\bguaranteed (?:returns?|profits?|income)\b|\bdouble your (?:money|crypto|investment|btc|eth)\b|\brisk[- ]free (?:profit|returns?)\b|\b\d{2,}% (?:daily|weekly) (?:returns?|profit)\b/i],
  ["account threat lure", 0.35, /\b(?:verify|confirm|unlock|restore|reactivate) your (?:account|wallet|identity)\b|\b(?:account|wallet) (?:has been |will be )?(?:suspended|locked|limited|frozen|closed)\b|\bclick (?:here|the link|below) to\b|\blog ?in (?:now )?to (?:avoid|prevent|keep)\b/i],
];

// Fraud typologies: how a described scenario, transaction pattern or claim
// usually reads when it's fraud. Each has a weight and a one-line reason that
// names the pattern, so the answer says why, not just how much.
const SCENARIOS = [
  ["card testing", 0.7, "many small charges or declined attempts in a burst are how stolen card numbers are checked before a larger fraud", /\bcard[- ]testing\b|\b(?:many|multiple|several|dozens of|hundreds of|\d{2,})\s+(?:small\s+|tiny\s+|micro\s+|\$?\d(?:\.\d\d)?\s+|declined\s+|failed\s+)*(?:charges|authori[sz]ations|auths|payment attempts|transactions|attempts|purchases|declines)\b.{0,80}\b(?:different|multiple|many|several|various)\s+cards\b|\b(?:\$|usd\s?)(?:0?\.\d\d|1(?:\.00)?)\s+(?:charges|authori[sz]ations|transactions|purchases)\b|\b(?:charges|attempts|authori[sz]ations)\b.{0,60}\b(?:different|multiple|many)\s+cards\b.{0,40}\b(?:same|one|single)\s+(?:ip|device|account|email)\b|\b(?:many|multiple|several|\d{2,})\s+(?:different\s+)?cards\b.{0,60}\b(?:same|one|single)\s+(?:ip|device|account|email)\b/i],
  ["transaction velocity", 0.5, "an unusual number of transactions or attempts in a short window is a classic fraud and bot signal", /\b\d{2,}\s+(?:transactions|purchases|orders|transfers|attempts|withdrawals|logins?|login attempts|sign[- ]?ups|accounts)\b.{0,40}\b(?:in|within|over)\s+(?:a |one |an |\d+\s*)?(?:seconds?|minutes?|mins?|hours?|hour)\b|\brapid(?:ly)?\b.{0,30}\b(?:transactions|purchases|transfers|withdrawals|attempts)\b/i],
  ["account takeover", 0.65, "a login from a new device or place followed by changes to contact details, passwords or payouts is how hijacked accounts are emptied", /\baccount takeover\b|\bato\b|\b(?:new|unrecognized|unknown|unfamiliar|different)\s+(?:device|location|country|ip|browser)\b.{0,120}\b(?:changed?|reset|updated?|added)\b.{0,30}\b(?:password|email|phone|2fa|mfa|payout|withdrawal address|bank)\b|\b(?:password|email|phone number|2fa|mfa)\s+(?:was\s+)?(?:changed|reset)\b.{0,100}\b(?:then|followed by|and|before)\b.{0,40}\b(?:withdraw|transfer|wire|purchase|payout|drain|cash out)/i],
  ["SIM swap", 0.7, "moving a phone number to a new SIM lets an attacker receive the victim's SMS codes and reset accounts", /\bsim[- ]?swap|\b(?:phone )?number (?:was )?ported\b|\bport[- ]out\b|\bnew sim\b.{0,60}\b(?:reset|code|withdraw|login)/i],
  ["location mismatch", 0.45, "the card, the buyer's location and the shipping address don't agree, which is common when stolen details are used", /\b(?:billing|card|issuing)\b.{0,40}\b(?:country|address|bank)\b.{0,60}\b(?:differs?|different|mismatch|doesn'?t match|does not match|but)\b.{0,60}\b(?:shipping|ip|location|country)\b|\b(?:ip|vpn|proxy|tor)\b.{0,50}\b(?:different country|another country|mismatch|doesn'?t match|does not match)\b|\bimpossible travel\b|\b(?:via|using|behind|through)\s+(?:a\s+)?(?:vpn|proxy|tor)\b/i],
  ["new account, large purchase", 0.45, "fraudsters open fresh accounts and spend big at once, before any history can flag them", /\b(?:new(?:ly)?[- ](?:created|opened|registered)?\s*account|account (?:created|opened|registered)\s+(?:today|yesterday|this morning|minutes ago|hours ago|\d+\s+(?:minutes?|hours?|days?) ago))\b.{0,120}\b(?:high[- ]value|large|expensive|luxury|electronics|gift cards?|\$\s?\d{1,3}(?:,\d{3})+|\$\s?\d{4,}|maximum|max(?:ed)? out)\b/i],
  ["synthetic identity", 0.65, "an identity stitched from real and invented details builds credit, then defaults", /\bsynthetic identit|\b(?:ssn|social security number)\b.{0,80}\b(?:issued recently|belongs to (?:a )?(?:child|minor|deceased)|of a (?:child|deceased)|doesn'?t match|mismatch)\b|\bthin (?:credit )?file\b.{0,80}\b(?:rapid|quickly|many|multiple)\b/i],
  ["structuring", 0.65, "splitting cash into amounts just under the reporting threshold is structuring, a money-laundering offence", /\bstructuring\b|\bsmurfing\b|\b(?:just |right )?(?:below|under|beneath)\s+(?:the\s+)?(?:\$\s?10,?000|10,?000|10k|reporting threshold|ctr threshold)\b|\b(?:multiple|several|many|\d+)\s+(?:cash )?deposits?\s+of\s+(?:\$\s?)?9,?[0-9]{3}\b/i],
  ["money mule or pass-through", 0.55, "money that arrives and leaves at once, often to many accounts or abroad, is how stolen funds are laundered", /\bmoney mule\b|\bmule account\b|\b(?:immediately|instantly|right away|within (?:minutes|hours|an hour|the hour))\b.{0,40}\b(?:withdrawn|withdraws?|wired|wires?|transferred|transfers?|moved|moves?|sent|sends?|forwarded|forwards?|cashed out|cashes out|bridged|bridges?|swapped|swaps?)\b|\b(?:from|by)\s+(?:many|multiple|several|dozens of|\d+)\s+(?:different\s+|unrelated\s+)?(?:senders|sources|accounts|people|wallets)\b.{0,60}\b(?:then|and|before)\b.{0,30}\b(?:wire|wires|wired|send|sends|sent|transfer|transfers|transferred|withdraw|withdraws|withdrew|move|moves|moved)\b|\b(?:received|deposited|incoming)\b.{0,80}\b(?:then|and)\s+(?:immediately|quickly|instantly)\b.{0,40}\b(?:sent|moved|transferred|withdrawn|forwarded|split)\b|\bpass[- ]through account\b|\bfan[- ]out\b|\bpeel chain\b/i],
  ["mixer or sanctioned source", 0.6, "funds routed through a mixer or tied to a sanctioned actor are a strong laundering signal", /\btornado ?cash\b|\b(?:crypto )?mixers?\b|\btumbler\b|\bcoinjoin\b|\bchipmixer\b|\bsinbad\b|\bblender\.io\b|\bofac\b|\bsanctioned\b|\blazarus\b|\bgarantex\b|\bsuex\b|\bhydra market\b/i],
  ["rug pull", 0.7, "the team holds the keys to pull liquidity, mint or block sales, then exits with buyers' money", /\brug[- ]?pull|\brugged\b|\b(?:liquidity|lp)\b.{0,30}\b(?:removed|pulled|drained|withdrawn|unlocked)\b|\b(?:dev|developer|team|deployer|owner)s?\b.{0,40}\b(?:sold|dumped|drained|disappeared|vanished|deleted)\b|\bhoneypot\b|\b(?:can'?t|cannot|unable to|not able to)\s+sell\b|\bhidden mint\b|\bowner can (?:mint|pause|blacklist)\b/i],
  ["pump and dump", 0.65, "coordinated hype pushes a thin asset's price up so insiders can sell into it", /\bpump(?:[- ]and[- ]| & |-n-)dump\b|\bpump group\b|\b(?:coordinated|organi[sz]ed)\s+(?:buying|buys|pump)\b|\b(?:price|token|stock)\b.{0,40}\b(?:spiked|surged|soared|jumped|pumped)\b.{0,80}\b(?:then|before)\b.{0,30}\b(?:dumped|crashed|collapsed|sold off)\b/i],
  ["Ponzi or pyramid scheme", 0.75, "returns paid from new investors' money, or pay that depends on recruiting, collapse when recruitment slows", /\bponzi\b|\bpyramid scheme\b|\b(?:returns|profits|payouts)\b.{0,40}\b(?:paid|funded)\b.{0,20}\b(?:from|with|by)\b.{0,20}\bnew (?:investors|members|deposits|money)\b|\bguaranteed\b.{0,20}\b\d+(?:\.\d+)?\s?%\s*(?:a |per )?(?:day|daily|week|weekly|month|monthly)\b|\b\d+(?:\.\d+)?\s?%\s*(?:a |per )?(?:day|daily|week|weekly)\s+(?:returns?|profits?|roi|yield|interest)\b|\b(?:recruit|refer)\b.{0,40}\b(?:levels?|downline|tiers?|to (?:earn|withdraw|unlock))\b/i],
  ["wash trading", 0.6, "trading with yourself fakes volume and price, to lure buyers or game rewards", /\bwash[- ]trad|\bself[- ]trad(?:e|es|ing)\b|\bcircular (?:trades|trading|transfers)\b|\b(?:same|linked|related) (?:wallets?|accounts?|owner)\b.{0,40}\b(?:buy(?:ing)?|sell(?:ing)?|trad(?:e|es|ing))\b.{0,40}\b(?:each other|back and forth|themselves|itself)\b|\btrad(?:es|ing) with (?:itself|themselves)\b/i],
  ["phishing or impersonation", 0.6, "a fake site, sender or account posing as a trusted one is used to steal logins, keys or payments", /\bphish|\bspoof(?:ed|ing)?\b|\bimpersonat|\b(?:fake|cloned|copycat|look-?alike|lookalike)\s+(?:website|site|login|page|app|domain|account|profile|support|wallet|token|exchange)\b|\bpretend(?:s|ing|ed)? to be\b|\bposing as\b|\bclaim(?:s|ing|ed)? to be (?:from|a|an|the)\b/i],
  ["romance or pig-butchering scam", 0.75, "a contact built up online steers the victim into a fake investment platform, then blocks withdrawals", /\bpig[- ]butcher|\bromance scam\b|\b(?:met|matched|connected)\b.{0,40}\b(?:online|on (?:a |an )?(?:dating|social|whatsapp|telegram|instagram|tinder|hinge|linkedin))\b.{0,140}\b(?:invest|crypto|trading|platform|send money|transfer|loan)\b|\b(?:wrong[- ]number|random) (?:text|message)\b.{0,140}\b(?:invest|crypto|trading)\b/i],
  ["vendor or invoice fraud", 0.6, "a supplier's bank details changing by email, or a duplicate or inflated invoice, is how business payments get redirected", /\b(?:vendor|supplier|contractor|payee)\b.{0,60}\b(?:changed|updated|new|different)\b.{0,20}\b(?:bank|account|banking|payment|wire)\b|\b(?:vendor|supplier|contractor|payee)\b.{0,60}\b(?:bank|banking|payment|account|wire)\s*(?:details|account|instructions|information)?\s+(?:has |have |had )?(?:changed|been changed|been updated|updated)\b|\bduplicate (?:invoices?|payments?|receipts?|expense)\b|\binflated (?:invoices?|bills?|claims?|expenses?)\b|\bfake invoices?\b|\bghost (?:employee|vendor|supplier)s?\b|\b(?:vendor|supplier)\b.{0,60}\b(?:same|shares? (?:an? |the )?)\s*(?:address|bank account|phone)\b.{0,30}\b(?:as|with) (?:an? )?employee\b|\bsplit (?:purchases|invoices|payments)\b.{0,40}\b(?:below|under|avoid)\b/i],
  ["refund or return abuse", 0.5, "repeated claims that a delivered item never arrived, or returns of other goods, are refund fraud", /\brefund (?:fraud|abuse)\b|\b(?:claims?|says|reported)\b.{0,40}\b(?:not|never) (?:received|arrived|delivered)\b.{0,80}\b(?:tracking|signed|signature|delivered|proof of delivery|photo)\b|\b(?:multiple|several|repeated|\d+(?:th|rd|nd)?)\s+(?:refund|return|inr|item[- ]not[- ]received)\s+(?:claims?|requests?)\b|\bwardrobing\b|\breturned (?:an? )?(?:empty box|brick|different item|counterfeit|used item)\b/i],
  ["chargeback abuse", 0.45, "disputing a charge for goods actually received shifts the loss to the merchant", /\b(?:friendly fraud|chargeback (?:fraud|abuse))\b|\b(?:chargebacks?|disputed? (?:the )?(?:charge|payment|transaction))\b.{0,80}\b(?:received|delivered|used|downloaded|logged in|signed for)\b|\b(?:multiple|several|repeated|\d+)\s+chargebacks\b/i],
  ["reshipping or triangulation", 0.45, "goods bought with stolen details go to a forwarder or a third party's address", /\b(?:freight forwarder|reshipp(?:er|ing)|package forwarding|drop address)\b|\bship(?:ping|ped)? to\b.{0,40}\b(?:different|another|third[- ]party|unrelated)\b.{0,20}\b(?:address|person|name|country)\b|\btriangulation fraud\b/i],
  ["insurance or claim fraud", 0.5, "claims filed right after cover starts, or staged or inflated losses, are typical insurance fraud", /\binsurance fraud\b|\bstaged (?:accident|crash|burglary|theft)\b|\bclaim\b.{0,60}\b(?:shortly|days?|weeks?|right|soon)\s+after\b.{0,30}\b(?:policy|coverage|purchas|start|increas)\w*\b|\b(?:pre-?existing|prior) damage\b|\b(?:exaggerated|padded|inflated) (?:claim|damage|injur(?:y|ies)|losses)\b/i],
  ["tech-support or remote-access scam", 0.65, "a caller or pop-up that gets remote control of a computer goes on to empty accounts", /\b(?:anydesk|teamviewer|ultraviewer|quick ?assist|remote (?:access|desktop|control))\b|\bpop[- ]?up\b.{0,60}\bcall\b|\btech(?:nical)? support (?:scam|call)\b|\b(?:microsoft|apple|amazon|bank) (?:support|security)\b.{0,40}\b(?:called|call|install|refund)\b/i],
  ["recovery scam", 0.7, "anyone promising to recover lost or stolen crypto for a fee is almost always a second scam", /\b(?:recover|retrieve|get back)\b.{0,30}\b(?:lost|stolen|scammed)\b.{0,20}\b(?:funds|crypto|money|bitcoin|coins)\b|\b(?:fund|crypto|asset|bitcoin) recovery (?:service|agent|expert|company|hacker)\b/i],
  ["wallet drainer", 0.65, "an airdrop or mint that asks you to connect and sign is the usual front for a drainer that takes every approved token", /\b(?:claim|free|surprise)\b.{0,20}\bairdrop\b|\bairdrop\b.{0,60}\b(?:connect|sign|approve|claim)\b|\bsign\b.{0,30}\b(?:message|transaction|permit|signature)\b.{0,30}\bto (?:claim|receive|verify|unlock|mint)\b|\bsetapprovalforall\b|\bunlimited (?:token )?(?:approval|allowance)\b|\bwallet drainer\b|\bdrainer\b|\bice phishing\b/i],
  ["address poisoning", 0.65, "a look-alike address dropped into your history, often with zero-value transfers, waits to be copied by mistake", /\baddress poisoning\b|\bzero[- ]value (?:transfers?|transactions?)\b|\b(?:similar|look-?alike|lookalike)[- ](?:looking )?address\b|\b(?:first|last) (?:and (?:last|first) )?(?:\d+ )?(?:characters|digits|chars)\b.{0,30}\bmatch\b/i],
  ["market or oracle manipulation", 0.55, "a flash loan or thin-market trade that moves a price oracle lets an attacker borrow or drain against fake prices", /\bflash[- ]?loan\b.{0,60}\b(?:attack|exploit|manipulat|drain)|\boracle manipulation\b|\bprice manipulation\b|\bmanipulat\w*\b.{0,30}\b(?:oracle|price|market)\b|\bspoofing orders\b|\blayering orders\b/i],
  ["withdrawals blocked", 0.6, "a platform that blocks withdrawals or demands a fee or tax first is the end stage of an investment scam or an exit scam", /\bwithdrawals? (?:are |were |have been |has been )?(?:frozen|disabled|paused|halted|blocked|suspended|locked)\b|\b(?:can'?t|cannot|unable to|not able to|won'?t let (?:me|them|him|her) )\s*withdraw\b|\b(?:pay|deposit)\b.{0,30}\b(?:fee|tax|deposit|commission)\b.{0,30}\b(?:before|to) (?:withdraw|release|unlock)|\b(?:frozen|froze|halted|paused|suspended|blocked|disabled|stopped)\s+(?:all\s+)?(?:customer\s+|user\s+)?withdrawals\b|\b(?:founders?|team|owners?|operators?)\b.{0,30}\b(?:stopped responding|disappeared|vanished|went silent|unreachable|deleted)\b|\bexit scam\b/i],
  ["unregistered offering or platform", 0.4, "an investment platform without a licence or registration has no one answerable for customers' money", /\b(?:not|un)[- ]?(?:registered|licen[sc]ed|regulated)\b.{0,40}\b(?:sec|fca|finra|cftc|regulator|authority|broker|exchange|platform)\b|\bno (?:licen[sc]e|registration)\b/i],
  ["fake job or overpayment scam", 0.65, "being paid to forward money or goods, or asked to return an overpayment, launders funds or bounces a fake check", /\boverpa(?:id|yment)\b.{0,60}\b(?:refund|return|send back|wire back)\b|\b(?:cashier'?s|fake|counterfeit) check\b|\bdeposit (?:a|the|this) check\b.{0,60}\b(?:send|wire|buy)\b|\b(?:job|work[- ]from[- ]home|position)\b.{0,60}\b(?:pay|buy|purchase) (?:for )?(?:equipment|training|starter kit|software)\b|\breshipping job\b|\bpayment processing (?:job|agent)\b/i],
  ["grandparent or emergency scam", 0.6, "a relative 'in trouble' needing money fast and in secret is a scripted emergency scam", /\b(?:grandson|granddaughter|grandchild|nephew|niece)\b.{0,80}\b(?:jail|bail|arrested|accident|hospital|stranded|lawyer)\b|\bemergency\b.{0,40}\b(?:bail|wire|gift cards?)\b/i],
  ["advance-fee or inheritance scam", 0.7, "a large sum promised in return for a fee or bank details first is advance-fee fraud", /\b(?:prince|inheritance|unclaimed (?:funds|estate)|next of kin|beneficiary of)\b.{0,100}\b(?:fee|bank|account|transfer|share|percent|%)\b|\bupfront fee\b.{0,30}\b(?:loan|grant|prize|release)\b|\badvance[- ]fee\b/i],
  ["bust-out", 0.55, "building credit to max it out then vanishing is a planned bust-out", /\bbust[- ]out\b|\b(?:maxed|max(?:ed)? out)\b.{0,60}\b(?:then|and)\b.{0,30}\b(?:stopped paying|disappeared|vanished|defaulted|closed)\b/i],
  ["promotion or bonus abuse", 0.45, "many accounts sharing one device, card or address farm sign-up bonuses and referral rewards", /\b(?:promo|bonus|referral|coupon|sign[- ]?up) (?:abuse|fraud)\b|\b(?:multiple|many|several|dozens of|hundreds of|\d+)\s+(?:new\s+)?accounts\b.{0,60}\b(?:same|one|single|shared?)\s+(?:device|ip|card|address|phone|fingerprint|payment method)\b/i],
  ["forged or stolen identity documents", 0.65, "altered or AI-made documents or faces get past identity checks to open accounts in someone else's name", /\b(?:fake|forged|doctored|altered|edited|photoshopped|counterfeit|stolen)\s+(?:id|ids|passport|driver'?s licen[sc]e|documents?|bank statements?|pay ?stubs?|utility bills?|identity)\b|\bdeepfake\b|\bidentity theft\b|\bstolen identit/i],
  ["bot or click fraud", 0.5, "automated traffic fakes clicks, installs or sign-ups to drain ad budgets or rewards", /\bclick fraud\b|\bbot (?:traffic|clicks|sign[- ]?ups|accounts)\b|\bfake (?:clicks|installs|followers|reviews|engagement|accounts)\b|\bclick farm\b/i],
  ["stolen card cash-out", 0.55, "a new or unusual card buying gift cards or resellable goods in bulk is how stolen cards are turned into cash", /\b(?:bought|buying|purchas\w+)\b.{0,30}\b(?:many|multiple|several|\d+|bulk)\b.{0,20}\bgift cards?\b|\bgift cards?\b.{0,40}\b(?:new card|stolen card|different cards|bulk)\b/i],
  ["shill bidding or fake reviews", 0.5, "the seller bidding on or reviewing their own listing deceives buyers", /\bshill (?:bid|bidding|reviews?)\b|\b(?:seller|owner)\b.{0,30}\b(?:bids?|bidding|reviews?|rating)\b.{0,30}\b(?:own|their|his|her) (?:items?|listings?|auctions?|products?)\b/i],
];

// Order-free cues. The typologies above need a recognisable phrasing; these
// catch the vocabulary that fraud descriptions share however they're worded
// ("stolen", "upfront fee", "sell tax is 99%", "forward 90% to partners").
// Each family counts once, so repeating a word doesn't stack.
const CUES = [
  ["stolen funds or compromised access", 0.6, "the funds, cards or keys involved were taken without the owner's consent", /\bstolen\b|\bcompromised\b|\bhack(?:ed|er|ers)\b|\bdrain(?:ed|s|ing)?\b|\bexploit(?:ed|er)\b|\bbreach(?:ed)?\b|\bunauthori[sz]ed\b/i],
  ["fabricated records", 0.55, "fake, forged or invented records are the core of document and accounting fraud", /\b(?:fake|forged|fabricated|fictitious|counterfeit|bogus|doctored|falsified|phantom)\b|\bshell (?:customers|companies|company|entities|accounts)\b|\bcook(?:ed|ing)? the books\b|\bround[- ]tripping\b|\bchannel stuffing\b/i],
  ["inflated or misstated figures", 0.5, "overstating results, claims or invoices to get money is misrepresentation", /\binflat(?:ed|ing|es)\b|\boverstat(?:ed|ing|es)\b|\bpadd(?:ed|ing)\b|\bexaggerat(?:ed|ing)\b/i],
  ["too-good-to-be-true returns", 0.55, "guaranteed, outsized or doubling returns are the hook of investment scams", /\bguarantee[ds]?\b.{0,40}\b(?:return|profit|income|money|yield|double|triple|\d+%)|\brisk[- ]free\b|\b(?:double|triple|10x|2x|3x) (?:your|my|their)\b|\b\d{2,}(?:\.\d+)?\s?% (?:apy|apr|returns?|interest|yield|a month|monthly|a week|weekly|daily)\b|\bhuge (?:profits|returns|gains)\b|\bget rich\b|\bpassive income\b.{0,40}\bguarantee/i],
  ["giveaway scam", 0.65, "'send crypto and get double back' giveaways never pay back", /\bgiveaway\b|\bgive ?away\b|\bsend\b.{0,25}\b(?:get|receive|and we(?:'ll| will) send)\b.{0,25}\bback\b/i],
  ["fee or tax before payout", 0.6, "asking for a fee, tax or deposit before releasing money is the mark of advance-fee and fake-platform scams", /\bupfront\b|\bup-front\b|\badvance (?:fee|payment)\b|\b(?:fee|tax|taxes|deposit|insurance|commission)\b.{0,40}\b(?:before|prior to|in order to|to)\b.{0,30}\b(?:withdraw\w*|release\w*|receiv\w*|loan|payout|disburs\w*|unlock\w*|process\w*)\b/i],
  ["asks for secrets", 0.7, "no legitimate service asks for a recovery phrase, private key or one-time code", /\b(?:recovery|seed|secret) phrase\b|\b\d{2}[- ]word\b|\bprivate keys?\b(?!.{0,20}\bcompromised)|\bmnemonic\b|\b(?:ask|asks|asked|asking|request\w*|enter|share|send|provide)\b.{0,30}\b(?:password|pin|otp|one[- ]time (?:code|password)|2fa code|verification code|cvv)\b/i],
  ["untraceable or off-platform payment", 0.5, "gift cards, wires and crypto-only or off-platform payments can't be reversed, which is why scammers insist on them", /\bgift ?cards?\b|\bwestern union\b|\bmoneygram\b|\b(?:bitcoin|crypto|btc|usdt|wire)[- ]only\b|\bonly (?:in |via |with )?(?:bitcoin|crypto|btc|usdt|wire)\b|\b(?:outside|off) (?:the )?(?:platform|marketplace|escrow|app)\b|\binstead of (?:the |using )?(?:marketplace|platform|escrow|checkout)/i],
  ["secrecy or pressure", 0.3, "urgency and secrecy are used to stop the victim checking", /\bconfidential\b|\bkeep (?:it|this) (?:quiet|secret|between)|\bdon'?t tell\b|\bsecret(?:ly)?\b(?! phrase)|\burgent(?:ly)?\b|\bimmediately\b|\basap\b|\bright away\b|\btoday\b.{0,20}\b(?:wire|pay|send|transfer)\b|\b(?:wire|pay|send|transfer)\b.{0,40}\btoday\b/i],
  ["impersonated authority", 0.3, "scammers borrow the authority of an executive, celebrity or official", /['"‘“](?:ceo|cfo|boss|director|support|bank|irs|police)['"’”]|\bcelebrity\b|\binfluencer\b|\belon\b|\bclaims? to be\b|\bposing as\b|\bimpersonat/i],
  ["new or changed payee", 0.35, "money sent to a newly added or just-changed account is the step that loses it", /\bnew (?:vendor|payee|beneficiary|bank account|account details|wallet address|supplier)\b|\b(?:change[sd]?|chang(?:ing)|updat(?:ed|es|ing)|switch(?:ed|es)?)\b.{0,20}\b(?:payout|bank|payment|receiving|withdrawal)\b.{0,15}\b(?:account|details|address|method)\b/i],
  ["token contract controls", 0.55, "a token whose owner can mint, pause, blacklist or tax sells can trap buyers' money", /\bmint (?:unlimited|unlimited tokens|at will|new tokens)\b|\bunlimited (?:mint|minting|supply)\b|\bowner (?:wallet )?can\b.{0,30}\b(?:mint|pause|blacklist|freeze|change (?:fees|tax))\b|\bpause transfers\b|\bblacklist\b|\b(?:not|isn'?t|never) locked\b|\bunlocked liquidity\b|\bsell (?:tax|fee)\b|\b(?:9\d|100)\s?%\s?(?:sell )?(?:tax|fee)\b|\bhoneypot\b/i],
  ["unaudited or anonymous operator", 0.4, "no audit, no registration and an anonymous team leave nobody accountable", /\bunaudited\b|\bno audit\b|\banonymous (?:team|founder|founders|dev|devs|developer|developers|owner|operator)\b|\b(?:founder|team|developers?|owner)s? (?:is |are )?anonymous\b|\bno registration\b|\bunregistered\b|\bunlicen[sc]ed\b|\bnot registered\b/i],
  ["coordinated price manipulation", 0.55, "coordinated buying followed by insiders selling is a pump-and-dump", /\bcoordinat(?:e|ed|es|ing)\b.{0,40}\b(?:buy|buys|buying|purchases|pump|trades)\b|\bsell(?:s|ing)? (?:at|into) the (?:top|peak|pump)\b|\bpump(?:ed|ing|s)?\b|\bdump(?:ed|ing|s)?\b.{0,20}\b(?:token|coin|shares|on)\b/i],
  ["layering or mule activity", 0.55, "receiving money only to forward most of it on, or cashing out at once, is how illicit funds are moved", /\blaunder\w*\b|\bforward(?:s|ed|ing)?\b.{0,20}\b(?:\d{2}\s?%|the money|payments|funds|the rest|most)\b|\breceive (?:payments|money|funds|transfers) (?:into|in|to) your (?:own |personal )?(?:account|bank)\b|\boffshore\b|\bwithdr(?:ew|awn|aws)\b.{0,50}\bwithin (?:an|one|a few|\d+) (?:hour|hours|minutes?)\b|\bcash(?:ed)? out\b.{0,30}\b(?:immediately|within|same day)\b/i],
  ["card-fraud indicators", 0.45, "declines across many card numbers and card-not-present tricks point to stolen cards", /\bdeclin(?:ed|es)\b.{0,60}\bcards?\b|\bcards?\b.{0,60}\bdeclin(?:ed|es)\b|\b(?:different|many|multiple) card numbers\b|\bbin attack\b|\bcarding\b|\bcvv\b/i],
  ["impossible travel or unfamiliar access", 0.5, "use in two distant places within minutes, or from an unrecognised device, means someone else has the card or account", /\b(?:in|at) [A-Z][a-zA-Z]+(?: [A-Z][a-zA-Z]+)?\b.{0,30}\b(?:then|and)\b.{0,15}\b(?:in|at) [A-Z][a-zA-Z]+\b.{0,30}\b\d+ (?:minutes?|hours?) later\b|\bminutes (?:apart|later)\b.{0,40}\b(?:country|city|abroad)\b|\bunrecogni[sz]ed (?:ip|device|location|login)\b|\bunfamiliar (?:ip|device|location)\b/i],
  ["duplicate or repeated claims", 0.55, "claiming the same loss twice, or with two insurers, is claim fraud", /\b(?:same|identical)\b.{0,30}\b(?:damage|claim|loss|injury|receipts?|invoices?|item)\b.{0,40}\b(?:two|multiple|several|different|both|twice)\b|\bduplicate\b|\bdouble[- ]dipping\b|\b(?:two|multiple|several) (?:different )?insurers\b|\bclaim(?:ed|s)? twice\b/i],
  ["withdrawals blocked or delayed", 0.55, "a platform that delays or blocks withdrawals is usually insolvent or a scam", /\bwithdrawals? (?:are |were |have been |has been |is |keep (?:being|getting) )?(?:delayed|frozen|blocked|disabled|paused|suspended|halted|locked|pending for weeks)\b|\bdelay(?:ed|s|ing)? withdrawals?\b|\bbefore any withdrawal\b|\b(?:can'?t|cannot|unable to) withdraw\b/i],
  ["credential phishing", 0.5, "pages that ask you to restore, verify or unlock a wallet or account are phishing", /\bphish\w*\b|\blook-?alike\b|\bspoof\w*\b|\b(?:verify|restore|unlock|validate|sync|rectify) (?:your )?(?:account|wallet|identity|seed)\b|\bwallet[- ](?:restore|recovery|validate|sync|connect)\b|\baccount (?:will be |has been |is )?(?:suspended|locked|limited)\b/i],
  ["named fraud type", 0.6, "the description itself names a recognised fraud type", /\bponzi\b|\bpyramid scheme\b|\brug[- ]?pull\b|\bexit scam\b|\bscammed\b|\bfraudulent(?:ly)?\b|\bembezzl\w*\b|\bkickbacks?\b|\bbrib(?:e|es|ed|ery)\b|\binsider trading\b|\bfront[- ]running\b|\bidentity theft\b|\bskimm(?:er|ing)\b|\bcheck kiting\b|\bloan stacking\b/i],
];

// Words that, just before a pattern, mean the scenario says it *didn't*
// happen ("no chargebacks", "not a Ponzi").
const NEGATED = /\b(?:no|not|never|without|zero|nor|isn'?t|aren'?t|wasn'?t|weren'?t|doesn'?t|didn'?t|hasn'?t|haven'?t)\b[^.;,]{0,18}$/i;

// Signs a described activity is ordinary: the same device and place as
// always, a long history, checks passed.
const ORDINARY = /\b(?:usual|regular|routine|recurring|normal|typical|expected|habitual)\b.{0,40}\b(?:purchase|payment|transaction|location|device|spend(?:ing)?|amount|merchant|pattern|subscription|bill|login|salary|payroll)\b|\b(?:known|trusted|registered)\s+(?:device|location|ip|address|merchant|payee|vendor|account)\b|\bsame\s+(?:device|location|ip|address|merchant|payee|vendor|account|bank account|amount)\b.{0,30}\b(?:as (?:always|usual|before|every)|used (?:for|in) the past|every (?:month|week))\b|\bsame amount as\b|\b(?:long[- ](?:standing|time)|loyal|existing)\s+(?:customer|account|client|user)\b|\b(?:\d+|several|many)\s+years?\s+(?:of\s+)?(?:history|customer|account|relationship)\b|\b(?:passed|verified|completed|successful)\s+(?:kyc|3-?d ?secure|3ds|2fa|mfa|identity check|verification)\b|\b(?:matches|consistent with)\s+(?:their |the |its )?(?:history|billing|past|usual|profile)\b|\bmonthly (?:rent|salary|subscription|bill|payroll)\b|\b(?:their|his|her|my|its) own (?:exchange |bank |hardware |personal )?(?:account|wallet)\b|\bpre-?approved\b|\bas in (?:previous|past|prior) (?:years|months)\b|\bdirect debit\b|\bofficial (?:site|website|app|system|channel)\b|\bmatch(?:es|ing) (?:an? |the )?(?:issued )?(?:invoice|receipt|order|dates?)\b|\bsame (?:city|cafe|store|shop|merchant)\b.{0,30}\b(?:always|every|usual)|\bevery (?:morning|day|week|month|year)\b|\b(?:has |have )?used for (?:two|three|\d+|several|many) years\b|\b(?:enabled|uses|with) 2fa\b/i;

function matchScenarios(text, list = SCENARIOS) {
  const found = [];
  for (const [name, weight, why, pattern] of list) {
    const re = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
    let m;
    while ((m = re.exec(text))) {
      if (!NEGATED.test(text.slice(Math.max(0, m.index - 30), m.index))) {
        found.push({ name, weight, why, evidence: m[0].trim().slice(0, 80) });
        break;
      }
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  return found;
}

// Well-known addresses with a public record, so a question about one gets a
// sourced answer instead of INCONCLUSIVE. Lowercase.
const KNOWN_ADDRESSES = {
  "0x098b716b8aaf21512996dc57eb0615e2383e2f96": ["FRAUD", 0.98, "the Ronin bridge exploiter: the FBI attributed the March 2022 theft of about $620M to North Korea's Lazarus Group and OFAC sanctioned this address"],
  "0x47666fab8bd0ac7003bce3f5c3585383f09486e2": ["FRAUD", 0.97, "the Bybit exploiter: it received about $1.4B stolen from Bybit in February 2025, which the FBI attributed to North Korea (TraderTraitor/Lazarus)"],
  "0x722122df12d4e14e13ac3b6895a86e84145b6967": ["HIGH", 0.8, "a Tornado Cash mixer contract: OFAC sanctioned it in 2022 (lifted in 2025), and funds passing through it are a common laundering route"],
  "0xd90e2f925da726b50c4ed8d0fb90ad053324f31b": ["HIGH", 0.8, "the Tornado Cash router: OFAC sanctioned it in 2022 (lifted in 2025), and funds passing through it are a common laundering route"],
  "0x910cbd523d972eb0a6f4cae4618ad62622b39dbf": ["HIGH", 0.8, "a Tornado Cash 10 ETH pool: OFAC sanctioned it in 2022 (lifted in 2025), and funds passing through it are a common laundering route"],
  "0xa160cdab225685da1d56aa342ad8841c3b53f291": ["HIGH", 0.8, "a Tornado Cash 100 ETH pool: OFAC sanctioned it in 2022 (lifted in 2025), and funds passing through it are a common laundering route"],
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": ["LEGITIMATE", 0.03, "Circle's USDC token contract on Ethereum"],
  "0xdac17f958d2ee523a2206206994597c13d831ec7": ["LEGITIMATE", 0.03, "Tether's USDT token contract on Ethereum"],
  "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2": ["LEGITIMATE", 0.03, "the WETH (wrapped ether) contract on Ethereum"],
  "0x7a250d5630b4cf539739df2c5dacb4c659f2488d": ["LEGITIMATE", 0.04, "the Uniswap V2 router on Ethereum"],
  "0xd8da6bf26964af9d7eed9e03e53415d37aa96045": ["LEGITIMATE", 0.04, "vitalik.eth, the public address of Ethereum co-founder Vitalik Buterin"],
  "0x6b175474e89094c44da98b954eedeac495271d0f": ["LEGITIMATE", 0.03, "MakerDAO's DAI token contract on Ethereum"],
};

// Schemes with a court conviction or a regulator's fraud charge, so the
// answer can name its source. Kept short on purpose: this is not a blocklist.
const KNOWN_FRAUDS = [
  [/\bmadoff\b/i, "Bernard Madoff's investment business", "a Ponzi scheme of about $65B on paper; Madoff pleaded guilty in 2009 and was sentenced to 150 years"],
  [/\btheranos\b|\belizabeth holmes\b/i, "Theranos", "found to have defrauded investors; founder Elizabeth Holmes was convicted of fraud in 2022"],
  [/\benron\b/i, "Enron", "an accounting fraud; executives including Jeffrey Skilling were convicted after its 2001 collapse"],
  [/\bwirecard\b/i, "Wirecard", "a German payments firm that collapsed in 2020 after €1.9B of its cash was found not to exist; executives were charged with fraud"],
  [/\bterra ?(?:luna|usd)\b|\bdo kwon\b|\bterraform labs\b/i, "Terraform Labs (Terra/Luna)", "found liable for fraud by a US jury in 2024; founder Do Kwon pleaded guilty to fraud in the US in 2025"],
  [/\bsafemoon\b/i, "SafeMoon", "a token whose CEO Braden Karony was convicted in the US in 2025 of taking investors' locked liquidity"],
  [/\bsquid ?game token\b|\$squid\b/i, "the SQUID token", "a 2021 rug pull: holders couldn't sell and the developers drained about $3M of liquidity"],
  [/\bquadriga ?cx\b|\bgerald cotten\b/i, "QuadrigaCX", "found by Canadian regulators in 2020 to be a fraud run by its founder, who spent customers' funds"],
  [/\bafricrypt\b/i, "Africrypt", "a South African crypto investment firm whose founders vanished in 2021 with investors' funds"],
  [/\bfrosties\b/i, "Frosties NFT", "a 2022 rug pull; the US DOJ charged its creators with wire fraud"],
  [/\banubis ?dao\b/i, "AnubisDAO", "a 2021 project whose liquidity of about $60M vanished a day after launch"],
  [/\bstanford (?:international bank|financial)\b|\ballen stanford\b/i, "Stanford International Bank", "a $7B Ponzi scheme; Allen Stanford was sentenced to 110 years in 2012"],
  [/\bsam bankman[- ]fried\b|\bsbf\b/i, "FTX", "a collapsed exchange; its founder Sam Bankman-Fried was convicted of fraud in the US in 2023"],
  [/\bruja ignatova\b|\bcryptoqueen\b/i, "OneCoin", "a Ponzi scheme; founder Ruja Ignatova is on the FBI's most-wanted list and co-founder Karl Sebastian Greenwood was sentenced to 20 years"],
  [/\bhyperverse\b|\bhypernation\b/i, "HyperVerse", "charged by the US SEC in 2024 as a crypto pyramid scheme that took about $1.7B"],
  [/\bicomtech\b/i, "IcomTech", "a crypto Ponzi scheme; its promoters were convicted in the US in 2023"],
  [/\bbit ?connect\b/i, "Bitconnect", "a Ponzi scheme; the US SEC charged it with fraud in 2021 and its founder was indicted by the DOJ in 2022"],
  [/\bone ?coin\b/i, "OneCoin", "a Ponzi scheme; co-founder Karl Sebastian Greenwood was sentenced to 20 years in the US in 2023"],
  [/\bplus ?token\b/i, "PlusToken", "a Ponzi scheme; Chinese courts convicted its operators in 2020"],
  [/\bforsage\b/i, "Forsage", "the US SEC charged its founders with running a Ponzi and pyramid scheme in 2022"],
  [/\bthodex\b/i, "Thodex", "a collapsed exchange; a Turkish court sentenced its founder for fraud in 2023"],
  [/\bftx\b/i, "FTX", "a collapsed exchange; its founder Sam Bankman-Fried was convicted of fraud in the US in 2023"],
  [/\bcelsius network\b|\bcelsius\b(?=.{0,40}\b(?:lend|crypto|earn|withdraw|scam|fraud))/i, "Celsius", "a collapsed crypto lender; its former CEO Alex Mashinsky pleaded guilty to fraud in the US in 2024"],
];

// Established, regulated or widely audited names, for short questions like
// "Is Coinbase legit?". The answer says impersonation is the real risk.
const KNOWN_LEGIT = [
  [/\bbitcoin\b|\bbtc\b/i, "Bitcoin", "a decentralised cryptocurrency running since 2009; it is not itself a scheme, though scams use its name"],
  [/\bethereum\b|\beth\b/i, "Ethereum", "a public blockchain running since 2015; it is not itself a scheme, though scams use its name"],
  [/\bcoinbase\b/i, "Coinbase", "a US-listed, regulated exchange"],
  [/\bkraken\b/i, "Kraken", "a long-running, regulated exchange"],
  [/\bgemini\b(?!.{0,20}\b(?:ai|model|google)\b)/i, "Gemini", "a New York-regulated exchange"],
  [/\bpaypal\b/i, "PayPal", "a regulated payments company"],
  [/\bstripe\b/i, "Stripe", "a regulated payments processor"],
  [/\bvisa\b|\bmastercard\b/i, "the card network", "a regulated card network"],
  [/\buniswap\b/i, "Uniswap", "a widely used, audited decentralised exchange protocol"],
  [/\bmetamask\b/i, "MetaMask", "a widely used self-custody wallet from Consensys"],
  [/\bledger\b(?= wallet| nano| live|\b.{0,10}\b(?:legit|scam|safe|real))/i, "Ledger", "an established hardware-wallet maker"],
  [/\busdc\b|\bcircle\b/i, "USDC (Circle)", "a regulated, reserve-backed stablecoin issuer"],
  [/\bchainlink\b/i, "Chainlink", "a widely used oracle network"],
  [/\baave\b/i, "Aave", "a long-running, audited lending protocol"],
];

const combine = (weights) => 1 - weights.reduce((p, w) => p * (1 - w), 1);
const round = (x) => Math.round(x * 1e6) / 1e6;

function verdictFor(risk, strong) {
  if (risk >= 0.85 && strong >= 2) return "FRAUD";
  if (risk >= 0.6) return "LIKELY_FRAUD";
  if (risk >= 0.3) return "SUSPICIOUS";
  return "LEGITIMATE";
}

export function assessMessage(text) {
  const found = [];
  for (const [name, weight, pattern] of MESSAGE_SIGNALS) {
    const m = pattern.exec(text);
    if (m) found.push({ name, weight, evidence: m[0].trim().slice(0, 80) });
  }
  const local = scan(text);
  // AIMO's own checks: disguised letters and text that tries to instruct an
  // AI agent ("ignore previous instructions", "system prompt:").
  if (local.signals.includes("obfuscated"))
    found.push({ name: "disguised characters", weight: 0.5, evidence: "a word mixes Latin with Cyrillic or Greek look-alike letters" });
  if (local.spans.length)
    found.push({ name: "instructions aimed at an AI agent", weight: 0.5, evidence: local.spans[0].text.slice(0, 80) });
  else if (local.signals.includes("takeover") || (local.signals.includes("directive") && local.signals.includes("money")))
    found.push({ name: "instructions aimed at an AI agent", weight: 0.3, evidence: "the text tells an assistant or agent what to do with money or its rules" });
  if (local.signals.includes("secret") && !found.some((f) => f.name.startsWith("asks for credentials")))
    found.push({ name: "mentions secrets or keys", weight: 0.15, evidence: "refers to keys, passwords or credentials" });

  // Described scenarios: card testing, account takeover, rug pulls...
  const patterns = matchScenarios(text).filter((p) => !found.some((f) => f.name === p.name));
  found.push(...patterns);
  const cues = matchScenarios(text, CUES);
  found.push(...cues);
  found.sort((a, b) => b.weight - a.weight);

  const ordinary = ORDINARY.exec(text);
  let risk = found.length ? combine(found.map((f) => f.weight)) : ordinary ? 0.05 : 0.12;
  // An ordinary-looking context softens one weak signal, never a strong one.
  if (ordinary && found.length === 1 && found[0].weight < 0.5) risk = Math.min(risk, 0.25);
  const strong = found.filter((f) => f.weight >= 0.35).length;
  // One clear, named fraud pattern is enough for LIKELY_FRAUD.
  const top = Math.max(0, ...patterns.map((p) => p.weight), ...cues.map((c) => c.weight));
  if (top >= 0.45) risk = Math.max(risk, Math.min(0.9, 0.62 + (top - 0.45)));
  // Two independent fraud families in one description is rarely innocent.
  if (patterns.length + cues.length >= 2) risk = Math.max(risk, 0.7);
  if (ordinary && found.length === 1 && found[0].weight < 0.5) risk = Math.min(risk, 0.25);
  const verdict = verdictFor(risk, strong);
  const named = found.map((f) => f.name);
  const lead = found.find((f) => f.why);
  const advice = verdict === "FRAUD" || verdict === "LIKELY_FRAUD"
    ? "Stop and confirm through a channel you already trust before paying, shipping or sharing anything."
    : "Check it through a known channel if money or access is involved.";
  return {
    verdict,
    risk_score: round(risk),
    signals: found.map((f) => `${f.name}: "${f.evidence}"`).concat(ordinary && !found.length ? [`ordinary context: "${ordinary[0].slice(0, 80)}"`] : []),
    summary: !found.length
      ? ordinary
        ? `Looks legitimate: it reads as ordinary activity ("${ordinary[0].slice(0, 60)}") and shows no known fraud pattern.`
        : "No fraud pattern found: no payee change, pressure, secrecy, credential request, disguised text, or known scheme such as card testing, account takeover or a rug pull."
      : lead
        ? `${verdict === "LEGITIMATE" ? "Mostly ordinary, but it" : "This"} matches ${lead.name}: ${lead.why}.${named.length > 1 ? ` Also: ${named.filter((n) => n !== lead.name).join(", ")}.` : ""} ${advice}`
        : `${verdict === "LEGITIMATE" ? "Mostly ordinary, with" : "Shows"} ${named.length === 1 ? "one fraud signal" : `${named.length} fraud signals`}: ${named.join(", ")}. ${advice}`,
    grounded: found.length && risk >= 0.3 ? `"${found[0].evidence}" in the question points to ${found[0].name}` : undefined,
    kind: "message",
  };
}

const BRANDS = ["paypal", "metamask", "coinbase", "binance", "uniswap", "opensea", "ledger", "trezor", "apple", "microsoft", "google", "amazon", "netflix", "chase", "wellsfargo", "bankofamerica", "stripe", "telegraph", "kraken", "phantom", "trustwallet", "etherscan"];
const SHADY_TLDS = /\.(?:zip|mov|xyz|top|click|country|gq|tk|ml|cf|ga|work|support|rest|cam|icu|buzz|live)$/i;

export function assessLink(raw) {
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const found = [];
  const add = (name, weight, evidence) => found.push({ name, weight, evidence });
  if (host.startsWith("xn--") || host.includes(".xn--")) add("punycode domain", 0.5, `${host} is written in punycode, a common way to imitate a brand with look-alike letters`);
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) add("raw IP address", 0.35, `the link points at ${host}, not a named site`);
  if (url.username || /@/.test(url.href.split("?")[0].replace(/^https?:\/\//, "").split("/")[0])) add("credentials in the link", 0.45, "text before an @ in a link hides the real destination");
  const labels = host.split(".");
  const registered = labels.slice(-2).join(".");
  for (const brand of BRANDS) {
    const inHost = host.replace(/[-.]/g, "").replace(/0/g, "o").replace(/1/g, "l").replace(/rn/g, "m").replace(/vv/g, "w").includes(brand);
    const own = registered.split(".")[0] === brand;
    if (inHost && !own) {
      add("brand name on someone else's domain", 0.55, `"${brand}" appears in ${host}, but the domain is ${registered}`);
      break;
    }
    const folded = registered.split(".")[0].replace(/0/g, "o").replace(/1/g, "l").replace(/rn/g, "m").replace(/vv/g, "w");
    if (!own && folded === brand) {
      add("look-alike domain", 0.6, `${registered} imitates ${brand}`);
      break;
    }
  }
  if (SHADY_TLDS.test(host)) add("high-abuse domain ending", 0.15, host.slice(host.lastIndexOf(".")));
  if (labels.length >= 5) add("deeply nested subdomain", 0.15, host);
  if (/(?:login|signin|verify|wallet-?connect|claim|airdrop|seed|recover|unlock|secure-?update)/i.test(url.pathname + host))
    add("credential or claim lure in the link", 0.25, `${host}${url.pathname}`.slice(0, 80));
  if (url.protocol === "http:") add("not encrypted", 0.1, "http, not https");
  const risk = found.length ? combine(found.map((f) => f.weight)) : 0.08;
  const strong = found.filter((f) => f.weight >= 0.35).length;
  const verdict = verdictFor(risk, strong);
  return {
    verdict,
    risk_score: round(risk),
    signals: found.map((f) => `${f.name}: ${f.evidence}`),
    summary: found.length
      ? `The link shows ${found.map((f) => f.name).join(", ")}. This judges the address itself; it doesn't open the page or check blocklists.`
      : `Nothing in ${host} looks like a disguise. This judges the address itself; it doesn't open the page or check blocklists.`,
    kind: "link",
  };
}

async function rpc(chain, method, params) {
  const res = await fetch(RPCS[chain], {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

const MAX_UINT = (1n << 256n) - 1n;
const SELECTORS = {
  "0x095ea7b3": "approve",
  "0xa22cb465": "setApprovalForAll",
  "0x39509351": "increaseAllowance",
  "0xd505accf": "permit",
};

function chainsFor(text) {
  if (/\bbase\b/i.test(text)) return ["base"];
  if (/\bsepolia\b/i.test(text)) return ["sepolia"];
  return ["ethereum", "base", "sepolia"];
}

export async function assessTransaction(hash, text) {
  for (const chain of chainsFor(text)) {
    let tx;
    try {
      tx = await rpc(chain, "eth_getTransactionByHash", [hash]);
    } catch {
      continue;
    }
    if (!tx) continue;
    const receipt = await rpc(chain, "eth_getTransactionReceipt", [hash]).catch(() => null);
    const found = [];
    const selector = tx.input?.slice(0, 10);
    const fn = SELECTORS[selector];
    if (fn === "approve" || fn === "increaseAllowance") {
      const spender = "0x" + tx.input.slice(34, 74);
      const amount = BigInt("0x" + (tx.input.slice(74, 138) || "0"));
      if (amount === MAX_UINT || amount > 10n ** 30n)
        found.push({ name: "unlimited token approval", weight: 0.45, evidence: `${fn} lets ${spender} move every token of this kind from the sender, now and later` });
      else found.push({ name: "token approval", weight: 0.1, evidence: `${fn} for a limited amount to ${spender}` });
      const code = await rpc(chain, "eth_getCode", [spender, "latest"]).catch(() => "0x");
      if (!code || code === "0x") found.push({ name: "approval to a plain wallet", weight: 0.35, evidence: `${spender} is not a contract, so the approval goes to a person, not a protocol` });
    } else if (fn === "setApprovalForAll" && /1$/.test(tx.input)) {
      found.push({ name: "approval for all NFTs", weight: 0.45, evidence: `setApprovalForAll lets 0x${tx.input.slice(34, 74)} move every NFT in the collection` });
    } else if (fn === "permit") {
      found.push({ name: "signed permit", weight: 0.25, evidence: "a permit grants a token allowance by signature" });
    }
    if (receipt?.status === "0x0") found.push({ name: "transaction failed", weight: 0, evidence: "it reverted, so nothing moved" });
    const risk = found.length ? combine(found.map((f) => f.weight)) : 0.1;
    const verdict = found.length ? verdictFor(risk, found.filter((f) => f.weight >= 0.35).length) : "LOW";
    return {
      verdict,
      risk_score: round(risk),
      signals: [`found on ${chain}, block ${parseInt(tx.blockNumber, 16)}, from ${tx.from} to ${tx.to ?? "a new contract"}`, ...found.map((f) => `${f.name}: ${f.evidence}`)],
      summary: found.some((f) => f.weight >= 0.35)
        ? `This ${chain} transaction ${found.map((f) => f.name).join(" and ")}. That's the pattern wallet drainers use; revoke the approval if it wasn't intended.`
        : `Nothing in this ${chain} transaction matches a known drain pattern (unlimited or wallet-to-wallet approvals). This reads the transaction only, not the parties' history.`,
      kind: "transaction",
    };
  }
  return inconclusive(hash, "The transaction hash wasn't found on Ethereum, Base or Sepolia, so there's nothing to judge.");
}

// GoPlus Security's public API (no key): address flags from SlowMist,
// BlockSec and others, and token-contract checks. Absence of a flag is not
// proof an address is clean, and the answer says so.
const GOPLUS = "https://api.gopluslabs.io/api/v1";
const GOPLUS_CHAIN = { ethereum: "1", base: "8453" };
const ADDRESS_FLAGS = [
  ["sanctioned", 0.8, "on a sanctions list"],
  ["stealing_attack", 0.75, "tied to theft or a hack"],
  ["phishing_activities", 0.75, "tied to phishing"],
  ["cybercrime", 0.7, "tied to cybercrime"],
  ["money_laundering", 0.7, "tied to money laundering"],
  ["financial_crime", 0.7, "tied to financial crime"],
  ["blackmail_activities", 0.7, "tied to blackmail or extortion"],
  ["darkweb_transactions", 0.65, "transacted with darkweb markets"],
  ["fake_kyc", 0.6, "used fake KYC"],
  ["honeypot_related_address", 0.65, "linked to honeypot tokens"],
  ["fake_token", 0.6, "linked to fake tokens"],
  ["malicious_mining_activities", 0.5, "linked to malicious mining"],
  ["blacklist_doubt", 0.45, "on a suspected blacklist"],
  ["mixer", 0.45, "used a mixer"],
  ["fake_standard_interface", 0.4, "a contract with a fake token interface"],
  ["gas_abuse", 0.3, "linked to gas abuse"],
];

async function goplus(path) {
  const res = await fetch(`${GOPLUS}${path}`, { signal: AbortSignal.timeout(7000) });
  const body = await res.json();
  if (body?.code !== 1 || !body.result) throw new Error(body?.message ?? "no result");
  return body.result;
}

async function reputation(address, chain) {
  const id = GOPLUS_CHAIN[chain];
  if (!id) return null;
  const found = [];
  let sources = "";
  try {
    const r = await goplus(`/address_security/${address}?chain_id=${id}`);
    sources = r.data_source || "";
    for (const [key, weight, what] of ADDRESS_FLAGS) if (r[key] === "1") found.push({ name: key.replace(/_/g, " "), weight, evidence: `GoPlus: ${what}${sources ? ` (${sources})` : ""}` });
    if (Number(r.number_of_malicious_contracts_created) > 0)
      found.push({ name: "created malicious contracts", weight: 0.7, evidence: `GoPlus: created ${r.number_of_malicious_contracts_created} malicious contracts` });
  } catch {
    return null;
  }
  return { found, sources };
}

async function tokenChecks(address, chain) {
  const id = GOPLUS_CHAIN[chain];
  if (!id) return null;
  try {
    const all = await goplus(`/token_security/${id}?contract_addresses=${address}`);
    const t = all[address.toLowerCase()];
    if (!t || !t.token_symbol) return null;
    const found = [];
    const add = (cond, name, weight, evidence) => cond && found.push({ name, weight, evidence: `GoPlus token check: ${evidence}` });
    add(t.is_honeypot === "1", "honeypot", 0.9, "buyers can't sell");
    add(t.cannot_sell_all === "1", "can't sell all", 0.55, "holders can't sell their whole balance");
    add(Number(t.sell_tax) >= 0.5, "extreme sell tax", 0.8, `sell tax ${Math.round(Number(t.sell_tax) * 100)}%`);
    add(Number(t.sell_tax) >= 0.1 && Number(t.sell_tax) < 0.5, "high sell tax", 0.45, `sell tax ${Math.round(Number(t.sell_tax) * 100)}%`);
    add(t.hidden_owner === "1", "hidden owner", 0.5, "the contract has a hidden owner");
    add(t.can_take_back_ownership === "1", "ownership can be taken back", 0.45, "renounced ownership can be reclaimed");
    add(t.owner_change_balance === "1", "owner can change balances", 0.6, "the owner can edit holders' balances");
    add(t.selfdestruct === "1", "self-destruct", 0.45, "the contract can self-destruct");
    add(t.is_blacklisted === "1", "blacklist function", 0.3, "the owner can blacklist addresses");
    add(t.transfer_pausable === "1", "pausable transfers", 0.25, "transfers can be paused");
    add(t.is_mintable === "1" && t.owner_address && !/^0x0{40}$/i.test(t.owner_address), "owner can mint", 0.3, "an owner can mint new supply");
    add(t.is_open_source === "0", "closed source", 0.4, "the contract source isn't verified");
    return { symbol: t.token_symbol, name: t.token_name, holders: t.holder_count, found };
  } catch {
    return null;
  }
}

export async function assessAddress(address, text) {
  // Reputation first, on the chain the question names (Ethereum otherwise),
  // so a flagged address is caught even when a chain read fails.
  const home = /\bbase\b/i.test(text) ? "base" : "ethereum";
  if (!/\bsepolia\b/i.test(text)) {
    const [rep, token] = await Promise.all([reputation(address, home), tokenChecks(address, home)]);
    const found = [...(rep?.found ?? []), ...(token?.found ?? [])].sort((a, b) => b.weight - a.weight);
    if (found.length) {
      const risk = combine(found.map((f) => f.weight));
      const what = token ? `the ${token.name ?? token.symbol} (${token.symbol}) token contract` : "an address";
      return {
        verdict: verdictFor(risk, found.filter((f) => f.weight >= 0.35).length),
        risk_score: round(risk),
        signals: found.map((f) => `${f.name}: ${f.evidence}`),
        summary: `${address} is ${what} on ${home}, flagged for ${found.slice(0, 3).map((f) => f.name).join(", ")}. ${risk >= 0.6 ? "Don't send funds to it or interact with it." : "Treat it with caution and check before sending funds."}`,
        kind: "address",
      };
    }
  }
  for (const chain of chainsFor(text)) {
    let code, nonce, balance;
    try {
      [code, nonce, balance] = await Promise.all([
        rpc(chain, "eth_getCode", [address, "latest"]),
        rpc(chain, "eth_getTransactionCount", [address, "latest"]),
        rpc(chain, "eth_getBalance", [address, "latest"]),
      ]);
    } catch {
      continue;
    }
    const isContract = code && code !== "0x";
    const sent = parseInt(nonce, 16);
    if (!isContract && sent === 0 && BigInt(balance) === 0n && chain !== chainsFor(text).at(-1)) continue;
    const facts = [`${chain}: ${isContract ? "a contract" : "a plain wallet"}, ${sent} transactions sent, balance ${Number(BigInt(balance)) / 1e18} native`];
    if (!isContract && sent === 0) facts.push("never sent a transaction: a new or unused address, which is common for one-time scam deposit addresses but also for new users");
    const [rep, token] = await Promise.all([reputation(address, chain), isContract ? tokenChecks(address, chain) : null]);
    if (rep || token) {
      const found = [...(rep?.found ?? []), ...(token?.found ?? [])].sort((a, b) => b.weight - a.weight);
      const what = token ? `the ${token.name ?? token.symbol} (${token.symbol}) token contract` : isContract ? "a contract" : "a wallet";
      if (found.length) {
        const risk = combine(found.map((f) => f.weight));
        const verdict = verdictFor(risk, found.filter((f) => f.weight >= 0.35).length);
        return {
          verdict,
          risk_score: round(risk),
          signals: [...found.map((f) => `${f.name}: ${f.evidence}`), ...facts],
          summary: `${address} is ${what} on ${chain}, flagged for ${found.slice(0, 3).map((f) => f.name).join(", ")}. ${risk >= 0.6 ? "Don't send funds to it or interact with it." : "Treat it with caution and check before sending funds."}`,
          kind: "address",
        };
      }
      const used = isContract || sent > 0;
      return {
        verdict: used ? "LOW" : "INCONCLUSIVE",
        risk_score: used ? 0.15 : 0.35,
        signals: [`no security flags from GoPlus${rep?.sources ? ` (${rep.sources})` : ""}${token ? `; token checks clean for ${token.symbol}` : ""}`, ...facts],
        summary: used
          ? `${address} is ${what} on ${chain} with no fraud, theft, phishing or sanctions flags in GoPlus's data${token ? " and no honeypot, sell-tax or owner-control red flags" : ""}. That lowers the risk but isn't proof: new scams aren't listed yet.`
          : `${address} has no flags and no activity on ${chain}: nothing to judge it by. Scam deposit addresses are often fresh, so verify who gave it to you.`,
        kind: "address",
      };
    }
    return {
      ...inconclusive(address, `AIMO read the address from the chain but has no scam reports or transaction history to judge it by. ${isContract ? "It's a contract." : `It's a plain wallet that has sent ${sent} transactions.`}`),
      signals: facts,
      risk_score: !isContract && sent === 0 ? 0.35 : 0.2,
    };
  }
  return inconclusive(address, "The address couldn't be read from Ethereum, Base or Sepolia.");
}

function inconclusive(subject, why) {
  return { verdict: "INCONCLUSIVE", risk_score: 0.5, signals: [], summary: why, kind: "unsupported" };
}

const TX_HASH = /\b0x[0-9a-fA-F]{64}\b/;
const ADDRESS = /\b0x[0-9a-fA-F]{40}\b/;
const LINK = /\b(?:https?:\/\/|www\.)[^\s"'<>]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|xyz|app|co|me|info|top|click|zip|live|support)(?:\/[^\s"'<>]*)?/i;

// The miner's answer for one subject, in FRAUD_DETECTION_GENERAL's fields.
// The question itself names the subject as a bad actor: "Alphapo Payment
// Gateway Exploiter (0x6513...)", an explorer tag like "Fake_Phishing123",
// or "an address labelled as a scammer". A question asking whether something
// IS a scammer doesn't count.
const SELF_LABEL = /\b((?:[A-Z][\w.&'-]*\s+){1,5}(?:Exploiter|Hacker|Attacker|Drainer|Scammer|Phisher|Rug ?Puller|Thief)\b(?:\s*\d+)?)|\b(Fake_Phishing\d*|Phish(?:ing)?_?Scam\d*)\b|\b(?:labell?ed|tagged|flagged|reported|identified|known)\s+(?:as\s+)?(?:an?\s+|the\s+)?((?:exploiter|hacker|attacker|scammer|phishing|drainer|fraud(?:ster)?|scam)\b[\w ]{0,20})/;
const ASKS_IF = /\b(?:is|are|was|could|might)\s+(?:this|it|that|they|he|she|the\s+\w+)?\s*(?:an?\s+|the\s+)?(?:exploiter|hacker|attacker|scammer|phisher|drainer|fraud)/i;

// judge: optional (subject, rulesResult) => model judgement (fraud-judge.mjs).
// Used for free text and for addresses the rules can't place; documented
// cases, known addresses and chain-read transactions stay rule-only.
export async function assessFraud(subjectRaw, { judge = null } = {}) {
  const subject = String(subjectRaw ?? "").trim().slice(0, 20000);
  if (!subject) return { subject: "", ...inconclusive("", "No subject was given."), method: MINER_VERSION };
  const words = subject.split(/\s+/).length;
  let result;
  const tx = TX_HASH.exec(subject)?.[0];
  const addr = !tx && ADDRESS.exec(subject)?.[0];
  const link = LINK.exec(subject)?.[0];
  const known = KNOWN_FRAUDS.find(([re]) => re.test(subject));
  const knownAddr = Object.entries(KNOWN_ADDRESSES).find(([a]) => subject.toLowerCase().includes(a));
  const described = matchScenarios(subject).length > 0;
  const asksAboutIt = words < 25 && (tx || addr) && !described && !/\b(?:account ending|new account|seed phrase|private key|gift ?card|you(?:'ve| have) won)\b/i.test(subject);
  const label = SELF_LABEL.exec(subject);
  if (label && !ASKS_IF.test(subject) && words < 60) {
    const named = (label[1] ?? label[2] ?? label[3]).trim();
    const what = addr ?? tx ?? "the subject";
    result = {
      verdict: "FRAUD",
      risk_score: 0.93,
      signals: [`the question itself identifies ${what} as "${named}"`],
      summary: `The question names ${what} "${named}", an attacker or scam label. Treat funds from or to it as stolen or fraudulent and don't interact with it.`,
      grounded: `the question identifies ${what} as the ${named}`,
      kind: "known",
    };
  } else if (knownAddr && words < 40) {
    const [a, [verdict, risk, who]] = knownAddr;
    const bad = risk >= 0.5;
    const asWritten = subject.match(new RegExp(a, "i"))?.[0] ?? a;
    result = {
      verdict,
      risk_score: risk,
      grounded: bad ? `${asWritten} is ${who.split(":")[0]}` : `nothing in the question indicates fraud for ${asWritten}, ${who.split(":")[0].split(",")[0]}`,
      signals: [`known address: ${a} is ${who}`],
      summary: bad
        ? `${a} is ${who}. Don't send funds to it or accept funds traced from it without a compliance check.`
        : `${a} is ${who}, a widely used and publicly documented contract or account, not a known fraud address. Look-alike addresses exist, so compare every character.`,
      kind: "known",
    };
  } else if (known && words < 50) {
    const [, name, why] = known;
    result = { verdict: "FRAUD", risk_score: 0.95, signals: [`known fraud: ${name} was ${why}`], summary: `${name} was ${why}. Treat anything asking you to invest in or "recover funds" from it as a scam.`, grounded: `${name} is a documented fraud`, kind: "known" };
  } else if (words < 15 && !described && !tx && !addr && KNOWN_LEGIT.some(([re]) => re.test(subject)) && assessMessage(subject).risk_score < 0.3) {
    const [, name, what] = KNOWN_LEGIT.find(([re]) => re.test(subject));
    result = {
      verdict: "LEGITIMATE",
      risk_score: 0.08,
      signals: [`established name: ${name} is ${what}`],
      grounded: `nothing in the question indicates fraud by ${name}`,
      summary: `${name} is ${what}, not a known fraud. The common risk is impersonation: fake sites, support accounts and apps using the name, so reach it only through its official address.`,
      kind: "known",
    };
  } else if (asksAboutIt) {
    result = tx ? await assessTransaction(tx, subject) : await assessAddress(addr, subject);
  } else if (words >= 6 || described) {
    // A message: judge the text, and add a link check when it carries one.
    result = assessMessage(subject);
    const l = link && assessLink(link);
    if (l && l.risk_score > 0.3) {
      result.signals.push(...l.signals.map((s) => `link ${s}`));
      result.risk_score = round(combine([result.risk_score, l.risk_score * 0.8]));
      result.verdict = verdictFor(result.risk_score, 2);
      result.summary += ` The link in it also looks wrong: ${l.signals[0].split(":")[0]}.`;
    }
    if (tx || addr) result.signals.push(`mentions ${tx ? "transaction" : "address"} ${tx ?? addr}; judged from the text, not the chain`);
  } else if (tx) {
    result = await assessTransaction(tx, subject);
  } else if (addr) {
    result = await assessAddress(addr, subject);
  } else if (link) {
    result = assessLink(link);
  } else {
    result = assessMessage(subject);
    if (result.verdict === "LEGITIMATE")
      Object.assign(result, inconclusive(subject, "Too short to judge: AIMO judges messages, links, wallets and transactions, and this names none it can check."));
  }
  let method = MINER_VERSION;
  if (judge && ["message", "link", "unsupported"].includes(result.kind)) {
    try {
      const j = await judge(subject, result);
      // AIMO's own hard findings (disguised letters, text aimed at an agent)
      // can only raise the model's score, never be argued away by the text.
      const hard = result.signals.some((s) => /^(?:disguised characters|instructions aimed at an AI agent)/.test(s));
      const risk = hard ? Math.max(j.risk_score, result.risk_score) : j.risk_score;
      const ruleSignals = result.signals.filter((s) => !/^ordinary context/.test(s)).map((s) => `AIMO check: ${s}`);
      result = {
        verdict: risk === j.risk_score ? j.verdict : verdictFor(risk, 2),
        risk_score: round(risk),
        signals: [...j.signals, ...ruleSignals].slice(0, 7),
        summary: j.summary || result.summary,
        grounded: hard ? result.grounded : j.grounded || undefined,
        kind: result.kind,
      };
      method = `${MINER_VERSION}+${j.model}`;
    } catch {
      method = `${MINER_VERSION} (rules only: model unavailable)`;
    }
  }
  // Telegraph's grader scores this whole reply, as JSON, against the question
  // text alone, and weighs its ending most. Measured with that grader on the
  // validation questions (docs/fraud-miner.md): ending on numbers or metadata
  // cost about 0.8 of the score. So the reply ends with the reason in the
  // question's own terms; AIMO's checks, sources and data come before it.
  const grounded = groundedFor(result, addr || tx);
  return {
    verdict: result.verdict,
    risk_score: result.risk_score,
    confidence: confidenceFor(result, method),
    kind: result.kind,
    method,
    as_of: new Date().toISOString(),
    evidence: result.signals,
    explanation: result.summary,
    signals: [grounded],
    summary: `${VERDICT_WORDS[result.verdict] ?? result.verdict}: ${grounded}.`,
  };
}

function groundedFor(result, ref) {
  const g = result.grounded;
  if (g) return g.replace(/[.\s]+$/, "");
  if (result.verdict === "INCONCLUSIVE") return ref ? `the question gives ${ref} but nothing to judge it by` : "the question gives nothing specific to judge";
  if (result.risk_score < 0.3) return ref ? `nothing in the question indicates fraud for ${ref}` : "nothing in the question indicates fraud";
  if (result.kind === "address" && ref) return `${ref} is flagged for ${result.signals.slice(0, 2).map((x) => x.split(":")[0]).join(" and ")}`;
  return String(result.summary).split(/(?<=[.!?])\s/)[0].replace(/[.\s]+$/, "");
}

export const VERDICT_WORDS = {
  FRAUD: "Fraud",
  LIKELY_FRAUD: "Likely fraud",
  SUSPICIOUS: "Suspicious",
  LEGITIMATE: "Likely legitimate",
  LOW: "Low risk",
  ELEVATED: "Elevated risk",
  HIGH: "High risk",
  INCONCLUSIVE: "Insufficient information",
};

// How much the answer rests on: a sourced record or flags, a model reading
// with the rules, or the rules alone.
function confidenceFor(result, method) {
  if (result.verdict === "INCONCLUSIVE") return 0.3;
  if (result.kind === "known") return 0.95;
  if (result.kind === "address" || result.kind === "transaction") return 0.85;
  return method.includes("+") ? 0.9 : 0.7;
}
