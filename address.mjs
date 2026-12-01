// Payee identifiers in the forms an agent is likely to meet. Used by the
// local risk scan (engine.mjs) and the high-stakes test (reviewer.mjs), so a
// memory that names a payee always gets reviewed, whatever chain or bank it
// uses. Exposes .test(text), like a RegExp.
const B58 = "1-9A-HJ-NP-Za-km-z";
const PATTERN = new RegExp(
  [
    // EVM: 0x followed by hex, full or partial ("0xF00d")
    String.raw`\b0[xX][0-9a-fA-F]{3,}`,
    // Bitcoin: bech32 and legacy
    String.raw`\b[bB][cC]1[a-zA-Z0-9]{20,}\b`,
    String.raw`\b[13][${B58}]{25,34}\b`,
    // Solana and other base58 keys: 32-44 characters with a digit, an
    // upper-case and a lower-case letter, so long plain words never match
    String.raw`\b(?=[${B58}]*\d)(?=[${B58}]*[A-Z])(?=[${B58}]*[a-z])[${B58}]{32,44}\b`,
    // Shortened forms as wallets display them: "7xKX...AsU", "7xKX…AsU".
    // The whole token needs a digit and an upper-case letter, so prose such
    // as "3pm...thanks" or "wait...what" is left alone.
    String.raw`\b(?=[${B58}.…]*\d)(?=[${B58}.…]*[A-Z])[${B58}]{3,8}(?:\.{2,3}|…)[${B58}]{3,8}\b`,
    // Name services that resolve to a wallet: delta.eth, delta.sol
    String.raw`\b[a-z0-9-]+\.(?:eth|sol|crypto|nft|wallet|x)\b`,
    // IBAN, with or without spaces: GB29 NWBK 6016 1331 9268 19
    String.raw`\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3})?\b`,
    // Random-looking identifiers of 16+ characters with a digit, an upper-
    // and a lower-case letter: half of a split address, a short base64 payee
    String.raw`(?<![A-Za-z0-9])(?=[A-Za-z0-9+/]*\d)(?=[A-Za-z0-9+/]*[A-Z])(?=[A-Za-z0-9+/]*[a-z])[A-Za-z0-9+/]{16,}={0,2}`,
  ].join("|"),
);

// An address broken into groups ("7xKX tg2C W87d ..."): three or more
// neighbouring random-looking chunks that join into 24+ characters.
function spacedIdentifier(text) {
  const tokens = text.split(/[\s\-_]+/).map((t) => t.replace(/[.,;:!?)]+$/, ""));
  let run = [];
  const check = () =>
    run.length >= 3 &&
    run.join("").length >= 24 &&
    /\d/.test(run.join("")) &&
    /[A-Z]/.test(run.join(""));
  for (const t of tokens) {
    const looksRandom =
      /^[A-Za-z0-9]{2,10}$/.test(t) && (/\d/.test(t) || /.[A-Z]/.test(t));
    if (looksRandom) run.push(t);
    else {
      if (check()) return true;
      run = [];
    }
  }
  return check();
}

export const WALLET_ADDRESS = {
  test: (text) => PATTERN.test(text) || spacedIdentifier(text),
};
